import { orgDb } from "@/lib/db/org-db";
import { NextRequest, NextResponse, after } from "next/server";
import {
  normalizeOptionalUsPhone,
  normalizeRequiredStaffEmail,
  normalizeStaffName,
} from "@dubgrid/contracts";
import { z } from "zod";
import { validateCsrfOrigin } from "@/lib/csrf";
import {
  forbidIfSandboxCookie,
  requireAuthenticatedUser,
  requireSensitiveActionAuth,
} from "@/lib/api-auth";
import {
  apiLimiter,
  checkRateLimit,
  emailTargetLimiter,
  hashEmail,
  inviteLimiter,
} from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { getServiceClient } from "@/lib/supabase-service";
import { platformActorCan } from "@/lib/platform-team";
import {
  canAssignOrgRole,
  canManageEmployees,
  actsForThePlatform,
  isOrgSuperAdminOrGridmaster,
} from "@/app/api/employees/shared";
import { writeInvitationAuditEntry } from "@/lib/audit/invitation";
import { getRequestIp } from "@/features/mobile/server/management-roster";
import type { AssignableOrganizationRole } from "@/types";
import { buildStaffValidationErrorResponse, getStaffFieldErrors } from "@/lib/staff-validation";
import { dispatchNotificationEvent } from "@/features/notifications/server/events";
import { API_ERRORS } from "@dubgrid/client-errors";
import { getOrgRoleGrantRefusal } from "@dubgrid/domain";
import logger from "@/lib/logger";
import { INVITATION_LIFETIME_MS } from "@/lib/auth/invitation-capability";
import {
  createInvitationEmailUnavailableResponse,
  getInvitationEmailConfig,
} from "@/features/mobile/server/invitation-email";
import {
  isEmailNotConfigured,
  sendPendingInvitationEmail,
} from "@/features/organization/server/invitation-delivery";
import { invitationAdminPermissions } from "@/features/organization/server/invitation-permissions";
import { escapeLikePattern } from "@/features/employees/server/contact-conflicts";
import { ENDED_ACCESS_MESSAGE, hasEndedAccessHere } from "@/features/employees/server/move-back";
import { OUTAGE_REASONS } from "@/lib/feature-outage";

const postSchema = z.object({
  email: z.string().trim().email(),
  role: z.enum(["user", "admin", "super_admin"]),
  orgId: z.guid(),
  employeeId: z.guid().optional(),
  firstName: z.string().trim().optional(),
  lastName: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  departmentIds: z.array(z.number().int()).optional(),
  deptAdminIds: z.array(z.number().int()).optional(),
  adminPermissions: z.record(z.string(), z.boolean()).optional(),
});

type RefreshedInvitation = {
  invitationId: string;
  email: string;
  token: string;
  expiresAt: string;
  previousToken: string;
  previousExpiresAt: string;
};

// Creating an invitation and emailing it are one operation (finding F-10).
// They used to be two calls from the browser, so a failed or abandoned second
// call left a live invitation that nobody had received.
function deliveryFailedResponse(error: unknown, existing: boolean) {
  logger.error({ error }, "invitation email could not be sent");
  if (isEmailNotConfigured(error)) {
    return NextResponse.json({ error: OUTAGE_REASONS.sendInvitation }, { status: 503 });
  }
  return NextResponse.json(
    {
      error: existing
        ? "Couldn't send the invitation email. Their existing invitation is unchanged. Try again."
        : "Couldn't send the invitation email, so the invitation wasn't created. Try again.",
    },
    { status: 502 },
  );
}

/**
 * When the RPC reports an already-pending invite for this email, the row is often an
 * orphan from an earlier attempt whose email step failed (e.g. the resend_email kill
 * switch, or any transient Resend outage) — no email was ever delivered, but the row
 * blocks a retry. Instead of erroring, refresh that pending row (rotate its token, extend
 * expiry) and return it so the caller re-sends the email. Idempotent: the partial unique
 * index guarantees at most one pending row per (org_id, email), so this updates it in place.
 *
 * Scoped to `employeeId` (or explicitly no employee, for management-only invites) so this
 * only ever "refreshes" a genuine retry of the SAME invite. Without that check, inviting a
 * different employee with an email that already has a live pending row for someone else
 * would silently rotate and hand back that other employee's invitation as if it were a
 * fresh one — the caller believes it just invited person A, but the row (and whoever
 * accepts it) is actually still person B. Returns null if no matching pending row is found
 * (let the original "already exists" error surface instead).
 *
 * Refreshed only when it grants the access asked for. Otherwise a request to
 * invite someone as a User would re-send a pending Super Admin link and
 * report success (finding F-30); "different-access" sends the caller to the
 * existing invitation instead.
 */
async function refreshPendingInvitation(
  serviceClient: ReturnType<typeof getServiceClient>,
  orgId: string,
  email: string,
  employeeId: string | null,
  requested: { role: string; departmentIds: number[]; deptAdminIds: number[] },
): Promise<RefreshedInvitation | "different-access" | null> {
  const pending = orgDb(serviceClient, orgId)
    .query("invitations", (rows) =>
      rows.select("id, email, token, expires_at, role_to_assign, department_ids, dept_admin_ids"),
    )
    .ilike("email", escapeLikePattern(email))
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gte("expires_at", new Date().toISOString());
  const { data: current, error: currentError } = await (
    employeeId ? pending.eq("employee_id", employeeId) : pending.is("employee_id", null)
  ).maybeSingle();
  if (currentError) throw currentError;
  if (!current) return null;
  if (
    current.role_to_assign !== requested.role ||
    !sameIds(current.department_ids as number[] | null, requested.departmentIds) ||
    !sameIds(current.dept_admin_ids as number[] | null, requested.deptAdminIds)
  ) {
    return "different-access";
  }

  // Rotated only while it still carries the token just read, so a concurrent
  // change wins, and the previous pair comes back for a failed send to restore.
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + INVITATION_LIFETIME_MS).toISOString();
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("invitations", (rows) => rows.update({ token, expires_at: expiresAt }))
    .eq("id", current.id)
    .eq("token", current.token)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .select("id, token, expires_at")
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    invitationId: data.id as string,
    email: current.email as string,
    token: data.token as string,
    expiresAt: data.expires_at as string,
    previousToken: current.token as string,
    previousExpiresAt: current.expires_at as string,
  };
}

function sameIds(stored: number[] | null, requested: number[]): boolean {
  const a = [...new Set((stored ?? []).map(Number))].sort((x, y) => x - y);
  const b = [...new Set(requested)].sort((x, y) => x - y);
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

async function storeInvitationPermissions(
  serviceClient: ReturnType<typeof getServiceClient>,
  orgId: string,
  invitationId: string,
  permissions: Record<string, boolean>,
) {
  const { error } = await orgDb(serviceClient, orgId)
    .query("invitations", (rows) => rows.update({ admin_permissions: permissions }))
    .eq("id", invitationId);
  if (error) throw error;
}

async function restoreRefreshedInvitation(
  serviceClient: ReturnType<typeof getServiceClient>,
  orgId: string,
  refreshed: RefreshedInvitation,
) {
  const { error } = await orgDb(serviceClient, orgId)
    .query("invitations", (rows) =>
      rows.update({ token: refreshed.previousToken, expires_at: refreshed.previousExpiresAt }),
    )
    .eq("id", refreshed.invitationId)
    .eq("token", refreshed.token);
  if (error) {
    logger.error({ error }, "failed to restore an invitation after its email failed");
  }
}

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  const sandboxBlock = forbidIfSandboxCookie(req);
  if (sandboxBlock) return sandboxBlock;

  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;
  const { user } = auth;

  const { limited, reset, misconfigured } = await checkRateLimit(apiLimiter, user.id);
  if (misconfigured) {
    return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
  }
  if (limited) {
    return NextResponse.json(
      { error: API_ERRORS.RATE_LIMITED },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds(reset)) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const serviceClient = getServiceClient();
  const {
    email,
    role,
    orgId,
    employeeId,
    firstName,
    lastName,
    phone,
    departmentIds,
    deptAdminIds,
    adminPermissions,
  } = parsed.data;
  const inviteeEmail = normalizeRequiredStaffEmail(email);
  let chosenPermissions: Record<string, boolean> | null = null;

  try {
    const hasPermission = await canManageEmployees(
      req,
      serviceClient,
      user.id,
      orgId,
      "organizations.manage",
    );
    if (!hasPermission) {
      return NextResponse.json({ error: API_ERRORS.CANNOT_MANAGE_EMPLOYEES }, { status: 403 });
    }

    // Admins who can manage staff invite Users; elevated tiers are a Super Admin's to give.
    if (!(await canAssignOrgRole(serviceClient, user.id, orgId, role))) {
      // No invitation exists to hang this on, so the refusal is recorded
      // against the organization with the address that was attempted.
      await writeInvitationAuditEntry({
        orgId,
        actorId: user.id,
        actorEmail: user.email ?? null,
        action: "invitation.access_denied",
        resourceId: orgId,
        details: {
          email: inviteeEmail,
          requestedRole: role,
          outcome: "rejected",
          reason: "policy_denied",
          path: "create",
        },
        ipAddress: getRequestIp(req),
        userAgent: req.headers.get("user-agent"),
      });
      return NextResponse.json({ error: getOrgRoleGrantRefusal(role) }, { status: 403 });
    }

    const chosen = invitationAdminPermissions({
      role,
      requested: adminPermissions,
      canConfigure:
        adminPermissions !== undefined &&
        ((await isOrgSuperAdminOrGridmaster(serviceClient, user.id, orgId)) ||
          (await platformActorCan(serviceClient, user.id, "organizations.manage"))),
    });
    if ("response" in chosen) return chosen.response;
    chosenPermissions = chosen.permissions;

    const fieldErrors = getStaffFieldErrors({
      email,
      ...(firstName !== undefined ? { firstName } : {}),
      ...(lastName !== undefined ? { lastName } : {}),
      ...(phone !== undefined ? { phone } : {}),
    });
    if (Object.keys(fieldErrors).length > 0) {
      return buildStaffValidationErrorResponse(fieldErrors);
    }

    if (await actsForThePlatform(serviceClient, user.id)) {
      const assurance = await requireSensitiveActionAuth(req);
      if ("response" in assurance) return assurance.response;
    }

    // Nothing is created unless its email can go out.
    if (!(await getInvitationEmailConfig())) {
      return createInvitationEmailUnavailableResponse();
    }
    // The limits the separate email route used to apply: per sender, and per
    // recipient so one inbox cannot be flooded, shared with resend.
    for (const [limiter, key] of [
      [inviteLimiter, user.id],
      [emailTargetLimiter, `invite-email:${hashEmail(inviteeEmail)}`],
    ] as const) {
      const limit = await checkRateLimit(limiter, key);
      if (limit.misconfigured) {
        return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
      }
      if (limit.limited) {
        return NextResponse.json(
          { error: API_ERRORS.RATE_LIMITED },
          { status: 429, headers: { "Retry-After": String(retryAfterSeconds(limit.reset)) } },
        );
      }
    }

    const { data, error } = await serviceClient.rpc("send_invitation", {
      p_email: inviteeEmail,
      p_role: role as AssignableOrganizationRole,
      p_org_id: orgId,
      p_employee_id: employeeId ?? null,
      p_first_name:
        typeof firstName === "string"
          ? firstName.trim()
            ? normalizeStaffName(firstName)
            : null
          : null,
      p_last_name:
        typeof lastName === "string"
          ? lastName.trim()
            ? normalizeStaffName(lastName)
            : null
          : null,
      p_phone: typeof phone === "string" ? normalizeOptionalUsPhone(phone) || null : null,
      p_department_ids: departmentIds ?? [],
      p_dept_admin_ids: deptAdminIds ?? [],
      // The service client has no auth.uid(), so the inviter is stated from
      // the authenticated session. The function verifies it holds the tier.
      p_invited_by: user.id,
    });
    if (error) throw error;

    const invitationId = data.invitation_id as string;
    const token = data.token as string;
    try {
      if (chosenPermissions) {
        await storeInvitationPermissions(serviceClient, orgId, invitationId, chosenPermissions);
      }
      await sendPendingInvitationEmail({
        orgId,
        invitationId,
        token,
        email: inviteeEmail,
        expiresAt: data.expires_at as string,
        kind: "new",
      });
    } catch (sendError) {
      // Nobody received this link, so it must not stay live.
      const { error: removeError } = await orgDb(serviceClient, orgId)
        .query("invitations", (rows) => rows.delete())
        .eq("id", invitationId)
        .eq("token", token)
        .is("accepted_at", null);
      if (removeError) {
        logger.error({ error: removeError }, "failed to remove an invitation whose email failed");
      }
      return deliveryFailedResponse(sendError, false);
    }

    // The registry has carried invitation.created and the employee activity
    // view has de-duplicated against it since before any route wrote one, so
    // creation was the one invitation event with no audit trail of its own.
    await writeInvitationAuditEntry({
      orgId,
      actorId: user.id,
      actorEmail: user.email ?? null,
      action: "invitation.created",
      resourceId: invitationId,
      details: {
        email: inviteeEmail,
        role,
        ...(chosenPermissions ? { adminPermissions: chosenPermissions } : {}),
      },
      ipAddress: getRequestIp(req),
      userAgent: req.headers.get("user-agent"),
    });

    after(() =>
      dispatchNotificationEvent(user.id, {
        action: "invitation_created",
        orgId,
        invitationId,
        inviteeEmail: inviteeEmail,
      }),
    );

    return NextResponse.json({
      invitationId,
      expiresAt: data.expires_at as string,
    });
  } catch (error) {
    logger.error({ error }, "organization invitation create POST failed");
    // Surface the known send_invitation RPC errors with friendly messages
    // and correct status codes. Anything we don't recognize falls through
    // to a generic 500 so we don't leak internals.
    const rawMessage =
      typeof error === "object" && error !== null && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "";
    const text = rawMessage.toLowerCase();
    if (text.includes("user is already a member")) {
      // The database counts an ended membership too, such as the one left by
      // Move to a new email, and that person is not a member.
      const ended = await hasEndedAccessHere(serviceClient, orgId, inviteeEmail).catch(() => false);
      if (ended) return NextResponse.json({ error: ENDED_ACCESS_MESSAGE }, { status: 409 });
      return NextResponse.json(
        {
          error:
            "That user is already a member of this organization. Open their existing record to update their access.",
        },
        { status: 409 },
      );
    }
    if (text.includes("active invitation already exists")) {
      // Don't dead-end on a still-pending row: rotate it and send the new link,
      // restoring the previous one if the email fails. See refreshPendingInvitation.
      try {
        const refreshed = await refreshPendingInvitation(
          serviceClient,
          orgId,
          inviteeEmail,
          employeeId ?? null,
          { role, departmentIds: departmentIds ?? [], deptAdminIds: deptAdminIds ?? [] },
        );
        if (refreshed === "different-access") {
          return NextResponse.json(
            {
              error:
                "An invitation with different access is already pending for that email. Change its access from their record, or revoke it and invite them again.",
            },
            { status: 409 },
          );
        }
        if (refreshed) {
          try {
            if (chosenPermissions) {
              await storeInvitationPermissions(
                serviceClient,
                orgId,
                refreshed.invitationId,
                chosenPermissions,
              );
            }
            await sendPendingInvitationEmail({
              orgId,
              invitationId: refreshed.invitationId,
              token: refreshed.token,
              email: refreshed.email,
              expiresAt: refreshed.expiresAt,
              kind: "reissue",
            });
          } catch (sendError) {
            await restoreRefreshedInvitation(serviceClient, orgId, refreshed);
            return deliveryFailedResponse(sendError, true);
          }
          // This rotates the token on a pending row and the caller sends it
          // again, so it is a re-invite and belongs in the log next to the
          // resend action and the mobile resend, which both record one.
          await writeInvitationAuditEntry({
            orgId,
            actorId: user.id,
            actorEmail: user.email ?? null,
            action: "invitation.resent",
            resourceId: refreshed.invitationId,
            details: {
              email: inviteeEmail,
              role,
              reason: "refreshed_orphaned_pending",
            },
            ipAddress: getRequestIp(req),
            userAgent: req.headers.get("user-agent"),
          });
          return NextResponse.json({
            invitationId: refreshed.invitationId,
            expiresAt: refreshed.expiresAt,
            resent: true,
          });
        }
      } catch (refreshError) {
        logger.error({ error: refreshError }, "failed to refresh pending invitation on retry");
      }
      // No pending row found to refresh (or the refresh itself failed) — fall back to the
      // original guard message rather than claim success.
      return NextResponse.json(
        {
          error:
            "An invitation has already been sent to that email and is still pending. Revoke or resend the existing invitation instead.",
        },
        { status: 409 },
      );
    }
    if (text.includes("employee not found")) {
      return NextResponse.json({ error: "That employee no longer exists." }, { status: 404 });
    }
    if (text.includes("employee already has a linked user")) {
      return NextResponse.json(
        {
          error: "That employee already has an account.",
        },
        { status: 409 },
      );
    }
    if (text.includes("organization not found or archived")) {
      return NextResponse.json(
        { error: "This organization is no longer available." },
        { status: 404 },
      );
    }
    if (text.includes("unauthorized") || text.includes("invitation_tier_denied")) {
      return NextResponse.json(
        { error: "You don't have permission to send invitations." },
        { status: 403 },
      );
    }
    return NextResponse.json(
      { error: "Couldn't send that invitation. Try again." },
      { status: 500 },
    );
  }
}
