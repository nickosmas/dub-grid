import { orgDb } from "@/lib/db/org-db";
import { NextRequest, NextResponse, after } from "next/server";
import {
  normalizeOptionalUsPhone,
  normalizeOptionalStaffEmail,
  normalizeStaffName,
} from "@dubgrid/contracts";
import { z } from "zod";
import { apiLimiter, checkRateLimit, emailTargetLimiter, hashEmail } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { validateCsrfOrigin } from "@/lib/csrf";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import {
  forbidIfSandboxCookie,
  requireAuthenticatedUser,
  requireSensitiveActionAuth,
} from "@/lib/api-auth";
import { resolveEffectiveOrgId } from "@/app/api/shared/permissions";
import { getServiceClient } from "@/lib/supabase-service";
import { canAssignOrgRole, actsForThePlatform } from "@/app/api/employees/shared";
import { writeInvitationAuditEntry } from "@/lib/audit/invitation";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { buildInvitationChanges, buildInvitationRevocationChanges } from "@/lib/access-management";
import { rowToInvitation } from "@/lib/db/mappers";
import type { DbInvitation } from "@/lib/db/types";
import type { Invitation } from "@/types";
import { buildStaffValidationErrorResponse, getStaffFieldErrors } from "@/lib/staff-validation";
import { dispatchNotificationEvent } from "@/features/notifications/server/events";
import type { PlatformPermission } from "@dubgrid/authz";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  isEmailNotConfigured,
  sendPendingInvitationEmail,
} from "@/features/organization/server/invitation-delivery";
import { INVITATION_LIFETIME_MS } from "@/lib/auth/invitation-capability";
import { changedElsewhereMessage, getOrgRoleGrantRefusal } from "@dubgrid/domain";
import { OUTAGE_REASONS } from "@/lib/feature-outage";
import {
  createInvitationEmailUnavailableResponse,
  getInvitationEmailConfig,
} from "@/features/mobile/server/invitation-email";

export const dynamic = "force-dynamic";

const invitationRoleSchema = z.enum(["super_admin", "admin", "user"]);

const patchSchema = z.object({
  orgId: z.guid(),
  invitationId: z.guid(),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  email: z.string().trim().email().optional(),
  roleToAssign: invitationRoleSchema.optional(),
  firstName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(50).optional(),
  departmentIds: z.array(z.number().int()).optional(),
  deptAdminIds: z.array(z.number().int()).optional(),
});

const deleteSchema = z.object({
  orgId: z.guid(),
  invitationId: z.guid(),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
});

const resendSchema = z.object({
  action: z.literal("resend"),
  orgId: z.guid(),
  invitationId: z.guid(),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
});

const replaceAccessSchema = z.object({
  action: z.literal("replace_access"),
  orgId: z.guid(),
  invitationId: z.guid(),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  roleToAssign: invitationRoleSchema,
});

const postSchema = z.discriminatedUnion("action", [resendSchema, replaceAccessSchema]);

const getSchema = z.object({
  orgId: z.guid(),
});

function timestampsMatch(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  if (!left || !right) return false;
  return new Date(left).getTime() === new Date(right).getTime();
}

function getRequestIp(req: NextRequest): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  return forwarded.split(",")[0]?.trim() || null;
}

async function requirePrivilegedActor(
  req: NextRequest,
  orgId: string,
  platformPermission: PlatformPermission,
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  // Matches invitations/create: an admin who can send invitations must also
  // be able to list, resend, and revoke them, or the dashboard and People
  // page 403 on load for every admin.
  const auth = await requireOrgPermissions(
    req,
    orgId,
    (permissions) =>
      permissions.isGridmaster || permissions.isSuperAdmin || permissions.canManageEmployees,
    { platformPermission },
  );
  if ("response" in auth) {
    return { ok: false, response: auth.response };
  }

  return { ok: true };
}

async function fetchInvitation(orgId: string, invitationId: string): Promise<Invitation | null> {
  const serviceClient = getServiceClient();
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("invitations", (rows) =>
      rows.select(
        "id, org_id, invited_by, email, role_to_assign, expires_at, accepted_at, revoked_at, created_at, updated_at, employee_id, first_name, last_name, phone, department_ids, dept_admin_ids",
      ),
    )
    .eq("id", invitationId)
    .maybeSingle();

  if (error) throw error;
  return data ? rowToInvitation(data as DbInvitation) : null;
}

async function fetchInvitationWithToken(
  orgId: string,
  invitationId: string,
): Promise<{ invitation: Invitation; token: string } | null> {
  const serviceClient = getServiceClient();
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("invitations", (rows) =>
      rows.select(
        "id, org_id, invited_by, email, role_to_assign, token, expires_at, accepted_at, revoked_at, created_at, updated_at, employee_id, first_name, last_name, phone, department_ids, dept_admin_ids",
      ),
    )
    .eq("id", invitationId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const row = data as DbInvitation;
  if (!row.token) throw new Error("Invitation token is missing");
  return { invitation: rowToInvitation(row), token: row.token };
}

/**
 * `one_pending_invite_per_email` is a partial unique index on
 * invitations(org_id, email) WHERE accepted_at IS NULL AND revoked_at IS
 * NULL. Editing a pending invitation's email to one that collides with a
 * different live pending invitation hits this index directly (there's no
 * app-level pre-check, unlike invitation creation's send_invitation RPC
 * guard), so this needs its own friendly mapping.
 */
function isPendingInviteEmailConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as {
    code?: unknown;
    constraint?: unknown;
    details?: unknown;
    message?: unknown;
  };
  if (record.code !== "23505") return false;
  const text = [record.constraint, record.details, record.message]
    .filter((value): value is string => typeof value === "string")
    .join(" ");
  return text.includes("one_pending_invite_per_email");
}

function buildConflictResponse(latestInvitation: Invitation) {
  return NextResponse.json(
    {
      error: changedElsewhereMessage("this invitation"),
      code: "ORG_INVITATION_CONFLICT",
      invitation: latestInvitation,
    },
    { status: 409 },
  );
}

async function writeAuditEntry(input: {
  orgId: string;
  actorId: string;
  actorEmail: string | null;
  resourceId: string;
  action: string;
  changes: ReturnType<typeof buildInvitationChanges>;
  req: NextRequest;
  relatedInvitationId?: string;
}) {
  const { req, ...rest } = input;
  await writeInvitationAuditEntry({
    ...rest,
    ipAddress: getRequestIp(req),
    userAgent: req.headers.get("user-agent"),
  });
}

async function checkInvitationEmailLimit(email: string) {
  return checkRateLimit(emailTargetLimiter, `invite-email:${hashEmail(email)}`);
}

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;

  const parsed = getSchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  // Sandbox: redirect the read to the sandbox org so sandbox callers
  // don't see the real organization's pending invitations.
  const effectiveOrgId = await resolveEffectiveOrgId(req, auth.user.id, parsed.data.orgId);

  try {
    const allowed = await requirePrivilegedActor(req, effectiveOrgId, "invitations.manage");
    if (!allowed.ok) return allowed.response;

    const serviceClient = getServiceClient();
    const { data, error } = await orgDb(serviceClient, effectiveOrgId)
      .query("invitations", (rows) =>
        rows.select(
          "id, org_id, invited_by, email, role_to_assign, expires_at, accepted_at, revoked_at, created_at, updated_at, employee_id, first_name, last_name, phone, department_ids, dept_admin_ids",
        ),
      )
      .order("created_at", { ascending: false });
    if (error) throw error;

    return NextResponse.json({
      invitations: (data ?? []).map((row) => rowToInvitation(row as DbInvitation)),
    });
  } catch (err) {
    Sentry.captureException(err, {
      extra: { context: "organizations/invitations:get", orgId: effectiveOrgId },
    });
    logger.error({ error: err, orgId: effectiveOrgId }, "Invitation fetch failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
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

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const { orgId, invitationId, expectedUpdatedAt, ...fields } = parsed.data;
  const fieldErrors = getStaffFieldErrors({
    ...(fields.email !== undefined ? { optionalEmail: fields.email } : {}),
    ...(fields.firstName !== undefined ? { firstName: fields.firstName } : {}),
    ...(fields.lastName !== undefined ? { lastName: fields.lastName } : {}),
    ...(fields.phone !== undefined ? { phone: fields.phone } : {}),
  });
  if (Object.keys(fieldErrors).length > 0) {
    return buildStaffValidationErrorResponse(fieldErrors);
  }

  try {
    const allowed = await requirePrivilegedActor(req, orgId, "organizations.manage");
    if (!allowed.ok) return allowed.response;

    const currentSnapshot = await fetchInvitationWithToken(orgId, invitationId);
    if (!currentSnapshot) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }
    const { invitation: currentInvitation, token: previousToken } = currentSnapshot;

    if (currentInvitation.revokedAt || currentInvitation.acceptedAt) {
      return NextResponse.json(
        { error: "This invitation is no longer pending. It was revoked or already accepted." },
        { status: 409 },
      );
    }

    if (!timestampsMatch(currentInvitation.updatedAt, expectedUpdatedAt)) {
      return buildConflictResponse(currentInvitation);
    }

    const nextEmail =
      fields.email !== undefined
        ? normalizeOptionalStaffEmail(fields.email) || undefined
        : undefined;
    const emailChanged = nextEmail !== undefined && nextEmail !== currentInvitation.email;
    const grantedRole = fields.roleToAssign ?? currentInvitation.roleToAssign;
    const roleChanged = grantedRole !== currentInvitation.roleToAssign;
    // Redirecting a pending invitation grants its role to the new address, so
    // the editor must be able to grant that role, as for a role change (F-218).
    // Editors resend the unchanged role with other edits, which grants nothing.
    if (
      (roleChanged || emailChanged) &&
      !(await canAssignOrgRole(getServiceClient(), user.id, orgId, grantedRole))
    ) {
      await writeInvitationAuditEntry({
        orgId,
        actorId: user.id,
        actorEmail: user.email ?? null,
        action: "invitation.access_denied",
        resourceId: invitationId,
        details: {
          email: currentInvitation.email,
          requestedRole: grantedRole,
          currentRole: currentInvitation.roleToAssign,
          outcome: "rejected",
          reason: "policy_denied",
          path: "edit",
        },
        ipAddress: getRequestIp(req),
        userAgent: req.headers.get("user-agent"),
      });
      return NextResponse.json({ error: getOrgRoleGrantRefusal(grantedRole) }, { status: 403 });
    }

    const nextInvitation: Partial<Invitation> = {
      email: nextEmail,
      roleToAssign: fields.roleToAssign,
      firstName:
        fields.firstName !== undefined
          ? fields.firstName.trim()
            ? normalizeStaffName(fields.firstName)
            : ""
          : undefined,
      lastName:
        fields.lastName !== undefined
          ? fields.lastName.trim()
            ? normalizeStaffName(fields.lastName)
            : ""
          : undefined,
      phone: fields.phone !== undefined ? normalizeOptionalUsPhone(fields.phone) : undefined,
      departmentIds: fields.departmentIds,
      deptAdminIds: fields.deptAdminIds,
    };

    const changes = buildInvitationChanges(currentInvitation, nextInvitation);
    if (changes.length === 0) {
      return NextResponse.json({ success: true, invitation: currentInvitation });
    }

    // Redirecting a pending invitation to another address grants its role to
    // that address, so both changes need a Gridmaster's fresh proof (F-59), as
    // does a change to the departments it grants (F-68).
    const scopeChanged =
      !sameIdSet(fields.departmentIds, currentInvitation.departmentIds) ||
      !sameIdSet(fields.deptAdminIds, currentInvitation.deptAdminIds);
    if (
      (roleChanged || emailChanged || scopeChanged) &&
      (await actsForThePlatform(getServiceClient(), user.id))
    ) {
      const assurance = await requireSensitiveActionAuth(req);
      if ("response" in assurance) return assurance.response;
    }

    if (nextEmail !== undefined && emailChanged) {
      const targetLimit = await checkInvitationEmailLimit(nextEmail);
      if (targetLimit.misconfigured) {
        return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
      }
      if (targetLimit.limited) {
        return NextResponse.json(
          {
            error:
              "We've sent several invites to that address already. Wait a few minutes and try again.",
          },
          {
            status: 429,
            headers: { "Retry-After": String(retryAfterSeconds(targetLimit.reset)) },
          },
        );
      }
    }

    const deptSet = new Set(fields.departmentIds ?? currentInvitation.departmentIds ?? []);
    const nextDeptAdminIds =
      fields.deptAdminIds !== undefined
        ? fields.deptAdminIds.filter((id) => deptSet.has(id))
        : (currentInvitation.deptAdminIds ?? []);

    // A token proves its holder reads the inbox it was mailed to, and
    // registering trusts that to confirm the account (F-193). So a new address
    // gets a new token, which only that inbox receives.
    const reissue = emailChanged
      ? {
          token: crypto.randomUUID(),
          expires_at: new Date(Date.now() + INVITATION_LIFETIME_MS).toISOString(),
        }
      : null;

    const serviceClient = getServiceClient();
    const { data: updatedInvitation, error } = await orgDb(serviceClient, orgId)
      .query("invitations", (rows) =>
        rows.update({
          ...reissue,
          email: fields.email?.toLowerCase() ?? currentInvitation.email,
          role_to_assign: fields.roleToAssign ?? currentInvitation.roleToAssign,
          first_name: fields.firstName ?? currentInvitation.firstName ?? null,
          last_name: fields.lastName ?? currentInvitation.lastName ?? null,
          phone: fields.phone ?? currentInvitation.phone ?? null,
          department_ids: fields.departmentIds ?? currentInvitation.departmentIds ?? [],
          dept_admin_ids: nextDeptAdminIds,
          // Acceptance checks that the inviter could grant the role, so a
          // raise is attributed to the person who made it.
          ...(roleChanged ? { invited_by: user.id } : {}),
        }),
      )
      .eq("id", invitationId)
      .eq("updated_at", expectedUpdatedAt)
      .select(
        "id, org_id, invited_by, email, role_to_assign, expires_at, accepted_at, revoked_at, created_at, updated_at, employee_id, first_name, last_name, phone, department_ids, dept_admin_ids",
      )
      .maybeSingle();

    if (error) {
      if (isPendingInviteEmailConflict(error)) {
        return NextResponse.json(
          {
            error:
              "That email address already has a separate pending invitation. Revoke it first, or use a different email.",
          },
          { status: 409 },
        );
      }
      throw error;
    }

    if (!updatedInvitation) {
      const latestInvitation = await fetchInvitation(orgId, invitationId);
      if (latestInvitation) return buildConflictResponse(latestInvitation);
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }

    const latestInvitation = rowToInvitation(updatedInvitation as DbInvitation);

    if (reissue) {
      try {
        await sendPendingInvitationEmail({
          orgId,
          invitationId: latestInvitation.id,
          token: reissue.token,
          email: latestInvitation.email,
          expiresAt: reissue.expires_at,
          kind: "new",
        });
      } catch (emailError) {
        const { data: restoredInvitation, error: rollbackError } = await orgDb(serviceClient, orgId)
          .query("invitations", (rows) =>
            rows.update({
              token: previousToken,
              expires_at: currentInvitation.expiresAt,
              email: currentInvitation.email,
              role_to_assign: currentInvitation.roleToAssign,
              first_name: currentInvitation.firstName ?? null,
              last_name: currentInvitation.lastName ?? null,
              phone: currentInvitation.phone ?? null,
              department_ids: currentInvitation.departmentIds ?? [],
              dept_admin_ids: currentInvitation.deptAdminIds ?? [],
              invited_by: currentInvitation.invitedBy,
            }),
          )
          .eq("id", invitationId)
          .eq("updated_at", latestInvitation.updatedAt)
          .eq("token", reissue.token)
          .is("accepted_at", null)
          .select("id")
          .maybeSingle();
        if (rollbackError || !restoredInvitation) {
          logger.error(
            { error: rollbackError, orgId, invitationId },
            "Failed to restore invitation after an address change email failure",
          );
        }
        Sentry.captureException(emailError, {
          extra: { context: "invitation-address-change-email", orgId, invitationId },
        });
        return NextResponse.json(
          {
            error: isEmailNotConfigured(emailError)
              ? OUTAGE_REASONS.sendInvitation
              : "Couldn't send the invitation to that address. Nothing was changed.",
          },
          { status: isEmailNotConfigured(emailError) ? 503 : 502 },
        );
      }
    }

    await writeAuditEntry({
      orgId,
      actorId: user.id,
      actorEmail: user.email ?? null,
      resourceId: invitationId,
      action: "invitation.updated",
      changes,
      req,
    });

    return NextResponse.json({ success: true, invitation: latestInvitation });
  } catch (err) {
    Sentry.captureException(err, {
      extra: { context: "organizations/invitations", orgId, invitationId },
    });
    logger.error({ error: err, orgId, invitationId }, "Invitation update failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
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

  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const { orgId, invitationId, expectedUpdatedAt } = parsed.data;

  try {
    const allowed = await requirePrivilegedActor(req, orgId, "invitations.manage");
    if (!allowed.ok) return allowed.response;

    const currentInvitation = await fetchInvitation(orgId, invitationId);
    if (!currentInvitation) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }

    if (!timestampsMatch(currentInvitation.updatedAt, expectedUpdatedAt)) {
      return buildConflictResponse(currentInvitation);
    }

    const serviceClient = getServiceClient();
    const { data: updatedInvitation, error } = await orgDb(serviceClient, orgId)
      .query("invitations", (rows) => rows.update({ revoked_at: new Date().toISOString() }))
      .eq("id", invitationId)
      .eq("updated_at", expectedUpdatedAt)
      .select(
        "id, org_id, invited_by, email, role_to_assign, expires_at, accepted_at, revoked_at, created_at, updated_at, employee_id, first_name, last_name, phone, department_ids, dept_admin_ids",
      )
      .maybeSingle();

    if (error) throw error;

    if (!updatedInvitation) {
      const latestInvitation = await fetchInvitation(orgId, invitationId);
      if (latestInvitation) return buildConflictResponse(latestInvitation);
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }

    const latestInvitation = rowToInvitation(updatedInvitation as DbInvitation);

    await writeAuditEntry({
      orgId,
      actorId: user.id,
      actorEmail: user.email ?? null,
      resourceId: invitationId,
      action: "invitation.revoked",
      changes: buildInvitationRevocationChanges(),
      req,
    });

    after(() =>
      dispatchNotificationEvent(user.id, {
        action: "invitation_revoked",
        orgId,
        invitationId,
        inviteeEmail: latestInvitation.email,
      }),
    );

    return NextResponse.json({ success: true, invitation: latestInvitation });
  } catch (err) {
    Sentry.captureException(err, {
      extra: { context: "organizations/invitations", orgId, invitationId },
    });
    logger.error({ error: err, orgId, invitationId }, "Invitation revocation failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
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

  const { orgId, invitationId, expectedUpdatedAt } = parsed.data;

  try {
    const allowed = await requirePrivilegedActor(
      req,
      orgId,
      // Resending is a support job; giving someone other access is not.
      parsed.data.action === "resend" ? "invitations.manage" : "organizations.manage",
    );
    if (!allowed.ok) return allowed.response;

    // The link they hold keeps working when its replacement can't be emailed.
    if (!(await getInvitationEmailConfig())) return createInvitationEmailUnavailableResponse();

    const currentSnapshot = await fetchInvitationWithToken(orgId, invitationId);
    if (!currentSnapshot) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }
    const { invitation: currentInvitation, token: previousToken } = currentSnapshot;

    if (!timestampsMatch(currentInvitation.updatedAt, expectedUpdatedAt)) {
      return buildConflictResponse(currentInvitation);
    }

    const serviceClient = getServiceClient();

    // Asked before the recipient's send limit, so a refused attempt spends none.
    if (
      parsed.data.action === "replace_access" &&
      (await actsForThePlatform(serviceClient, user.id))
    ) {
      const assurance = await requireSensitiveActionAuth(req);
      if ("response" in assurance) return assurance.response;
    }

    const targetLimit = await checkInvitationEmailLimit(currentInvitation.email);
    if (targetLimit.misconfigured) {
      return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
    }
    if (targetLimit.limited) {
      const retryAfter = retryAfterSeconds(targetLimit.reset);
      return NextResponse.json(
        {
          error:
            "We've sent several invites to that address already. Wait a few minutes and try again.",
        },
        { status: 429, headers: { "Retry-After": String(retryAfter) } },
      );
    }

    if (parsed.data.action === "replace_access") {
      if (
        currentInvitation.revokedAt ||
        currentInvitation.acceptedAt ||
        new Date(currentInvitation.expiresAt).getTime() < Date.now()
      ) {
        return NextResponse.json(
          { error: "This invitation is no longer pending. Refresh and try again." },
          { status: 409 },
        );
      }

      if (currentInvitation.roleToAssign === parsed.data.roleToAssign) {
        return NextResponse.json({ success: true, invitation: currentInvitation });
      }

      if (!(await canAssignOrgRole(serviceClient, user.id, orgId, parsed.data.roleToAssign))) {
        await writeInvitationAuditEntry({
          orgId,
          actorId: user.id,
          actorEmail: user.email ?? null,
          action: "invitation.access_denied",
          resourceId: invitationId,
          details: {
            email: currentInvitation.email,
            requestedRole: parsed.data.roleToAssign,
            currentRole: currentInvitation.roleToAssign,
            outcome: "rejected",
            reason: "policy_denied",
            path: "replace_access",
          },
          ipAddress: getRequestIp(req),
          userAgent: req.headers.get("user-agent"),
        });
        return NextResponse.json(
          { error: getOrgRoleGrantRefusal(parsed.data.roleToAssign) },
          { status: 403 },
        );
      }

      const { data: replacementData, error: replacementError } = await serviceClient.rpc(
        "replace_pending_invitation_access",
        {
          p_org_id: orgId,
          p_invitation_id: invitationId,
          p_expected_updated_at: expectedUpdatedAt,
          p_role: parsed.data.roleToAssign,
          p_invited_by: user.id,
        },
      );
      if (replacementError) {
        const message = String(replacementError.message ?? "").toLowerCase();
        if (message.includes("changed elsewhere")) {
          const latestInvitation = await fetchInvitation(orgId, invitationId);
          if (latestInvitation) return buildConflictResponse(latestInvitation);
        }
        if (message.includes("no longer pending")) {
          return NextResponse.json(
            { error: "This invitation is no longer pending. Refresh and try again." },
            { status: 409 },
          );
        }
        if (message.includes("not found")) {
          return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
        }
        if (message.includes("invitation_tier_denied")) {
          return NextResponse.json(
            { error: getOrgRoleGrantRefusal(parsed.data.roleToAssign) },
            { status: 403 },
          );
        }
        throw replacementError;
      }

      // Rotation keeps the row, so there is no successor id: the previous
      // token, expiry and grant come back instead, for the restore below.
      const replacement = replacementData as {
        invitation_id?: string;
        token?: string;
        expires_at?: string;
        previous_token?: string;
        previous_expires_at?: string;
        previous_role?: string | null;
        previous_invited_by?: string | null;
        previous_department_ids?: number[] | null;
        previous_dept_admin_ids?: number[] | null;
      } | null;
      if (
        !replacement?.invitation_id ||
        !replacement.token ||
        !replacement.expires_at ||
        !replacement.previous_token ||
        !replacement.previous_expires_at
      ) {
        throw new Error("Invitation rotation did not return complete data.");
      }

      const replacementInvitation = await fetchInvitation(orgId, replacement.invitation_id);
      if (!replacementInvitation) {
        throw new Error("Rotated invitation could not be loaded.");
      }

      try {
        await sendPendingInvitationEmail({
          orgId,
          invitationId: replacementInvitation.id,
          token: replacement.token,
          email: replacementInvitation.email,
          expiresAt: replacement.expires_at,
          kind: "reissue",
        });
      } catch (emailError) {
        const { data: rolledBack, error: rollbackError } = await serviceClient.rpc(
          "rollback_pending_invitation_access_replacement",
          {
            p_org_id: orgId,
            p_invitation_id: replacement.invitation_id,
            p_rotated_token: replacement.token,
            p_previous_token: replacement.previous_token,
            p_previous_expires_at: replacement.previous_expires_at,
            // Without these the old link survives the failure with the new
            // access attached, while the admin is told nothing changed.
            p_previous_role: replacement.previous_role ?? null,
            p_previous_invited_by: replacement.previous_invited_by ?? null,
            p_previous_department_ids: replacement.previous_department_ids ?? null,
            p_previous_dept_admin_ids: replacement.previous_dept_admin_ids ?? null,
          },
        );
        // The restore is refused rather than applied when the row moved on, so
        // a false here is a real failure to report, not a no-op.
        if (rollbackError || (rolledBack as { restored?: boolean } | null)?.restored !== true) {
          logger.error(
            { error: rollbackError, orgId, invitationId },
            "Failed to restore the previous invitation link after email failure",
          );
        }
        Sentry.captureException(emailError, {
          extra: { context: "invitation-access-replacement-email", orgId, invitationId },
        });
        return NextResponse.json(
          {
            error: isEmailNotConfigured(emailError)
              ? OUTAGE_REASONS.sendInvitation
              : "Couldn't send the replacement invitation. The original invitation is still active.",
          },
          {
            status: isEmailNotConfigured(emailError) ? 503 : 502,
          },
        );
      }

      await writeAuditEntry({
        orgId,
        actorId: user.id,
        actorEmail: user.email ?? null,
        resourceId: invitationId,
        action: "invitation.access_replaced",
        changes: buildInvitationChanges(currentInvitation, {
          roleToAssign: parsed.data.roleToAssign,
        }),
        relatedInvitationId: replacement.invitation_id,
        req,
      });

      // One invitation, reissued with new access: nothing was revoked or
      // created, so the old pair told super admins it had been canceled.
      after(() =>
        dispatchNotificationEvent(user.id, {
          action: "invitation_resent",
          orgId,
          invitationId,
          inviteeEmail: replacementInvitation.email,
        }),
      );

      // The token goes only to the invitee's inbox, never back to the caller.
      return NextResponse.json({
        success: true,
        invitation: replacementInvitation,
        expiresAt: replacement.expires_at,
      });
    }

    // Revocation is durable: a resend rotates the token on a pending row, it
    // does not bring a revoked or accepted invitation back. The update below
    // clears revoked_at, so without this a revoked invitation could be revived
    // from any surface that offers a resend.
    if (currentInvitation.revokedAt || currentInvitation.acceptedAt) {
      return NextResponse.json(
        { error: "This invitation is no longer pending. It was revoked or already accepted." },
        { status: 409 },
      );
    }

    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + INVITATION_LIFETIME_MS).toISOString();

    const { data: updatedInvitation, error } = await orgDb(serviceClient, orgId)
      .query("invitations", (rows) =>
        rows.update({
          token,
          expires_at: expiresAt,
          revoked_at: null,
        }),
      )
      .eq("id", invitationId)
      .eq("updated_at", expectedUpdatedAt)
      .is("accepted_at", null)
      .select(
        "id, org_id, invited_by, email, role_to_assign, expires_at, accepted_at, revoked_at, created_at, updated_at, employee_id, first_name, last_name, phone, department_ids, dept_admin_ids",
      )
      .maybeSingle();

    if (error) throw error;

    if (!updatedInvitation) {
      const latestInvitation = await fetchInvitation(orgId, invitationId);
      if (latestInvitation) return buildConflictResponse(latestInvitation);
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }

    const latestInvitation = rowToInvitation(updatedInvitation as DbInvitation);

    try {
      await sendPendingInvitationEmail({
        orgId,
        invitationId: latestInvitation.id,
        token,
        email: latestInvitation.email,
        expiresAt,
        kind: "reissue",
      });
    } catch (emailError) {
      const { data: restoredInvitation, error: rollbackError } = await orgDb(serviceClient, orgId)
        .query("invitations", (rows) =>
          rows.update({
            token: previousToken,
            expires_at: currentInvitation.expiresAt,
            revoked_at: currentInvitation.revokedAt,
          }),
        )
        .eq("id", invitationId)
        .eq("updated_at", latestInvitation.updatedAt)
        .eq("token", token)
        .is("accepted_at", null)
        .select("id")
        .maybeSingle();
      if (rollbackError || !restoredInvitation) {
        logger.error(
          { error: rollbackError, orgId, invitationId },
          "Failed to restore invitation after resend email failure",
        );
      }
      Sentry.captureException(emailError, {
        extra: { context: "invitation-resend-email", orgId, invitationId },
      });
      return NextResponse.json(
        {
          error: isEmailNotConfigured(emailError)
            ? OUTAGE_REASONS.sendInvitation
            : "Couldn't send that invitation email. Try again.",
        },
        {
          status: isEmailNotConfigured(emailError) ? 503 : 502,
        },
      );
    }

    await writeAuditEntry({
      orgId,
      actorId: user.id,
      actorEmail: user.email ?? null,
      resourceId: invitationId,
      action: "invitation.resent",
      changes: [
        {
          key: "expiresAt",
          label: "Expiry",
          previousValue: currentInvitation.expiresAt,
          nextValue: expiresAt,
          previousDisplay: currentInvitation.expiresAt,
          nextDisplay: expiresAt,
          sensitive: false,
        },
      ],
      req,
    });

    after(() =>
      dispatchNotificationEvent(user.id, {
        action: "invitation_resent",
        orgId,
        invitationId,
        inviteeEmail: latestInvitation.email,
      }),
    );

    return NextResponse.json({
      success: true,
      invitation: latestInvitation,
      expiresAt,
    });
  } catch (err) {
    Sentry.captureException(err, {
      extra: { context: "organizations/invitations", orgId, invitationId },
    });
    logger.error({ error: err, orgId, invitationId }, "Invitation resend failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}

/** An omitted list changes nothing; otherwise compare as sets. */
function sameIdSet(next: number[] | undefined, current: number[] | null | undefined): boolean {
  if (next === undefined) return true;
  const currentSet = new Set(current ?? []);
  return next.length === currentSet.size && next.every((id) => currentSet.has(id));
}
