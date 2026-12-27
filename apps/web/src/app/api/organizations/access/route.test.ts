import { leadRow } from "@/__tests__/helpers/platform-lead-row";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const validateCsrfOrigin = vi.fn();
const requireAuthenticatedUser = vi.fn();
const checkRateLimit = vi.fn();
const requireOrgPermissions = vi.fn();
const dispatchNotificationEvent = vi.fn();
const endUserSessionsInOrganization = vi.fn();
const cacheDel = vi.fn();
const membershipSelectEq2 = vi.fn();
const membershipUpdateEq3 = vi.fn();
const profileMaybeSingle = vi.fn();
const getUserById = vi.fn();
const auditInsert = vi.fn();
const superAdminCountIs = vi.fn();
const buildMembershipAccessChanges = vi.fn(
  (..._args: unknown[]) => [] as Array<{ key: string; label: string }>,
);
const rpc = vi.fn();
const userRpc = vi.fn();
const userClient = { rpc: (...args: unknown[]) => userRpc(...args) };

vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));
const requireSensitiveActionAuth = vi.fn();
vi.mock("@/lib/api-auth", () => ({
  requireAuthenticatedUser: (req: NextRequest) => requireAuthenticatedUser(req),
  requireSensitiveActionAuth: (req: NextRequest) => requireSensitiveActionAuth(req),
  // As the real helper: a database STEP_UP_REQUIRED becomes the route's step-up answer.
  stepUpResponseForRefusal: async (
    req: NextRequest,
    error: { message?: string; code?: string } | null,
  ) => {
    if (error?.message !== "STEP_UP_REQUIRED" || error.code !== "42501") return null;
    const assurance = await requireSensitiveActionAuth(req);
    return "response" in assurance ? assurance.response : null;
  },
}));
vi.mock("@/lib/rate-limit", () => ({
  apiLimiter: {},
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
}));
vi.mock("@/app/api/shared/permissions", () => ({
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/access-management", () => ({
  buildMembershipAccessChanges: (...args: unknown[]) => buildMembershipAccessChanges(...args),
  buildMembershipRemovalChanges: vi.fn(() => []),
}));
vi.mock("@/features/notifications/server/events", () => ({
  dispatchNotificationEvent: (...args: unknown[]) => dispatchNotificationEvent(...args),
}));
vi.mock("@/lib/auth/revocation", () => ({
  endUserSessionsInOrganization: (...args: unknown[]) => endUserSessionsInOrganization(...args),
}));
const offboardRemovedMember = vi.fn();
vi.mock("@/features/employees/server/status-change", () => ({
  offboardRemovedMember: (...args: unknown[]) => offboardRemovedMember(...args),
  requestInfo: () => ({ ipAddress: null, userAgent: null }),
}));
vi.mock("@/lib/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cache")>()),
  cacheDel: (...keys: string[]) => cacheDel(...keys),
}));
// Identity-ish mapper so tests can control the shape of `currentUser` directly
// via the mocked membership row, instead of dealing with the real mapping.
vi.mock("@/lib/db/mappers", () => ({
  membershipRowToOrganizationUser: (row: Record<string, unknown>) => ({
    userId: row.user_id,
    orgRole: row.org_role,
    adminPermissions: row.admin_permissions ?? null,
    updatedAt: row.updated_at,
  }),
}));

const REQUESTED_ORG_ID = "11111111-1111-4111-8111-111111111111";
const SANDBOX_ORG_ID = "99999999-9999-4999-8999-999999999999";
const ACTOR_ID = "22222222-2222-4222-8222-222222222222";
const TARGET_USER_ID = "33333333-3333-4333-8333-333333333333";
const UPDATED_AT = "2026-01-01T00:00:00.000Z";

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      if (table === "organization_memberships") {
        return {
          select: vi.fn((_cols: string, opts?: { count?: string }) => {
            if (opts?.count) {
              return {
                eq: vi.fn(() => ({
                  eq: vi.fn(() => ({
                    is: superAdminCountIs,
                  })),
                })),
              };
            }
            // orgDb adds org_id first, so the filters are read by column.
            const filters: Record<string, string> = {};
            const filtered = {
              eq: vi.fn((column: string, value: string) => {
                filters[column] = value;
                return filtered;
              }),
              maybeSingle: () => membershipSelectEq2(filters.user_id, filters.org_id),
            };
            return filtered;
          }),
          update: vi.fn(() => {
            const filters: Record<string, string> = {};
            const filtered = {
              eq: vi.fn((column: string, value: string) => {
                filters[column] = value;
                return filtered;
              }),
              select: vi.fn(() => ({
                maybeSingle: () =>
                  membershipUpdateEq3(filters.user_id, filters.org_id, filters.updated_at),
              })),
            };
            return filtered;
          }),
        };
      }
      if (table === "platform_leads") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: leadRow((await profileMaybeSingle()).data),
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "profiles") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: profileMaybeSingle,
            })),
          })),
        };
      }
      if (table === "audit_log") {
        return { insert: auditInsert };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
    auth: { admin: { getUserById } },
    rpc: (...args: unknown[]) => rpc(...args),
  }),
}));

function makeDeleteRequest() {
  return new NextRequest("http://localhost/api/organizations/access", {
    method: "DELETE",
    body: JSON.stringify({
      orgId: REQUESTED_ORG_ID,
      userId: TARGET_USER_ID,
      expectedUpdatedAt: UPDATED_AT,
    }),
  });
}

describe("DELETE /api/organizations/access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requireAuthenticatedUser.mockResolvedValue({ user: { id: ACTOR_ID } });
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    profileMaybeSingle.mockResolvedValue({
      data: { first_name: "Target", last_name: "User", platform_role: "none", created_at: null },
      error: null,
    });
    getUserById.mockResolvedValue({ data: { user: { email: "target@test.com" } } });
    auditInsert.mockResolvedValue({ error: null });
    endUserSessionsInOrganization.mockResolvedValue(undefined);
    cacheDel.mockResolvedValue(undefined);
  });

  it("mutates the effective (sandbox-redirected) org and revokes the removed user's sessions", async () => {
    // requireOrgPermissions redirects: caller's request carries the REAL org,
    // but a sandbox cookie is active, so the effective org is the sandbox.
    requireOrgPermissions.mockResolvedValue({
      orgId: SANDBOX_ORG_ID,
      userClient,
      permissions: { isGridmaster: false },
      platformAccess: [],
    });

    const membershipRow = {
      user_id: TARGET_USER_ID,
      org_id: SANDBOX_ORG_ID,
      org_role: "admin",
      admin_permissions: null,
      updated_at: UPDATED_AT,
    };
    membershipSelectEq2.mockResolvedValue({ data: membershipRow, error: null });
    membershipUpdateEq3.mockResolvedValue({ data: { id: "m-1" }, error: null });

    const { DELETE } = await import("./route");
    const res = await DELETE(makeDeleteRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(requireOrgPermissions).toHaveBeenCalledWith(
      expect.anything(),
      REQUESTED_ORG_ID,
      expect.any(Function),
      { platformPermission: "people.access.manage" },
    );
    // Every downstream call must use the SANDBOX org, never the raw requested org.
    expect(membershipSelectEq2).toHaveBeenCalledWith(TARGET_USER_ID, SANDBOX_ORG_ID);
    expect(membershipUpdateEq3).toHaveBeenCalledWith(TARGET_USER_ID, SANDBOX_ORG_ID, UPDATED_AT);
    expect(endUserSessionsInOrganization).toHaveBeenCalledWith(TARGET_USER_ID, SANDBOX_ORG_ID);
    expect(auditInsert).toHaveBeenCalledWith(expect.objectContaining({ org_id: SANDBOX_ORG_ID }));
    expect(dispatchNotificationEvent).toHaveBeenCalledWith(
      ACTOR_ID,
      expect.objectContaining({ orgId: SANDBOX_ORG_ID }),
    );
    expect(body.success).toBe(true);
    // Their staff record there is offboarded too, the record an Offboard leaves (51k).
    expect(offboardRemovedMember).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: SANDBOX_ORG_ID,
        actor: expect.objectContaining({ id: ACTOR_ID, isGridmaster: false, isSuperAdmin: true }),
      }),
      TARGET_USER_ID,
    );
    expect(offboardRemovedMember.mock.invocationCallOrder[0]).toBeGreaterThan(
      membershipUpdateEq3.mock.invocationCallOrder[0],
    );
    // An organization's own admin is never asked for fresh proof (F-96).
    expect(requireSensitiveActionAuth).not.toHaveBeenCalled();
  });

  it("removes for a Gridmaster with fresh proof (F-96)", async () => {
    requireOrgPermissions.mockResolvedValue({
      orgId: REQUESTED_ORG_ID,
      userClient,
      permissions: { isGridmaster: true },
      platformAccess: ["owner"],
    });
    requireSensitiveActionAuth.mockResolvedValueOnce({ user: { id: ACTOR_ID } });
    membershipSelectEq2.mockResolvedValue({
      data: {
        user_id: TARGET_USER_ID,
        org_id: REQUESTED_ORG_ID,
        org_role: "admin",
        admin_permissions: null,
        updated_at: UPDATED_AT,
      },
      error: null,
    });
    membershipUpdateEq3.mockResolvedValue({ data: { id: "m-1" }, error: null });

    const { DELETE } = await import("./route");
    const res = await DELETE(makeDeleteRequest());

    expect(res.status).toBe(200);
    expect(requireSensitiveActionAuth).toHaveBeenCalledTimes(1);
    expect(membershipUpdateEq3).toHaveBeenCalled();
  });

  it("asks a Gridmaster for fresh proof and removes nothing without it (F-96)", async () => {
    requireOrgPermissions.mockResolvedValue({
      orgId: REQUESTED_ORG_ID,
      userClient,
      permissions: { isGridmaster: true },
      platformAccess: ["owner"],
    });
    requireSensitiveActionAuth.mockResolvedValueOnce({
      response: new Response(JSON.stringify({ code: "STEP_UP_REQUIRED", method: "totp" }), {
        status: 403,
      }),
    });

    const { DELETE } = await import("./route");
    const res = await DELETE(makeDeleteRequest());

    expect(res.status).toBe(403);
    expect(membershipSelectEq2).not.toHaveBeenCalled();
    expect(membershipUpdateEq3).not.toHaveBeenCalled();
    expect(endUserSessionsInOrganization).not.toHaveBeenCalled();
  });
});

function makePatchRequest(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/organizations/access", {
    method: "PATCH",
    body: JSON.stringify({
      orgId: REQUESTED_ORG_ID,
      userId: TARGET_USER_ID,
      expectedUpdatedAt: UPDATED_AT,
      ...body,
    }),
  });
}

describe("PATCH /api/organizations/access notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requireAuthenticatedUser.mockResolvedValue({ user: { id: ACTOR_ID, email: "actor@test.com" } });
    // Fresh proof already given, unless a test says otherwise.
    requireSensitiveActionAuth.mockResolvedValue({ user: { id: ACTOR_ID } });
    checkRateLimit.mockResolvedValue({ limited: false, misconfigured: false });
    requireOrgPermissions.mockResolvedValue({
      orgId: REQUESTED_ORG_ID,
      userClient,
      permissions: { isGridmaster: false },
      platformAccess: [],
    });
    profileMaybeSingle.mockResolvedValue({
      data: { first_name: "Target", last_name: "User", platform_role: "none", created_at: null },
      error: null,
    });
    getUserById.mockResolvedValue({ data: { user: { email: "target@test.com" } } });
    auditInsert.mockResolvedValue({ error: null });
    membershipUpdateEq3.mockResolvedValue({ data: { id: "m-1" }, error: null });
    rpc.mockResolvedValue({ data: "m-1", error: null });
    userRpc.mockResolvedValue({ error: null });
    buildMembershipAccessChanges.mockReturnValue([{ key: "orgRole", label: "Role" }]);
  });

  it("sends only the role notification when a promotion clears admin permissions", async () => {
    membershipSelectEq2.mockResolvedValue({
      data: {
        user_id: TARGET_USER_ID,
        org_id: REQUESTED_ORG_ID,
        org_role: "user",
        admin_permissions: { canViewStaff: true, canViewSchedule: true },
        updated_at: UPDATED_AT,
      },
      error: null,
    });

    const { PATCH } = await import("./route");
    const res = await PATCH(makePatchRequest({ orgRole: "super_admin" }));

    expect(res.status).toBe(200);
    // As the caller, so the RPC's own identity and tier guards run as well.
    expect(userRpc).toHaveBeenCalledWith(
      "change_user_role",
      expect.objectContaining({ p_new_role: "super_admin", p_changed_by_id: ACTOR_ID }),
    );
    expect(rpc).not.toHaveBeenCalledWith("change_user_role", expect.anything());
    expect(dispatchNotificationEvent).toHaveBeenCalledTimes(1);
    expect(dispatchNotificationEvent).toHaveBeenCalledWith(
      ACTOR_ID,
      expect.objectContaining({ action: "role_changed", fromRole: "user", toRole: "super_admin" }),
    );
  });

  // A Gridmaster can raise anyone to Super Admin in any organization (41d3, F-16).
  it("asks a Gridmaster for fresh proof before changing a role", async () => {
    requireOrgPermissions.mockResolvedValue({
      orgId: REQUESTED_ORG_ID,
      userClient,
      permissions: { isGridmaster: true },
      platformAccess: ["owner"],
    });
    requireSensitiveActionAuth.mockResolvedValueOnce({
      response: new Response(JSON.stringify({ code: "STEP_UP_REQUIRED", method: "totp" }), {
        status: 403,
      }),
    });
    membershipSelectEq2.mockResolvedValue({
      data: {
        user_id: TARGET_USER_ID,
        org_id: REQUESTED_ORG_ID,
        org_role: "user",
        admin_permissions: null,
        updated_at: UPDATED_AT,
      },
      error: null,
    });

    const { PATCH } = await import("./route");
    const res = await PATCH(makePatchRequest({ orgRole: "super_admin" }));

    expect(res.status).toBe(403);
    expect(userRpc).not.toHaveBeenCalled();
  });

  it("asks a Gridmaster for fresh proof before changing only permissions (41d4, F-61)", async () => {
    requireOrgPermissions.mockResolvedValue({
      orgId: REQUESTED_ORG_ID,
      userClient,
      permissions: { isGridmaster: true },
      platformAccess: ["owner"],
    });
    requireSensitiveActionAuth.mockResolvedValueOnce({
      response: new Response(JSON.stringify({ code: "STEP_UP_REQUIRED", method: "totp" }), {
        status: 403,
      }),
    });
    membershipSelectEq2.mockResolvedValue({
      data: {
        user_id: TARGET_USER_ID,
        org_id: REQUESTED_ORG_ID,
        org_role: "admin",
        admin_permissions: { canViewStaff: true, canEditShifts: false },
        updated_at: UPDATED_AT,
      },
      error: null,
    });

    const { PATCH } = await import("./route");
    const res = await PATCH(
      makePatchRequest({ adminPermissions: { canViewStaff: true, canEditShifts: true } }),
    );

    expect(res.status).toBe(403);
    expect(membershipUpdateEq3).not.toHaveBeenCalled();
    expect(userRpc).not.toHaveBeenCalled();
  });

  // A left-open Super Admin session could otherwise mint another Super Admin (F-249).
  it("asks an organization's own Super Admin for fresh proof before changing a role", async () => {
    membershipSelectEq2.mockResolvedValue({
      data: {
        user_id: TARGET_USER_ID,
        org_id: REQUESTED_ORG_ID,
        org_role: "user",
        admin_permissions: null,
        updated_at: UPDATED_AT,
      },
      error: null,
    });
    requireSensitiveActionAuth.mockResolvedValueOnce({
      response: new Response(JSON.stringify({ code: "STEP_UP_REQUIRED", method: "password" }), {
        status: 403,
      }),
    });

    const { PATCH } = await import("./route");
    const res = await PATCH(makePatchRequest({ orgRole: "super_admin" }));

    expect(res.status).toBe(403);
    expect(userRpc).not.toHaveBeenCalled();
  });

  it("asks for fresh proof to turn a permission on, and none to turn one off", async () => {
    const admin = (canEditShifts: boolean) => ({
      data: {
        user_id: TARGET_USER_ID,
        org_id: REQUESTED_ORG_ID,
        org_role: "admin",
        admin_permissions: { canViewStaff: true, canEditShifts },
        updated_at: UPDATED_AT,
      },
      error: null,
    });
    const { PATCH } = await import("./route");

    membershipSelectEq2.mockResolvedValue(admin(true));
    await PATCH(
      makePatchRequest({ adminPermissions: { canViewStaff: true, canEditShifts: false } }),
    );
    expect(requireSensitiveActionAuth).not.toHaveBeenCalled();

    membershipSelectEq2.mockResolvedValue(admin(false));
    await PATCH(
      makePatchRequest({ adminPermissions: { canViewStaff: true, canEditShifts: true } }),
    );
    expect(requireSensitiveActionAuth).toHaveBeenCalledTimes(1);
  });

  it("still spells out permission edits that leave the role alone", async () => {
    membershipSelectEq2.mockResolvedValue({
      data: {
        user_id: TARGET_USER_ID,
        org_id: REQUESTED_ORG_ID,
        org_role: "admin",
        admin_permissions: { canViewStaff: true, canEditShifts: false },
        updated_at: UPDATED_AT,
      },
      error: null,
    });

    const { PATCH } = await import("./route");
    const res = await PATCH(
      makePatchRequest({ adminPermissions: { canViewStaff: true, canEditShifts: true } }),
    );

    expect(res.status).toBe(200);
    // The ledger names who changed the permissions (F-266).
    expect(rpc).toHaveBeenCalledWith(
      "update_member_admin_permissions",
      expect.objectContaining({
        p_user_id: TARGET_USER_ID,
        p_admin_permissions: expect.objectContaining({ canEditShifts: true }),
        p_expected_updated_at: UPDATED_AT,
        p_changed_by_id: ACTOR_ID,
      }),
    );
    expect(userRpc).not.toHaveBeenCalledWith("change_user_role", expect.anything());
    expect(dispatchNotificationEvent).toHaveBeenCalledTimes(1);
    expect(dispatchNotificationEvent).toHaveBeenCalledWith(
      ACTOR_ID,
      expect.objectContaining({ action: "admin_permissions_changed" }),
    );
  });
});
