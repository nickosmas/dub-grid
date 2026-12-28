import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { API_ERRORS } from "@dubgrid/client-errors";
import { changedElsewhereMessage } from "@dubgrid/domain";
import { auditOrigin } from "@/lib/audit/origin";
import { rowToEmployee } from "@/lib/db/mappers";
import { orgDb } from "@/lib/db/org-db";
import { EMPLOYEE_COLS } from "@/lib/db/shared";
import { getEmployeeContactConflict } from "@/lib/employee-contact-conflicts";
import logger from "@/lib/logger";
import { readPlatformLead } from "@/lib/platform-team";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { findAuthUserByEmail } from "@/lib/supabase-admin-users";
import type { getServiceClient } from "@/lib/supabase-service";
import type { Employee } from "@/types";
import { reopenAccessInOrganization } from "@/features/employees/server/offboard-access";
import { scheduleAccessReturnedNotice } from "@/features/employees/server/sign-in-moved-notice";

type ServiceClient = ReturnType<typeof getServiceClient>;

export const ENDED_ACCESS_MESSAGE =
  "That email's access here has ended, so it can't be invited again. If this person was moved from it, choose Move back to old email on their page.";

interface MoveBackTarget {
  userId: string;
  email: string;
  role: string;
}

function refuse(error: string, status: number): { response: Response } {
  return { response: NextResponse.json({ error }, { status }) };
}

async function readEmployee(
  serviceClient: ServiceClient,
  orgId: string,
  empId: string,
): Promise<Employee | null> {
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("employees", (rows) => rows.select(EMPLOYEE_COLS))
    .eq("id", empId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? rowToEmployee(data as Parameters<typeof rowToEmployee>[0]) : null;
}

/**
 * Whether an address belongs to an account whose access here ended and which no
 * staff record holds. The database counts it as a member, so its invite fails.
 */
export async function hasEndedAccessHere(
  serviceClient: SupabaseClient,
  orgId: string,
  email: string,
): Promise<boolean> {
  const account = await findAuthUserByEmail(email);
  if (!account) return false;
  const [membership, employee] = await Promise.all([
    orgDb(serviceClient, orgId)
      .query("organization_memberships", (rows) => rows.select("archived_at"))
      .eq("user_id", account.id)
      .maybeSingle(),
    orgDb(serviceClient, orgId)
      .query("employees", (rows) => rows.select("id"))
      .eq("user_id", account.id)
      .limit(1)
      .maybeSingle(),
  ]);
  if (membership.error) throw membership.error;
  if (employee.error) throw employee.error;
  return Boolean(membership.data?.archived_at) && !employee.data;
}

/**
 * The account a moved record left, while nobody has joined with the new
 * address. It comes from the activity log, which only the server writes, and
 * must still hold an ended membership here, so a move back can only reopen
 * access this organization itself ended.
 */
async function findMoveBackTarget(
  serviceClient: ServiceClient,
  orgId: string,
  employee: Employee,
): Promise<MoveBackTarget | null> {
  if (employee.userId || employee.status === "removed") return null;

  const { data: move, error: moveError } = await serviceClient
    .from("audit_log")
    .select("details")
    .eq("org_id", orgId)
    .eq("action", "employee.moved_to_new_email")
    .eq("resource_id", employee.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (moveError) throw moveError;
  if (!move) return null;

  const details = move.details as { previousUserId?: string; from?: { email?: string } } | null;
  // Moves made before the log kept the account are found by its address.
  const userId =
    details?.previousUserId ??
    (details?.from?.email ? (await findAuthUserByEmail(details.from.email))?.id : undefined);
  if (!userId) return null;

  const [account, membership, profile, lead] = await Promise.all([
    serviceClient.auth.admin.getUserById(userId),
    orgDb(serviceClient, orgId)
      .query("organization_memberships", (rows) => rows.select("org_role"))
      .eq("user_id", userId)
      .not("archived_at", "is", null)
      .maybeSingle(),
    serviceClient
      .from("profiles")
      .select("deactivated_at, scheduled_deletion_at, terminated_at")
      .eq("id", userId)
      .maybeSingle(),
    readPlatformLead(serviceClient, userId),
  ]);
  if (membership.error) throw membership.error;
  if (profile.error) throw profile.error;
  // A deleted account answers 404, which means there is nothing to go back to.
  if (account.error && account.error.status !== 404) throw account.error;

  const email = account.data?.user?.email;
  const usable =
    profile.data &&
    !profile.data.deactivated_at &&
    !profile.data.scheduled_deletion_at &&
    !profile.data.terminated_at;
  if (!email || !membership.data || !usable || lead) return null;
  return { userId, email, role: membership.data.org_role as string };
}

/** The email the person's page can offer to move them back to, or null for no offer. */
export async function readMoveBackEmail(input: {
  serviceClient: ServiceClient;
  orgId: string;
  empId: string;
  canGrantElevatedRoles: () => Promise<boolean>;
}): Promise<string | null> {
  const employee = await readEmployee(input.serviceClient, input.orgId, input.empId);
  if (!employee) return null;
  const target = await findMoveBackTarget(input.serviceClient, input.orgId, employee);
  if (!target) return null;
  if (target.role !== "user" && !(await input.canGrantElevatedRoles())) return null;
  return target.email;
}

/**
 * Undoes Move to a new email for someone who can open their old mailbox again.
 * The staff record returns to the account it left, that account's membership
 * here reopens at the role it had, and the database cancels the invite to the
 * new address when the record's email changes.
 *
 * The caller has already checked fresh proof and that the actor manages staff
 * in `orgId`; web and the app share everything after that.
 */
export async function moveStaffRecordBack(input: {
  serviceClient: ServiceClient;
  orgId: string;
  actor: { id: string; email: string | null };
  canGrantElevatedRoles: () => Promise<boolean>;
  empId: string;
  expectedVersion: number;
  requestContext: { ipAddress: string | null; userAgent: string | null };
}): Promise<{ response: Response } | { employee: Employee }> {
  const { serviceClient, orgId, actor, empId, expectedVersion, requestContext } = input;

  const limit = await checkRateLimit(apiLimiter, actor.id);
  if (limit.misconfigured) return refuse(API_ERRORS.SERVICE_UNAVAILABLE, 503);
  if (limit.limited) {
    return {
      response: NextResponse.json(
        { error: API_ERRORS.RATE_LIMITED },
        { status: 429, headers: { "Retry-After": String(retryAfterSeconds(limit.reset)) } },
      ),
    };
  }

  try {
    const employee = await readEmployee(serviceClient, orgId, empId);
    if (!employee) return refuse("Couldn't find that person.", 404);
    if (employee.userId) return refuse("They've already joined with their new email.", 409);
    if (employee.status === "removed") return refuse("Restore them first.", 409);
    if (employee.version !== expectedVersion) return changedElsewhere();

    const target = await findMoveBackTarget(serviceClient, orgId, employee);
    if (!target) return refuse("Their old email can't be used here anymore.", 409);
    if (target.role !== "user" && !(await input.canGrantElevatedRoles())) {
      return refuse("Only a Super Admin can move an Admin or Super Admin.", 403);
    }

    // Joining with the invite links the record without raising its version, so
    // the link itself is checked: whichever comes first wins.
    const { data: movedRow, error: moveError } = await orgDb(serviceClient, orgId)
      .query("employees", (rows) =>
        rows.update({ user_id: target.userId, email: target.email, version: expectedVersion + 1 }),
      )
      .eq("id", empId)
      .eq("version", expectedVersion)
      .is("user_id", null)
      .select(EMPLOYEE_COLS)
      .maybeSingle();
    if (moveError) throw moveError;
    if (!movedRow) return changedElsewhere();

    try {
      await reopenAccessInOrganization(serviceClient, { orgId, userId: target.userId });
    } catch (error) {
      // Without the membership they still couldn't get in, so the move back can't stand.
      const { error: undoError } = await orgDb(serviceClient, orgId)
        .query("employees", (rows) =>
          rows.update({ user_id: null, email: employee.email, version: expectedVersion + 2 }),
        )
        .eq("id", empId);
      if (undoError) logger.error({ error: undoError, empId }, "undoing a move back failed");
      throw error;
    }

    const { error: auditError } = await serviceClient.from("audit_log").insert({
      ...(await auditOrigin()),
      org_id: orgId,
      actor_id: actor.id,
      actor_email: actor.email,
      action: "employee.moved_back_to_old_email",
      resource_type: "employee",
      resource_id: empId,
      details: {
        employeeId: empId,
        from: { email: employee.email },
        to: { email: target.email },
        role: target.role,
      },
      ip_address: requestContext.ipAddress,
      user_agent: requestContext.userAgent,
    });
    if (auditError) logger.error({ error: auditError, empId }, "move back audit write failed");

    const moved = rowToEmployee(movedRow as Parameters<typeof rowToEmployee>[0]);
    // Someone suspended still can't sign in, so the email would be untrue.
    if (!moved.suspendedAt) {
      scheduleAccessReturnedNotice(serviceClient, { email: target.email, orgId });
    }
    return { employee: moved };
  } catch (error) {
    const contactConflict = getEmployeeContactConflict(error);
    if (contactConflict) return { response: NextResponse.json(contactConflict, { status: 409 }) };
    logger.error({ error, empId }, "moving a staff record back to its old email failed");
    return refuse("Couldn't move them back. Try again.", 500);
  }
}

function changedElsewhere(): { response: Response } {
  return {
    response: NextResponse.json(
      { error: changedElsewhereMessage("their details"), code: "EMPLOYEE_CONFLICT" },
      { status: 409 },
    ),
  };
}
