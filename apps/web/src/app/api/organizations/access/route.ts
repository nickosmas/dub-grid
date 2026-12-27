import { orgDb } from "@/lib/db/org-db";
import { auditOrigin } from "@/lib/audit/origin";
import { NextRequest, NextResponse, after } from "next/server";
import { z } from "zod";
import { isGridmasterAccess } from "@dubgrid/authz";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { validateCsrfOrigin } from "@/lib/csrf";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import {
  requireAuthenticatedUser,
  requireSensitiveActionAuth,
  stepUpResponseForRefusal,
} from "@/lib/api-auth";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import {
  buildMembershipAccessChanges,
  buildMembershipRemovalChanges,
} from "@/lib/access-management";
import { membershipRowToOrganizationUser } from "@/lib/db/mappers";
import type { DbOrganizationMembership } from "@/lib/db/types";
import type { AdminPermissions, OrganizationUser, PlatformRole } from "@/types";
import { dispatchNotificationEvent } from "@/features/notifications/server/events";
import { endUserSessionsInOrganization } from "@/lib/auth/revocation";
import { offboardRemovedMember, requestInfo } from "@/features/employees/server/status-change";
import {
  changedElsewhereMessage,
  SELF_ACTION_FORBIDDEN_CODE,
  SELF_ACTION_FORBIDDEN_MESSAGE,
} from "@dubgrid/domain";
import { grantsAdminPermission, READ_ONLY_PERMS } from "@dubgrid/authz";
import { API_ERRORS } from "@dubgrid/client-errors";

export const dynamic = "force-dynamic";

function selfActionForbiddenResponse() {
  return NextResponse.json(
    { error: SELF_ACTION_FORBIDDEN_MESSAGE, code: SELF_ACTION_FORBIDDEN_CODE },
    { status: 403 },
  );
}

// READ_ONLY_PERMS is the runtime shape of AdminPermissions (the interface
// itself is types-only), so it is the list of keys this column may hold.
const ADMIN_PERMISSION_KEYS = new Set(Object.keys(READ_ONLY_PERMS));

// Keys stay optional — buildPermissionContext resolves a partial object against
// the read-only base — but unknown keys are rejected rather than persisted into
// the JSONB and copied verbatim into role_change_log.permissions_after.
const adminPermissionsSchema = z
  .record(z.string(), z.boolean())
  .refine((value) => Object.keys(value).every((key) => ADMIN_PERMISSION_KEYS.has(key)), {
    message: "Unknown admin permission key",
  });

const patchSchema = z.object({
  orgId: z.guid(),
  userId: z.guid(),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  orgRole: z.enum(["super_admin", "admin", "user"]).optional(),
  adminPermissions: adminPermissionsSchema.nullable().optional(),
});

const deleteSchema = z.object({
  orgId: z.guid(),
  userId: z.guid(),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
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
): Promise<
  | { ok: true; orgId: string; userClient: RoleChangeClient; isGridmaster: boolean }
  | { ok: false; response: NextResponse }
> {
  const auth = await requireOrgPermissions(
    req,
    orgId,
    (permissions) => permissions.isGridmaster || permissions.isSuperAdmin,
    { platformPermission: "people.access.manage" },
  );
  if ("response" in auth) {
    return { ok: false, response: auth.response };
  }

  // Return the EFFECTIVE org (sandbox-redirected). Callers must mutate this org,
  // not the raw client-supplied orgId — otherwise a sandbox user passes the gate
  // against their sandbox but writes the real org. See SECURITY_AUDIT / H-1.
  return {
    ok: true,
    orgId: auth.orgId,
    // The database doesn't know a working role as a Gridmaster, so its change
    // runs through the server, which names the actor for it to check.
    userClient:
      auth.platformAccess.length > 0 && !isGridmasterAccess(auth.platformAccess)
        ? auth.serviceClient
        : auth.userClient,
    isGridmaster: auth.permissions.isGridmaster,
  };
}

type RoleChangeClient = Extract<
  Awaited<ReturnType<typeof requireOrgPermissions>>,
  { userClient: unknown }
>["userClient"];

async function fetchOrganizationUser(
  orgId: string,
  userId: string,
): Promise<OrganizationUser | null> {
  const serviceClient = getServiceClient();
  const { data: membership, error } = await orgDb(serviceClient, orgId)
    .query("organization_memberships", (rows) =>
      rows.select(
        "id, user_id, org_id, org_role, admin_permissions, joined_at, updated_at, archived_at, archived_by, department_ids, dept_admin_ids, phone, onboarding_completed_at, tooltip_tours_completed",
      ),
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!membership) return null;

  const [{ data: profile }, authResult] = await Promise.all([
    serviceClient
      .from("profiles")
      .select("first_name, last_name, platform_role, created_at")
      .eq("id", userId)
      .maybeSingle(),
    serviceClient.auth.admin.getUserById(userId),
  ]);

  if (profile?.platform_role === "gridmaster") {
    return null;
  }

  return membershipRowToOrganizationUser(membership as DbOrganizationMembership, {
    email: authResult.data.user?.email ?? null,
    firstName: (profile?.first_name as string | null) ?? null,
    lastName: (profile?.last_name as string | null) ?? null,
    platformRole: (profile?.platform_role as PlatformRole | null) ?? "none",
    createdAt: (profile?.created_at as string | null) ?? null,
    lastSignInAt: authResult.data.user?.last_sign_in_at ?? null,
  });
}

function buildConflictResponse(latestUser: OrganizationUser) {
  return NextResponse.json(
    {
      error: changedElsewhereMessage("their access"),
      code: "ORG_ACCESS_CONFLICT",
      user: latestUser,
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
  changes: ReturnType<typeof buildMembershipAccessChanges>;
  req: NextRequest;
}) {
  const serviceClient = getServiceClient();
  const { error } = await serviceClient.from("audit_log").insert({
    ...(await auditOrigin()),
    org_id: input.orgId,
    actor_id: input.actorId,
    actor_email: input.actorEmail,
    action: input.action,
    resource_type: "organization_membership",
    resource_id: input.resourceId,
    details: {
      changedFields: input.changes.map((change) => change.key),
      changes: input.changes.map((change) => ({
        field: change.key,
        label: change.label,
        from: change.previousValue,
        to: change.nextValue,
      })),
    },
    ip_address: getRequestIp(input.req),
    user_agent: input.req.headers.get("user-agent"),
  });

  if (error) {
    logger.error(
      { error, orgId: input.orgId, resourceId: input.resourceId },
      "Organization access audit log write failed",
    );
  }
}

export async function PATCH(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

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

  const {
    orgId: requestedOrgId,
    userId,
    expectedUpdatedAt,
    orgRole,
    adminPermissions,
  } = parsed.data;
  // Effective (sandbox-redirected) org; reassigned after the gate. Declared
  // here so the catch block can reference it for logging.
  let orgId = requestedOrgId;

  try {
    const allowed = await requirePrivilegedActor(req, requestedOrgId);
    if (!allowed.ok) return allowed.response;
    // Mutate the effective (sandbox-redirected) org, never the raw request orgId.
    orgId = allowed.orgId;

    const currentUser = await fetchOrganizationUser(orgId, userId);
    if (!currentUser) {
      return NextResponse.json({ error: "User membership not found" }, { status: 404 });
    }

    // Self-action guard: you cannot change your own access record — neither
    // role nor admin_permissions. Role self-changes are blocked at the RPC
    // boundary anyway; permission-only self-edits used to be allowed on the
    // theory that they were inert for super_admins, but that assumption
    // depends on UI behavior. Block both at the API boundary so future UI
    // changes can't accidentally expose this. (audit M1)
    if (userId === user.id) {
      const roleWouldChange = orgRole !== undefined && orgRole !== currentUser.orgRole;
      const permissionsWouldChange =
        adminPermissions !== undefined &&
        JSON.stringify(adminPermissions ?? null) !==
          JSON.stringify(currentUser.adminPermissions ?? null);
      if (roleWouldChange || permissionsWouldChange) {
        return selfActionForbiddenResponse();
      }
    }

    if (!timestampsMatch(currentUser.updatedAt, expectedUpdatedAt)) {
      return buildConflictResponse(currentUser);
    }

    const nextRole = orgRole ?? currentUser.orgRole;
    const nextPermissions =
      nextRole === "admin"
        ? adminPermissions !== undefined
          ? (adminPermissions as AdminPermissions | null)
          : currentUser.adminPermissions
        : null;

    const changes = buildMembershipAccessChanges(currentUser, {
      orgRole: nextRole,
      adminPermissions: nextPermissions,
    });

    if (changes.length === 0) {
      return NextResponse.json({ success: true, user: currentUser });
    }

    const serviceClient = getServiceClient();

    const roleChanged = currentUser.orgRole !== nextRole;
    // A Gridmaster can change roles and permissions in any organization, up to
    // Super Admin, so either needs fresh proof, as its role grant by email does
    // (41d3, F-16; 41d4, F-61). Anyone else needs it to change a role or turn a
    // permission on: a left-open Super Admin session could otherwise mint
    // another Super Admin (F-249). Turning switches off needs none.
    if (
      allowed.isGridmaster ||
      roleChanged ||
      grantsAdminPermission(currentUser.adminPermissions, nextPermissions)
    ) {
      const assurance = await requireSensitiveActionAuth(req);
      if ("response" in assurance) return assurance.response;
    }
    if (roleChanged) {
      // As the caller, so the RPC's own identity and tier guards run too. Under
      // the service role auth.uid() is null and they passed vacuously.
      const { error } = await allowed.userClient.rpc("change_user_role", {
        p_target_user_id: userId,
        p_new_role: nextRole,
        p_changed_by_id: user.id,
        p_idempotency_key: `${userId}-${nextRole}-${Date.now()}`,
        p_org_id: orgId,
        p_expected_updated_at: expectedUpdatedAt,
      });

      if (error) {
        const stepUp = await stepUpResponseForRefusal(req, error);
        if (stepUp) return stepUp;
        const latestUser = await fetchOrganizationUser(orgId, userId);
        if (latestUser && !timestampsMatch(latestUser.updatedAt, expectedUpdatedAt)) {
          return buildConflictResponse(latestUser);
        }
        throw error;
      }
    }

    const latestAfterRole = await fetchOrganizationUser(orgId, userId);
    if (!latestAfterRole) {
      return NextResponse.json({ error: "User membership not found" }, { status: 404 });
    }

    if (
      !timestampsMatch(latestAfterRole.updatedAt, expectedUpdatedAt) &&
      currentUser.orgRole === nextRole
    ) {
      return buildConflictResponse(latestAfterRole);
    }

    const permissionsChanged =
      JSON.stringify(currentUser.adminPermissions ?? null) !==
      JSON.stringify(nextPermissions ?? null);

    if (permissionsChanged) {
      // Through the RPC so the permission ledger names who made the change;
      // a direct service-role update has no auth.uid() to record (F-266).
      const { data: updatedMembership, error } = await serviceClient.rpc(
        "update_member_admin_permissions",
        {
          p_org_id: orgId,
          p_user_id: userId,
          p_admin_permissions: nextPermissions,
          p_expected_updated_at: latestAfterRole.updatedAt,
          p_changed_by_id: user.id,
        },
      );

      if (error) throw error;

      if (!updatedMembership) {
        const latestUser = await fetchOrganizationUser(orgId, userId);
        if (latestUser) return buildConflictResponse(latestUser);
      }
    }

    const latestUser = await fetchOrganizationUser(orgId, userId);
    if (!latestUser) {
      return NextResponse.json({ error: "User membership not found" }, { status: 404 });
    }

    await writeAuditEntry({
      orgId,
      actorId: user.id,
      actorEmail: user.email ?? null,
      resourceId: userId,
      action: "organization_access.updated",
      changes,
      req,
    });

    if (roleChanged) {
      after(() =>
        dispatchNotificationEvent(user.id, {
          action: "role_changed",
          orgId,
          targetUserId: userId,
          fromRole: currentUser.orgRole ?? "user",
          toRole: nextRole,
        }),
      );
    }

    // A role change already carries the whole story ("your role changed from
    // User to Super Admin"), and the permission rows it drags along are
    // bookkeeping: leaving admin nulls the per-key grants, so enumerating them
    // reads as a punitive list of revoked access to someone who was just
    // promoted. Only a permission-only edit (still an admin, keys retuned) is
    // worth spelling out.
    if (permissionsChanged && !roleChanged) {
      after(() =>
        dispatchNotificationEvent(user.id, {
          action: "admin_permissions_changed",
          orgId,
          targetUserId: userId,
          before: (currentUser.adminPermissions ?? null) as Record<string, boolean> | null,
          after: (nextPermissions ?? null) as Record<string, boolean> | null,
        }),
      );
    }

    return NextResponse.json({ success: true, user: latestUser });
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "organizations/access", orgId, userId } });
    logger.error({ error: err, orgId, userId }, "Organization access update failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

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

  const { orgId: requestedOrgId, userId, expectedUpdatedAt } = parsed.data;
  // Effective (sandbox-redirected) org; reassigned after the gate. Declared here
  // so the catch block can reference it for logging.
  let orgId = requestedOrgId;

  // Self-action guard: you cannot remove yourself from the organization.
  if (userId === user.id) {
    return selfActionForbiddenResponse();
  }

  try {
    const allowed = await requirePrivilegedActor(req, requestedOrgId);
    if (!allowed.ok) return allowed.response;
    // Mutate the effective (sandbox-redirected) org, never the raw request orgId.
    orgId = allowed.orgId;
    // A Gridmaster can remove anyone from any organization, so it needs fresh
    // proof, as its role and permission changes do (F-96).
    if (allowed.isGridmaster) {
      const assurance = await requireSensitiveActionAuth(req);
      if ("response" in assurance) return assurance.response;
    }

    const currentUser = await fetchOrganizationUser(orgId, userId);
    if (!currentUser) {
      return NextResponse.json({ error: "User membership not found" }, { status: 404 });
    }

    if (!timestampsMatch(currentUser.updatedAt, expectedUpdatedAt)) {
      return buildConflictResponse(currentUser);
    }

    const serviceClient = getServiceClient();

    if (currentUser.orgRole === "super_admin") {
      const { count, error } = await orgDb(serviceClient, orgId)
        .query("organization_memberships", (rows) =>
          rows.select("*", { count: "exact", head: true }),
        )
        .eq("org_role", "super_admin")
        .is("archived_at", null);

      if (error) throw error;
      if ((count ?? 0) <= 1) {
        return NextResponse.json(
          { error: "They're the only Super Admin. Make someone else a Super Admin first." },
          { status: 400 },
        );
      }
    }

    const { data: updatedMembership, error } = await orgDb(serviceClient, orgId)
      .query("organization_memberships", (rows) =>
        rows.update({
          archived_at: new Date().toISOString(),
          archived_by: user.id,
        }),
      )
      .eq("user_id", userId)
      .eq("updated_at", expectedUpdatedAt)
      .select("id")
      .maybeSingle();

    if (error) throw error;

    if (!updatedMembership) {
      const latestUser = await fetchOrganizationUser(orgId, userId);
      if (latestUser) return buildConflictResponse(latestUser);
      return NextResponse.json({ error: "User membership not found" }, { status: 404 });
    }

    // RLS derives the tenant from the token's org claim. Archiving the
    // membership prevents future refreshes, but does not invalidate an access
    // token that has already been issued. End this organization's sessions
    // before responding so the former member cannot keep reading it with that
    // token; their other organizations stay signed in (owner, 2026-11-13).
    await endUserSessionsInOrganization(userId, orgId);

    await offboardRemovedMember(
      {
        serviceClient,
        orgId,
        actor: {
          id: user.id,
          email: user.email ?? null,
          isGridmaster: allowed.isGridmaster,
          isSuperAdmin: !allowed.isGridmaster,
        },
        request: requestInfo(req),
      },
      userId,
    );

    await writeAuditEntry({
      orgId,
      actorId: user.id,
      actorEmail: user.email ?? null,
      resourceId: userId,
      action: "user.removed_from_org",
      changes: buildMembershipRemovalChanges(currentUser),
      req,
    });

    after(() =>
      dispatchNotificationEvent(user.id, {
        action: "membership_removed",
        orgId,
        removedUserId: userId,
      }),
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "organizations/access", orgId, userId } });
    logger.error({ error: err, orgId, userId }, "Organization access removal failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}
