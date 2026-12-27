import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAuthenticatedUserWithClaims = vi.fn();
const getImpersonationFromCookie = vi.fn();
const verifyImpersonationSession = vi.fn();
const serviceFrom = vi.fn();
const readOrganizationView = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  requireAuthenticatedUserWithClaims: (req: NextRequest) => requireAuthenticatedUserWithClaims(req),
}));

vi.mock("@/lib/impersonation", () => ({
  getImpersonationFromCookie: (cookie: string) => getImpersonationFromCookie(cookie),
}));

vi.mock("@/lib/impersonation-server", () => ({
  verifyImpersonationSession: (...args: unknown[]) => verifyImpersonationSession(...args),
}));

vi.mock("@/lib/organization-view-request", () => ({
  readOrganizationView: (...args: unknown[]) => readOrganizationView(...args),
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({ from: serviceFrom }),
}));

import { GET } from "./route";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const ORG_ID = "22222222-2222-4222-8222-222222222222";
const SECOND_ORG_ID = "33333333-3333-4333-8333-333333333333";

const tableResults = new Map<string, Array<{ data: unknown; error: unknown }>>();

function enqueue(table: string, ...results: Array<{ data: unknown; error?: unknown }>) {
  tableResults.set(
    table,
    results.map((result) => ({ data: result.data, error: result.error ?? null })),
  );
}

function nextResult(table: string) {
  return tableResults.get(table)?.shift() ?? { data: null, error: null };
}

function makeQuery(table: string) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    is: vi.fn(() => query),
    single: vi.fn(() => Promise.resolve(nextResult(table))),
    maybeSingle: vi.fn(() => Promise.resolve(nextResult(table))),
  };
  return query;
}

// The route derives orgId/effectiveRole from auth.claims — which
// requireAuthenticatedUserWithClaims has already sandbox-rewritten (org_id ->
// sandbox org, org_role -> "super_admin") by the time this route sees it.
// Driving these tests through `claims` directly (rather than a separately
// mocked JWT-decode helper) is what actually proves the route stays correct
// under sandbox mode: there's no other place left where a raw token re-decode
// could silently discard the sandbox rewrite (see account/permissions
// previously calling extractJwtClaims(auth.session.access_token) directly,
// which ignored auth.claims entirely).
function makeAuth(opts?: {
  factors?: Array<{ factor_type: string; status: string }>;
  orgId?: string | null;
  orgRole?: string;
  platformRole?: string;
}) {
  return {
    user: { id: USER_ID, email: "user@example.com", factors: opts?.factors },
    session: { access_token: "test-token" },
    sessionId: "auth-session-1",
    claims: {
      sub: USER_ID,
      platform_role: opts?.platformRole ?? "none",
      org_id: opts?.orgId ?? null,
      org_role: opts?.orgRole,
    },
  };
}

describe("GET /api/account/permissions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tableResults.clear();
    requireAuthenticatedUserWithClaims.mockResolvedValue(makeAuth());
    getImpersonationFromCookie.mockReturnValue(null);
    verifyImpersonationSession.mockResolvedValue(null);
    readOrganizationView.mockResolvedValue(null);
    serviceFrom.mockImplementation((table: string) => makeQuery(table));
  });

  function request() {
    return GET(new NextRequest("http://localhost/api/account/permissions"));
  }

  it("answers a team member's view with the access it shows, never their own", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "user" }),
    );
    readOrganizationView.mockResolvedValue({
      view: { orgRole: "user", orgId: ORG_ID, adminPermissions: null },
    });
    const { permissions } = await (await request()).json();
    expect(readOrganizationView).toHaveBeenCalledWith(expect.anything(), USER_ID, "auth-session-1");
    expect(permissions).toMatchObject({
      role: "user",
      orgId: ORG_ID,
      isGridmaster: false,
      isImpersonating: true,
      canEditShifts: false,
    });
    expect(serviceFrom).not.toHaveBeenCalledWith("organization_memberships");
  });

  it("passes on the refusal of a view that has ended", async () => {
    readOrganizationView.mockResolvedValue({ response: Response.json({}, { status: 403 }) });
    expect((await request()).status).toBe(403);
  });

  it("resolves super_admin permissions from the membership row of the claimed org", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "super_admin" }),
    );
    enqueue("organization_memberships", {
      data: { org_role: "super_admin", admin_permissions: null },
    });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.permissions.role).toBe("super_admin");
    expect(body.permissions.orgId).toBe(ORG_ID);
    expect(body.permissions.isSuperAdmin).toBe(true);
    expect(serviceFrom).toHaveBeenCalledWith("organization_memberships");
    expect(serviceFrom).toHaveBeenCalledWith("employees");
  });

  it("gives a demoted Super Admin their new role while the claim still says super_admin", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "super_admin" }),
    );
    enqueue("organization_memberships", {
      data: { org_role: "admin", admin_permissions: { canManageEmployees: true } },
    });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.permissions.role).toBe("admin");
    expect(body.permissions.isSuperAdmin).toBe(false);
    expect(body.permissions.canManageUsers).toBe(false);
    expect(body.permissions.canManageEmployees).toBe(true);
  });

  it("drops a demoted Admin to user while the claim still says admin", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "admin" }),
    );
    enqueue("organization_memberships", {
      data: { org_role: "user", admin_permissions: null },
    });

    const response = await request();

    const body = await response.json();
    expect(body.permissions.role).toBe("user");
    expect(body.permissions.level).toBe(0);
    expect(body.permissions.canAccessSettings).toBe(false);
  });

  it("uses claims.org_id (the sandbox-redirected org), not the profile default, when they diverge", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: SECOND_ORG_ID, orgRole: "super_admin" }),
    );
    enqueue("organization_memberships", {
      data: { org_role: "super_admin", admin_permissions: null },
    });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.permissions.orgId).toBe(SECOND_ORG_ID);
  });

  it("falls back to profile.org_id + live membership when claims lack an org id", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(makeAuth({ orgRole: "admin" }));
    enqueue("profiles", {
      data: { org_id: ORG_ID, platform_role: "none" },
    });
    enqueue("organization_memberships", {
      data: { org_role: "admin", admin_permissions: null },
    });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.permissions.orgId).toBe(ORG_ID);
    expect(body.permissions.role).toBe("admin");
  });

  it("fails closed to user permissions when no live membership exists", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(makeAuth({ orgRole: "user" }));
    enqueue("profiles", {
      data: { org_id: ORG_ID, platform_role: "none" },
    });
    enqueue("organization_memberships", { data: null });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.permissions.role).toBe("user");
    expect(body.permissions.orgId).toBeNull();
    expect(body.permissions.isSuperAdmin).toBe(false);
    expect(body.permissions.isGridmaster).toBe(false);
  });

  it("resolves a promotion from the membership row while the claim is still stale", async () => {
    // change_user_role writes the membership immediately but cannot re-mint an
    // access token that is already issued, so the claim trails the promotion.
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "user" }),
    );
    enqueue("organization_memberships", {
      data: { org_role: "super_admin", admin_permissions: null },
    });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.permissions.role).toBe("super_admin");
    expect(body.permissions.isSuperAdmin).toBe(true);
    expect(body.permissions.orgId).toBe(ORG_ID);
  });

  it("gives a promoted-but-inactive member their new role's permissions", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "user" }),
    );
    enqueue("employees", { data: { status: "inactive" } });
    enqueue("organization_memberships", {
      data: { org_role: "admin", admin_permissions: { canManageEmployees: true } },
    });

    const response = await request();

    const body = await response.json();
    expect(body.permissions.isInactive).toBe(true);
    expect(body.permissions.role).toBe("admin");
    expect(body.permissions.canManageEmployees).toBe(true);
  });

  it("fails closed to user permissions when the membership for the claimed org is gone", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "admin" }),
    );
    enqueue("organization_memberships", { data: null });

    const response = await request();

    const body = await response.json();
    expect(body.permissions.role).toBe("user");
    expect(body.permissions.orgId).toBe(ORG_ID);
    expect(serviceFrom).not.toHaveBeenCalledWith("profiles");
  });

  it("keeps an inactive admin's role and permissions, flagged inactive", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "admin" }),
    );
    enqueue("employees", { data: { status: "inactive" } });
    enqueue("organization_memberships", {
      data: {
        org_role: "admin",
        admin_permissions: {
          canManageEmployees: true,
          canPublishSchedule: true,
          canEditShifts: true,
        },
      },
    });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.permissions.isInactive).toBe(true);
    expect(body.permissions.role).toBe("admin");
    expect(body.permissions.level).toBe(2);
    expect(body.permissions.actualLevel).toBe(2);
    expect(body.permissions.canManageEmployees).toBe(true);
    expect(body.permissions.canPublishSchedule).toBe(true);
    expect(body.permissions.canEditShifts).toBe(true);
    expect(body.permissions.canViewSchedule).toBe(true);
    expect(body.permissions.orgId).toBe(ORG_ID);
  });

  it("does not consult employee status for gridmaster", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, platformRole: "gridmaster" }),
    );

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.permissions.isInactive).toBe(false);
    // Gridmasters don't have an employees row in the org they're viewing.
    expect(serviceFrom).not.toHaveBeenCalledWith("employees");
  });

  it("reports self-employment flags for a management-only super_admin", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "super_admin" }),
    );
    enqueue(
      "employees",
      { data: { status: "active" } },
      { data: { focus_area_ids: [], department_ids: [9] } },
    );

    enqueue("organization_memberships", {
      data: { org_role: "super_admin", admin_permissions: null },
    });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.permissions.isInactive).toBe(false);
    expect(body.permissions.canManageEmployees).toBe(true);
    expect(body.isOnSchedule).toBe(false);
    expect(body.isManagementUser).toBe(true);
  });

  it("flags an inactive super_admin without reducing their permissions", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "super_admin" }),
    );
    enqueue(
      "employees",
      { data: { status: "inactive" } },
      { data: { focus_area_ids: [5], department_ids: [] } },
    );

    enqueue("organization_memberships", {
      data: { org_role: "super_admin", admin_permissions: null },
    });

    const response = await request();

    const body = await response.json();
    expect(body.permissions.isInactive).toBe(true);
    expect(body.permissions.isSuperAdmin).toBe(true);
    expect(body.permissions.canManageUsers).toBe(true);
  });

  it("reports isOnSchedule for a super_admin who is also scheduled", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "super_admin" }),
    );
    enqueue(
      "employees",
      { data: { status: "active" } },
      { data: { focus_area_ids: [5], department_ids: [9] } },
    );

    enqueue("organization_memberships", {
      data: { org_role: "super_admin", admin_permissions: null },
    });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.isOnSchedule).toBe(true);
    expect(body.isManagementUser).toBe(true);
  });

  it("reports isOnSchedule for a scheduled employee", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "user" }),
    );
    enqueue(
      "employees",
      { data: { status: "active", focus_area_ids: [5], department_ids: [] } },
      { data: { status: "active", focus_area_ids: [5], department_ids: [], avatar_color: 11 } },
    );
    enqueue("profiles", { data: { org_id: null, platform_role: "none" } });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.isOnSchedule).toBe(true);
    expect(body.isManagementUser).toBe(false);
    // Their header avatar takes the color their row has on People.
    expect(body.ownAvatarColor).toBe(11);
  });

  it("reports isManagementUser for a management-only employee", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "user" }),
    );
    enqueue(
      "employees",
      { data: { status: "active", focus_area_ids: [], department_ids: [9] } },
      { data: { status: "active", focus_area_ids: [], department_ids: [9] } },
    );
    enqueue("profiles", { data: { org_id: null, platform_role: "none" } });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.isOnSchedule).toBe(false);
    expect(body.isManagementUser).toBe(true);
  });

  it("reports both flags false when the caller has no employees row", async () => {
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "user" }),
    );
    enqueue("profiles", { data: { org_id: null, platform_role: "none" } });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.isOnSchedule).toBe(false);
    expect(body.isManagementUser).toBe(false);
  });

  it("reports super_admin permissions for a sandboxed caller with no personal employee row", async () => {
    // Mirrors the sandbox override in requireAuthenticatedUserWithClaims:
    // org_id -> sandbox org, org_role -> "super_admin". Sandbox employee
    // clones have user_id stripped, so the employees lookup finds nothing —
    // this must resolve to {isOnSchedule: false, isManagementUser: false},
    // never the caller's real schedule.
    requireAuthenticatedUserWithClaims.mockResolvedValue(
      makeAuth({ orgId: ORG_ID, orgRole: "super_admin" }),
    );
    enqueue("employees", { data: null });

    enqueue("organization_memberships", {
      data: { org_role: "super_admin", admin_permissions: null },
    });

    const response = await request();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.permissions.role).toBe("super_admin");
    expect(body.permissions.orgId).toBe(ORG_ID);
    expect(body.isOnSchedule).toBe(false);
    expect(body.isManagementUser).toBe(false);
  });

  describe("impersonation", () => {
    it("verifies the impersonation cookie against the caller's own auth session", async () => {
      getImpersonationFromCookie.mockReturnValue({
        sessionId: "session-1",
        targetOrgId: ORG_ID,
        targetUserId: "target-user",
        targetOrgRole: "user",
      });
      verifyImpersonationSession.mockResolvedValue({
        targetOrgId: ORG_ID,
        targetUserId: "target-user",
        targetOrgRole: "user",
        targetOrgSlug: "calm-haven",
      });
      requireAuthenticatedUserWithClaims.mockResolvedValue(
        makeAuth({
          orgId: ORG_ID,
          platformRole: "gridmaster",
          factors: [{ factor_type: "totp", status: "verified" }],
        }),
      );
      enqueue("organization_memberships", { data: { org_role: "user", admin_permissions: null } });

      const response = await request();

      expect(response.status).toBe(200);
      expect(verifyImpersonationSession).toHaveBeenCalledWith(
        expect.anything(),
        "session-1",
        USER_ID,
        "auth-session-1",
      );
    });

    it("ignores an impersonation cookie whose session isn't verified, falling back to the caller's real permissions", async () => {
      getImpersonationFromCookie.mockReturnValue({
        sessionId: "forged-session",
        targetOrgId: SECOND_ORG_ID,
        targetUserId: "someone-elses-account",
        targetOrgRole: "super_admin",
      });
      // No matching impersonation_sessions row (expired, ended, or never real).
      verifyImpersonationSession.mockResolvedValue(null);
      requireAuthenticatedUserWithClaims.mockResolvedValue(
        makeAuth({
          orgId: ORG_ID,
          platformRole: "gridmaster",
          factors: [{ factor_type: "totp", status: "verified" }],
        }),
      );

      const response = await request();

      expect(response.status).toBe(200);
      const body = await response.json();
      // Falls through to the gridmaster's own (real) permissions, never the
      // forged cookie's target org/role.
      expect(body.permissions.role).toBe("gridmaster");
      expect(body.permissions.orgId).not.toBe(SECOND_ORG_ID);
    });
  });
});
