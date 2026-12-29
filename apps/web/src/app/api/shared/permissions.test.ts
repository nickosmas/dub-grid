import { leadRow } from "@/__tests__/helpers/platform-lead-row";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { encodeSandboxCookieValue, SANDBOX_COOKIE_NAME } from "@/lib/sandbox-cookie";

const requireAuthenticatedUser = vi.fn();
const readSessionOrgId = vi.fn();
const requirePlatformPermission = vi.fn();
const createRequestSupabaseClient = vi.fn();
const getServiceClient = vi.fn();
const readOrganizationView = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  createRequestSupabaseClient: (req: NextRequest) => createRequestSupabaseClient(req),
  requireAuthenticatedUser: (req: NextRequest) => requireAuthenticatedUser(req),
  readSessionOrgId: (req: NextRequest) => readSessionOrgId(req),
  requirePlatformPermission: (...args: unknown[]) => requirePlatformPermission(...args),
}));

vi.mock("@/lib/organization-view-request", () => ({
  readOrganizationView: (...args: unknown[]) => readOrganizationView(...args),
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => getServiceClient(),
}));

type MockAccessRow = {
  membership?: {
    org_role: string | null;
    admin_permissions: Record<string, boolean> | null;
  } | null;
  profile?: {
    platform_role: string | null;
    deactivated_at?: string | null;
    terminated_at?: string | null;
  } | null;
  organization?: {
    id?: string;
    sandbox_source_org_id?: string;
    archived_at?: string | null;
    workspace_kind?: string;
    suspended_at: string | null;
    subscription_status: string | null;
    trial_ends_at: string | null;
  } | null;
  employee?: { status?: string | null; suspended_at?: string | null } | null;
  readErrors?: Partial<Record<string, { message: string }>>;
  impersonation?: { session_id: string } | null;
  impersonationFilters?: Array<[string, unknown]>;
  setup?: Partial<MockSetupRows>;
};

type MockSetupRows = {
  focusAreas: Array<{
    id: number;
    department_id: number | null;
    archived_at: string | null;
  }>;
  shiftCategories: Array<{
    id: number;
    focus_area_id: number | null;
    archived_at: string | null;
  }>;
  jobs: Array<{
    id: number;
    assignment_mode: string;
    show_on_grid: boolean;
    focus_area_ids: number[];
    department_ids: number[];
    applicable_shift_ids: number[];
    archived_at: string | null;
  }>;
  certifications: Array<{ id: number; archived_at: string | null }>;
  orgRoles: Array<{ id: number; archived_at: string | null }>;
  departments: Array<{
    id: number;
    type: string;
    archived_at: string | null;
  }>;
  activeEmployeeCount: number;
  /** Super Admins who finished onboarding. */
  finishedSuperAdmins?: number;
};

const completeSetupRows: MockSetupRows = {
  departments: [{ id: 10, type: "scheduled", archived_at: null }],
  focusAreas: [{ id: 20, department_id: 10, archived_at: null }],
  shiftCategories: [{ id: 30, focus_area_id: 20, archived_at: null }],
  jobs: [
    {
      id: 40,
      assignment_mode: "with_shift",
      show_on_grid: true,
      focus_area_ids: [20],
      department_ids: [],
      applicable_shift_ids: [30],
      archived_at: null,
    },
  ],
  certifications: [{ id: 50, archived_at: null }],
  orgRoles: [{ id: 60, archived_at: null }],
  activeEmployeeCount: 1,
};

function createServiceClientMock(rows: MockAccessRow) {
  const setup: MockSetupRows = {
    ...completeSetupRows,
    ...(rows.setup ?? {}),
  };

  function getListData(table: string) {
    switch (table) {
      case "focus_areas":
        return setup.focusAreas;
      case "shift_categories":
        return setup.shiftCategories;
      case "jobs":
        return setup.jobs;
      case "certifications":
        return setup.certifications;
      case "organization_roles":
        return setup.orgRoles;
      case "departments":
        return setup.departments;
      case "employees":
        return null;
      default:
        return null;
    }
  }

  return {
    from(table: string) {
      return {
        select(_columns?: string, options?: { count?: string; head?: boolean }) {
          const query = {
            eq(column: string, value: unknown) {
              if (table === "impersonation_sessions")
                rows.impersonationFilters?.push([column, value]);
              return query;
            },
            is() {
              return query;
            },
            gt() {
              return query;
            },
            limit() {
              return query;
            },
            not() {
              return query;
            },
            maybeSingle: async () => ({
              data:
                table === "organization_memberships"
                  ? (rows.membership ?? null)
                  : table === "profiles"
                    ? (rows.profile ?? null)
                    : table === "platform_leads"
                      ? leadRow(rows.profile)
                      : table === "organizations"
                        ? (rows.organization ?? null)
                        : table === "employees"
                          ? (rows.employee ?? null)
                          : table === "impersonation_sessions"
                            ? (rows.impersonation ?? null)
                            : null,
              error: rows.readErrors?.[table] ?? null,
            }),
            then<TResult1 = unknown, TResult2 = never>(
              onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
              onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
            ) {
              return Promise.resolve({
                data: getListData(table),
                error: null,
                count:
                  table === "employees" && options?.count === "exact"
                    ? setup.activeEmployeeCount
                    : table === "organization_memberships" && options?.count === "exact"
                      ? (setup.finishedSuperAdmins ?? 0)
                      : null,
              }).then(onfulfilled, onrejected);
            },
          };
          return query;
        },
      };
    },
  };
}

function makeRequest(method?: string) {
  return new NextRequest("http://localhost/api/schedule/manage", { method });
}

describe("requireOrgPermissions", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // Module-level memo, so it survives between cases in this file — a
    // previous test's "setup complete" would otherwise leak into the next.
    const { resetOrgSetupCompleteMemo } = await import("./permissions");
    resetOrgSetupCompleteMemo();
    requireAuthenticatedUser.mockResolvedValue({
      user: { id: "8af6f242-c060-4920-a7db-91b4cb66fd26" },
      sessionOrgId: "11111111-1111-4111-8111-111111111111",
    });
    createRequestSupabaseClient.mockReturnValue({});
  });

  describe("a Gridmaster's changes need an impersonation (F-75)", () => {
    const ORG = "11111111-1111-4111-8111-111111111111";
    const GRIDMASTER = "8af6f242-c060-4920-a7db-91b4cb66fd26";
    const activeOrg = {
      suspended_at: null,
      subscription_status: "active",
      trial_ends_at: null,
    };

    beforeEach(() => {
      requireAuthenticatedUser.mockResolvedValue({
        user: { id: GRIDMASTER },
        sessionId: "session-1",
      });
    });

    it("refuses a Gridmaster who is not impersonating the organization", async () => {
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: null,
          profile: { platform_role: "gridmaster" },
          organization: activeOrg,
          impersonation: null,
        }),
      );
      const { requireOrgPermissions, GRIDMASTER_IMPERSONATION_REQUIRED } =
        await import("./permissions");

      const result = await requireOrgPermissions(makeRequest("POST"), ORG, () => true, {
        gridmasterNeedsImpersonation: true,
      });

      expect("response" in result && result.response.status).toBe(403);
      if ("response" in result) {
        expect(await result.response.json()).toEqual({ error: GRIDMASTER_IMPERSONATION_REQUIRED });
      }
    });

    it("lets them through an active impersonation started by this session", async () => {
      const filters: Array<[string, unknown]> = [];
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: null,
          profile: { platform_role: "gridmaster" },
          organization: activeOrg,
          impersonation: { session_id: "impersonation-1" },
          impersonationFilters: filters,
        }),
      );
      const { requireOrgPermissions } = await import("./permissions");

      const result = await requireOrgPermissions(makeRequest("POST"), ORG, () => true, {
        gridmasterNeedsImpersonation: true,
      });

      expect("response" in result).toBe(false);
      expect(filters).toEqual(
        expect.arrayContaining([
          ["gridmaster_id", GRIDMASTER],
          ["target_org_id", ORG],
          ["auth_session_id", "session-1"],
        ]),
      );
    });

    it("never asks a Gridmaster who is a member, or a request that changes nothing", async () => {
      const { requireOrgPermissions } = await import("./permissions");
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: { org_role: "super_admin", admin_permissions: null },
          profile: { platform_role: "gridmaster" },
          organization: activeOrg,
          impersonation: null,
        }),
      );
      const member = await requireOrgPermissions(makeRequest("POST"), ORG, () => true, {
        gridmasterNeedsImpersonation: true,
      });
      expect("response" in member).toBe(false);

      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: null,
          profile: { platform_role: "gridmaster" },
          organization: activeOrg,
          impersonation: null,
        }),
      );
      const read = await requireOrgPermissions(makeRequest(), ORG, () => true);
      expect("response" in read).toBe(false);
    });
  });

  describe("a DubGrid team member who is only viewing (69d)", () => {
    const ORG = "11111111-1111-4111-8111-111111111111";
    const VIEWER = "8af6f242-c060-4920-a7db-91b4cb66fd26";
    const view = { orgId: ORG, orgRole: "user", viewerRole: "owner", adminPermissions: null };
    const organization = {
      suspended_at: "2026-01-01",
      subscription_status: "canceled",
      trial_ends_at: null,
    };

    const look = async (
      isAllowed: (permissions: { isGridmaster: boolean; canEditShifts: boolean }) => boolean,
      options: Record<string, unknown> = {},
      orgId = ORG,
    ) => {
      const { requireOrgPermissions } = await import("./permissions");
      const req = makeRequest();
      req.cookies.set("dubgrid-organization-view", "{}");
      return requireOrgPermissions(req, orgId, isAllowed, options);
    };

    beforeEach(() => {
      requireAuthenticatedUser.mockResolvedValue({ user: { id: VIEWER }, sessionId: "session-1" });
      readOrganizationView.mockResolvedValue({ view });
      // The viewer is the Owner, whose own access would open everything.
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: null,
          profile: { platform_role: "gridmaster" },
          organization,
        }),
      );
    });

    it("holds the Owner to the access the view shows", async () => {
      const refused = await look((permissions) => permissions.canEditShifts);
      expect("response" in refused && refused.response.status).toBe(403);
      const asOwner = await look((permissions) => permissions.isGridmaster);
      expect("response" in asOwner && asOwner.response.status).toBe(403);

      const read = await look(() => true);
      expect(read).toMatchObject({ orgId: ORG, platformAccess: [], viewing: view });
    });

    it("reads as the person it follows, and as nobody else otherwise", async () => {
      const PERSON = "5b2f3f0e-7c1d-4a55-9d0e-2f6a1c3b4d5e";
      expect(await look(() => true)).toMatchObject({ actor: { id: VIEWER } });

      readOrganizationView.mockResolvedValue({ view: { ...view, targetUserId: PERSON } });
      const followed = await look(() => true, { actor: { id: VIEWER, email: "team@example.com" } });
      expect(followed).toMatchObject({ actor: { id: PERSON, email: undefined } });
      expect(readOrganizationView).toHaveBeenLastCalledWith(expect.anything(), VIEWER, "session-1");
    });

    it("opens no organization but the one being viewed", async () => {
      const other = await look(() => true, {}, "22222222-2222-4222-8222-222222222222");
      expect("response" in other && other.response.status).toBe(403);
    });

    it("refuses when the view has ended, without falling back to the viewer's own access", async () => {
      readOrganizationView.mockResolvedValue({ response: Response.json({}, { status: 403 }) });
      const ended = await look(() => true);
      expect("response" in ended && ended.response.status).toBe(403);
    });

    it("finds the session again for a caller passed in without one", async () => {
      await look(() => true, { actor: { id: VIEWER } });
      expect(readOrganizationView).toHaveBeenCalledWith(expect.anything(), VIEWER, "session-1");

      requireAuthenticatedUser.mockResolvedValue({ user: { id: "someone" }, sessionId: "s" });
      const other = await look(() => true, { actor: { id: VIEWER } });
      expect("response" in other && other.response.status).toBe(403);
    });
  });

  // ── Tenant isolation ──────────────────────────────────────────────────
  //
  // Authorization is answered by a live membership query, not by the JWT.
  // That matters more now that tokens are verified locally: a token can be up
  // to an hour old, so its org claims must never be the thing that grants
  // access. These lock that in.
  describe("a DubGrid team role in an organization (69b)", () => {
    const ORG = "11111111-1111-4111-8111-111111111111";
    const STAFF = "8af6f242-c060-4920-a7db-91b4cb66fd26";
    const activeOrg = { suspended_at: null, subscription_status: "active", trial_ends_at: null };

    const ask = async (
      options: Record<string, unknown>,
      rows: Partial<MockAccessRow> = {},
      isAllowed: (permissions: { isGridmaster: boolean }) => boolean = (p) => p.isGridmaster,
    ) => {
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: null,
          profile: { platform_role: "none" },
          organization: activeOrg,
          impersonation: null,
          ...rows,
        }),
      );
      const { requireOrgPermissions } = await import("./permissions");
      return requireOrgPermissions(makeRequest("POST"), ORG, isAllowed, options);
    };

    beforeEach(() => {
      requirePlatformPermission.mockImplementation(async (_req, permission) =>
        permission === "people.lookup"
          ? { user: { id: STAFF }, access: ["support"] }
          : { response: Response.json({}, { status: 403 }) },
      );
    });

    it("admits a role that holds the permission the endpoint names", async () => {
      const result = await ask({ platformPermission: "people.lookup" });
      expect("response" in result).toBe(false);
      if (!("response" in result)) expect(result.platformAccess).toEqual(["support"]);
    });

    it("refuses a role that doesn't hold it, and any endpoint that names none", async () => {
      const lacking = await ask({ platformPermission: "people.access.manage" });
      expect("response" in lacking && lacking.response.status).toBe(403);
      const unnamed = await ask({});
      expect("response" in unnamed && unnamed.response.status).toBe(403);
    });

    it("never raises an organization member who asks", async () => {
      const result = await ask(
        { platformPermission: "people.lookup" },
        { membership: { org_role: "user", admin_permissions: null } },
      );
      expect("response" in result && result.response.status).toBe(403);
      expect(requirePlatformPermission).not.toHaveBeenCalled();
    });

    it("saves a new organization's configuration without impersonating until it is set up", async () => {
      const options = {
        allowDuringSetup: true,
        gridmasterNeedsImpersonation: true,
        impersonationWaivedDuringSetup: true,
      };
      const owner = { profile: { platform_role: "gridmaster" } };
      const settingUp = await ask(options, { ...owner, setup: { departments: [] } });
      expect("response" in settingUp).toBe(false);
      const ready = await ask(options, owner);
      expect("response" in ready && ready.response.status).toBe(403);
    });
  });

  describe("the session's organization (F-194)", () => {
    const USER_ID = "8af6f242-c060-4920-a7db-91b4cb66fd26";
    const SESSION_ORG = "11111111-1111-4111-8111-111111111111";
    const OTHER_ORG = "99999999-9999-4999-8999-999999999999";
    const organization = {
      suspended_at: null,
      subscription_status: "active",
      trial_ends_at: null,
    };
    const member = {
      membership: { org_role: "admin", admin_permissions: { canManageEmployees: true } },
      profile: { platform_role: "none" },
      organization,
    };

    function signedInTo(sessionOrgId: string | null) {
      requireAuthenticatedUser.mockResolvedValue({
        user: { id: USER_ID },
        sessionId: "session-1",
        sessionOrgId,
      });
    }

    async function ask(orgId: string, options?: { actor: { id: string } }) {
      const { requireOrgPermissions } = await import("./permissions");
      return requireOrgPermissions(
        makeRequest(),
        orgId,
        () => true,
        options as Parameters<typeof requireOrgPermissions>[3],
      );
    }

    it("refuses a member of both organizations asking for the one their session isn't in", async () => {
      signedInTo(SESSION_ORG);
      getServiceClient.mockReturnValue(createServiceClientMock(member));

      const result = await ask(OTHER_ORG);

      expect("response" in result && result.response.status).toBe(403);
    });

    it("lets them work in their session's organization", async () => {
      signedInTo(SESSION_ORG);
      getServiceClient.mockReturnValue(createServiceClientMock(member));

      expect("response" in (await ask(SESSION_ORG))).toBe(false);
    });

    it("refuses a token that names no organization, rather than trusting membership alone", async () => {
      signedInTo(null);
      getServiceClient.mockReturnValue(createServiceClientMock(member));

      const result = await ask(OTHER_ORG);

      expect("response" in result && result.response.status).toBe(403);
    });

    it("refuses an actor whose token names no organization", async () => {
      readSessionOrgId.mockResolvedValue({ sessionOrgId: null });
      getServiceClient.mockReturnValue(createServiceClientMock(member));

      const result = await ask(SESSION_ORG, { actor: { id: USER_ID } });

      expect("response" in result && result.response.status).toBe(403);
    });

    it("checks a caller passed in as the actor the same way", async () => {
      readSessionOrgId.mockResolvedValue({ sessionOrgId: SESSION_ORG });
      getServiceClient.mockReturnValue(createServiceClientMock(member));

      const refused = await ask(OTHER_ORG, { actor: { id: USER_ID } });
      const allowed = await ask(SESSION_ORG, { actor: { id: USER_ID } });

      expect("response" in refused && refused.response.status).toBe(403);
      expect("response" in allowed).toBe(false);
    });

    it("refuses someone suspended from the organization, even in their own session", async () => {
      signedInTo(SESSION_ORG);
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          ...member,
          employee: { suspended_at: "2026-11-01T00:00:00.000Z" },
        }),
      );

      const result = await ask(SESSION_ORG);

      expect("response" in result && result.response.status).toBe(403);
    });

    it("refuses a sandbox reached without the cookie that re-checks access (F-198)", async () => {
      signedInTo(null);
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          ...member,
          organization: { ...organization, workspace_kind: "sandbox" },
        }),
      );

      const result = await ask(OTHER_ORG);

      expect("response" in result && result.response.status).toBe(403);
    });

    it("refuses an actor whose session no longer verifies, rather than skipping the check (F-220)", async () => {
      const { NextResponse } = await import("next/server");
      readSessionOrgId.mockResolvedValue({
        response: NextResponse.json({ error: "expired" }, { status: 401 }),
      });
      getServiceClient.mockReturnValue(createServiceClientMock(member));

      const result = await ask(OTHER_ORG, { actor: { id: USER_ID } });

      expect("response" in result && result.response.status).toBe(401);
    });

    it.each([
      "organization_memberships",
      "profiles",
      "organizations",
      "employees",
      "platform_leads",
    ])(
      "refuses when the %s read fails, rather than reading it as no row (F-220)",
      async (table) => {
        signedInTo(SESSION_ORG);
        getServiceClient.mockReturnValue(
          createServiceClientMock({
            ...member,
            readErrors: { [table]: { message: "connection reset" } },
          }),
        );

        const result = await ask(SESSION_ORG);

        expect("response" in result && result.response.status).toBe(503);
      },
    );

    it("leaves a Gridmaster free to manage other organizations", async () => {
      signedInTo(SESSION_ORG);
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: null,
          profile: { platform_role: "gridmaster" },
          organization,
        }),
      );

      expect("response" in (await ask(OTHER_ORG))).toBe(false);
    });
  });

  describe("tenant isolation", () => {
    const OTHER_ORG = "99999999-9999-4999-8999-999999999999";

    it("rejects a stale claimed org and cross-tenant requested org without a live membership", async () => {
      requireAuthenticatedUser.mockResolvedValue({
        user: {
          id: "8af6f242-c060-4920-a7db-91b4cb66fd26",
          app_metadata: { org_id: "11111111-1111-4111-8111-111111111111" },
        },
      });
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: null,
          profile: { platform_role: "none" },
          organization: {
            suspended_at: null,
            subscription_status: "active",
            trial_ends_at: null,
          },
        }),
      );

      const { requireOrgPermissions } = await import("./permissions");
      const result = await requireOrgPermissions(makeRequest(), OTHER_ORG, () => true);

      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(403);
      }
    });

    it("rejects a removed membership even when the setup-complete cache is warm", async () => {
      const ORG = "11111111-1111-4111-8111-111111111111";
      const { requireOrgPermissions } = await import("./permissions");

      // A successful request warms the positive-only setup cache.
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: { org_role: "admin", admin_permissions: null },
          profile: { platform_role: "none" },
          organization: {
            suspended_at: null,
            subscription_status: "active",
            trial_ends_at: null,
          },
          employee: { status: "active" },
        }),
      );
      const allowed = await requireOrgPermissions(makeRequest(), ORG, () => true);
      expect("response" in allowed).toBe(false);

      // Membership is removed while the token and setup cache are stale. The
      // very next request must still fail before cached setup can matter.
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: null,
          profile: { platform_role: "none" },
          organization: {
            suspended_at: null,
            subscription_status: "active",
            trial_ends_at: null,
          },
          employee: { status: "active" },
        }),
      );
      const denied = await requireOrgPermissions(makeRequest(), ORG, () => true);

      expect("response" in denied).toBe(true);
      if ("response" in denied) {
        expect(denied.response.status).toBe(403);
      }
    });

    it("rejects a caller whose membership in the requested org is archived", async () => {
      // An archived membership doesn't come back from the query at all — the
      // lookup filters `archived_at is null` — so it reads as "no membership".
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: null,
          profile: { platform_role: "none" },
          organization: {
            suspended_at: null,
            subscription_status: "active",
            trial_ends_at: null,
          },
        }),
      );

      const { requireOrgPermissions } = await import("./permissions");
      const result = await requireOrgPermissions(makeRequest("POST"), OTHER_ORG, () => true);

      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(403);
      }
    });

    it("rejects a member of an archived organization even for recovery endpoints", async () => {
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: { org_role: "super_admin", admin_permissions: null },
          profile: { platform_role: "none" },
          organization: {
            archived_at: "2026-08-27T00:00:00.000Z",
            suspended_at: null,
            subscription_status: "active",
            trial_ends_at: null,
          },
        }),
      );

      const { requireOrgPermissions } = await import("./permissions");
      const result = await requireOrgPermissions(
        makeRequest(),
        "11111111-1111-4111-8111-111111111111",
        (permissions) => permissions.isSuperAdmin,
        { allowDuringSetup: true, allowLockedOrganization: true },
      );

      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(403);
        await expect(result.response.json()).resolves.toEqual({
          error: "This organization is no longer available.",
        });
      }
    });

    it("derives the caller's role from the membership row, not from a claim", async () => {
      // The membership row says "user"; nothing the caller could put in a
      // token changes that.
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: { org_role: "user", admin_permissions: null },
          profile: { platform_role: "none" },
          organization: {
            suspended_at: null,
            subscription_status: "active",
            trial_ends_at: null,
          },
          employee: { status: "active" },
        }),
      );

      const { requireOrgPermissions } = await import("./permissions");
      const result = await requireOrgPermissions(
        makeRequest(),
        "11111111-1111-4111-8111-111111111111",
        (permissions) => permissions.isSuperAdmin,
      );

      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(403);
      }
    });
  });

  it.each([
    ["deactivated", { platform_role: "none", deactivated_at: "2026-09-19T10:00:00.000Z" }],
    ["terminated", { platform_role: "none", terminated_at: "2026-09-19T10:00:00.000Z" }],
  ])(
    "refuses a %s caller even with a live membership and a valid token",
    async (_label, profile) => {
      // The JWT hook refuses these accounts at the next token issue; this is the
      // guard for the token they already hold.
      getServiceClient.mockReturnValue(
        createServiceClientMock({
          membership: { org_role: "super_admin", admin_permissions: null },
          profile,
          organization: {
            suspended_at: null,
            subscription_status: "active",
            trial_ends_at: null,
          },
          employee: { status: "active" },
        }),
      );

      const { requireOrgPermissions } = await import("./permissions");
      const result = await requireOrgPermissions(
        makeRequest(),
        "11111111-1111-4111-8111-111111111111",
        () => true,
        { allowLockedOrganization: true, allowDuringSetup: true },
      );

      expect("response" in result).toBe(true);
      if ("response" in result) {
        expect(result.response.status).toBe(403);
        await expect(result.response.json()).resolves.toEqual(
          expect.objectContaining({ code: "ACCOUNT_DISABLED" }),
        );
      }
    },
  );

  it("blocks regular users from org-scoped APIs when billing is locked", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: { org_role: "user", admin_permissions: null },
        profile: { platform_role: "none" },
        organization: {
          suspended_at: null,
          subscription_status: "canceled",
          trial_ends_at: null,
        },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      () => true,
    );

    expect("response" in result).toBe(true);
    if ("response" in result) {
      expect(result.response.status).toBe(403);
      await expect(result.response.json()).resolves.toEqual({
        error:
          "Organization unavailable. Your organization opens up once your administrator finishes setup.",
      });
    }
  });

  it("blocks regular admins from org-scoped APIs when billing is locked", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: { org_role: "admin", admin_permissions: null },
        profile: { platform_role: "none" },
        organization: {
          suspended_at: null,
          subscription_status: "canceled",
          trial_ends_at: null,
        },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      () => true,
    );

    expect("response" in result).toBe(true);
    if ("response" in result) {
      expect(result.response.status).toBe(403);
    }
  });

  it("blocks super admins from operational org-scoped APIs when billing is locked", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: { org_role: "super_admin", admin_permissions: null },
        profile: { platform_role: "none" },
        organization: {
          suspended_at: null,
          subscription_status: "canceled",
          trial_ends_at: null,
        },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      (permissions) => permissions.isSuperAdmin,
    );

    expect("response" in result).toBe(true);
    if ("response" in result) {
      expect(result.response.status).toBe(403);
    }
  });

  it("keeps gridmasters available for locked organization recovery", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: null,
        profile: { platform_role: "gridmaster" },
        organization: {
          suspended_at: null,
          subscription_status: "canceled",
          trial_ends_at: null,
        },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      (permissions) => permissions.isGridmaster,
    );

    expect("response" in result).toBe(false);
    if (!("response" in result)) {
      expect(result.permissions.isGridmaster).toBe(true);
    }
  });

  it("blocks operational org-scoped APIs while setup is incomplete", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: { org_role: "admin", admin_permissions: null },
        profile: { platform_role: "none" },
        organization: {
          suspended_at: null,
          subscription_status: "active",
          trial_ends_at: null,
        },
        setup: {
          focusAreas: [],
          activeEmployeeCount: 0,
        },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      () => true,
    );

    expect("response" in result).toBe(true);
    if ("response" in result) {
      expect(result.response.status).toBe(403);
      await expect(result.response.json()).resolves.toEqual({
        error:
          "Organization unavailable. Your organization opens up once your administrator finishes setup.",
      });
    }
  });

  describe("after setup is finished (F-302)", () => {
    const ORG = "11111111-1111-4111-8111-111111111111";
    const access = {
      membership: { org_role: "user", admin_permissions: null },
      profile: { platform_role: "none" },
      organization: { suspended_at: null, subscription_status: "active", trial_ends_at: null },
    } as const;
    const allowed = async (setup: Partial<MockSetupRows>) => {
      getServiceClient.mockReturnValue(createServiceClientMock({ ...access, setup }));
      const { requireOrgPermissions } = await import("./permissions");
      return !("response" in (await requireOrgPermissions(makeRequest(), ORG, () => true)));
    };

    it.each([
      ["every shift", { shiftCategories: [] }],
      ["every schedule area", { focusAreas: [] }],
      ["every role", { orgRoles: [] }],
      ["every certification", { certifications: [] }],
      ["every department", { departments: [] }],
    ])("stays open when %s is archived", async (_name, setup) => {
      expect(await allowed({ ...setup, finishedSuperAdmins: 1 })).toBe(true);
    });

    it("ignores an archived shift a job still names, before setup is finished", async () => {
      const shift = { id: 31, focus_area_id: 20, archived_at: "2026-12-01T00:00:00Z" };
      const jobs = [{ ...completeSetupRows.jobs[0]!, applicable_shift_ids: [30, 31] }];
      expect(
        await allowed({ shiftCategories: [...completeSetupRows.shiftCategories, shift], jobs }),
      ).toBe(true);
    });

    it("still waits for the first active person", async () => {
      expect(await allowed({ finishedSuperAdmins: 1, activeEmployeeCount: 0 })).toBe(false);
    });
  });

  it("never memoizes an incomplete setup, so finishing it takes effect at once", async () => {
    // The in-process memo in front of the Redis lookup holds only `true`, for
    // the same reason Redis does: incomplete -> complete is the transition an
    // admin is actively waiting on. Memoizing `false` would leave them staring
    // at a locked org after they finished setting it up.
    const ORG = "11111111-1111-4111-8111-111111111111";
    const access = {
      membership: { org_role: "admin", admin_permissions: null },
      profile: { platform_role: "none" },
      organization: {
        suspended_at: null,
        subscription_status: "active",
        trial_ends_at: null,
      },
    } as const;

    const { requireOrgPermissions } = await import("./permissions");

    getServiceClient.mockReturnValue(
      createServiceClientMock({ ...access, setup: { focusAreas: [], activeEmployeeCount: 0 } }),
    );
    const blocked = await requireOrgPermissions(makeRequest(), ORG, () => true);
    expect("response" in blocked).toBe(true);

    // Same org, setup now finished — must be seen on the very next request.
    getServiceClient.mockReturnValue(createServiceClientMock({ ...access }));
    const allowed = await requireOrgPermissions(makeRequest(), ORG, () => true);
    expect("response" in allowed).toBe(false);
  });

  it("allows setup-required org APIs while setup is incomplete", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: { org_role: "admin", admin_permissions: null },
        profile: { platform_role: "none" },
        organization: {
          suspended_at: null,
          subscription_status: "active",
          trial_ends_at: null,
        },
        setup: {
          focusAreas: [],
          activeEmployeeCount: 0,
        },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      () => true,
      { allowDuringSetup: true },
    );

    expect("response" in result).toBe(false);
  });

  it("answers inside a test sandbox whose copied setup is incomplete", async () => {
    const SOURCE = "11111111-1111-4111-8111-111111111111";
    const SANDBOX = "33333333-3333-4333-8333-333333333333";
    const USER = "8af6f242-c060-4920-a7db-91b4cb66fd26";
    const SESSION = "22222222-2222-4222-8222-222222222222";
    requireAuthenticatedUser.mockResolvedValue({ user: { id: USER }, sessionId: SESSION });
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: { org_role: "admin", admin_permissions: null },
        profile: { platform_role: "none" },
        organization: {
          id: SANDBOX,
          sandbox_source_org_id: SOURCE,
          suspended_at: null,
          subscription_status: "active",
          trial_ends_at: null,
        },
        setup: { focusAreas: [], activeEmployeeCount: 0 },
      }),
    );
    const cookie = encodeSandboxCookieValue({
      sandboxOrgId: SANDBOX,
      userId: USER,
      sessionId: SESSION,
    });

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      new NextRequest("http://localhost/api/schedule/manage", {
        headers: { cookie: `${SANDBOX_COOKIE_NAME}=${cookie}` },
      }),
      SOURCE,
      () => true,
    );

    expect("response" in result).toBe(false);
    if (!("response" in result)) expect(result.orgId).toBe(SANDBOX);
  });

  it("allows bootstrap recovery APIs while billing is locked", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: { org_role: "admin", admin_permissions: null },
        profile: { platform_role: "none" },
        organization: {
          suspended_at: null,
          subscription_status: "canceled",
          trial_ends_at: null,
        },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      () => true,
      { allowDuringSetup: true, allowLockedOrganization: true },
    );

    expect("response" in result).toBe(false);
  });

  it("keeps gridmasters available when organization setup is incomplete", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: null,
        profile: { platform_role: "gridmaster" },
        organization: {
          suspended_at: null,
          subscription_status: "active",
          trial_ends_at: null,
        },
        setup: {
          focusAreas: [],
          activeEmployeeCount: 0,
        },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      (permissions) => permissions.isGridmaster,
    );

    expect("response" in result).toBe(false);
  });

  it("keeps an inactive admin's manage capability that admin_permissions grants", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: { org_role: "admin", admin_permissions: { canManageEmployees: true } },
        profile: { platform_role: "none" },
        organization: {
          suspended_at: null,
          subscription_status: "active",
          trial_ends_at: null,
        },
        employee: { status: "inactive" },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      (permissions) => permissions.canManageEmployees,
    );

    expect("response" in result).toBe(false);
    if (!("response" in result)) {
      expect(result.permissions.canManageEmployees).toBe(true);
    }
  });

  it("leaves an active admin's manage capability intact", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: { org_role: "admin", admin_permissions: { canManageEmployees: true } },
        profile: { platform_role: "none" },
        organization: {
          suspended_at: null,
          subscription_status: "active",
          trial_ends_at: null,
        },
        employee: { status: "active" },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      (permissions) => permissions.canManageEmployees,
    );

    expect("response" in result).toBe(false);
    if (!("response" in result)) {
      expect(result.permissions.canManageEmployees).toBe(true);
      expect(result.permissions.isInactive).toBe(false);
    }
  });

  it("does not strip a super_admin's permissions even if their employees row is inactive", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: { org_role: "super_admin", admin_permissions: null },
        profile: { platform_role: "none" },
        organization: {
          suspended_at: null,
          subscription_status: "active",
          trial_ends_at: null,
        },
        employee: { status: "inactive" },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      (permissions) => permissions.isSuperAdmin,
    );

    expect("response" in result).toBe(false);
    if (!("response" in result)) {
      expect(result.permissions.isSuperAdmin).toBe(true);
      expect(result.permissions.isInactive).toBe(false);
    }
  });

  it("does not strip a gridmaster's permissions even if they have a stale inactive employees row", async () => {
    getServiceClient.mockReturnValue(
      createServiceClientMock({
        membership: null,
        profile: { platform_role: "gridmaster" },
        organization: {
          suspended_at: null,
          subscription_status: "active",
          trial_ends_at: null,
        },
        employee: { status: "inactive" },
      }),
    );

    const { requireOrgPermissions } = await import("./permissions");
    const result = await requireOrgPermissions(
      makeRequest(),
      "11111111-1111-4111-8111-111111111111",
      (permissions) => permissions.isGridmaster,
    );

    expect("response" in result).toBe(false);
    if (!("response" in result)) {
      expect(result.permissions.isGridmaster).toBe(true);
      expect(result.permissions.isInactive).toBe(false);
    }
  });

  describe("ignoreSandbox misuse guard", () => {
    function baseRows() {
      return createServiceClientMock({
        membership: { org_role: "super_admin", admin_permissions: null },
        profile: { platform_role: "none" },
        organization: {
          suspended_at: null,
          subscription_status: "active",
          trial_ends_at: null,
        },
      });
    }

    it("allows ignoreSandbox on a GET request", async () => {
      getServiceClient.mockReturnValue(baseRows());

      const { requireOrgPermissions } = await import("./permissions");
      const result = await requireOrgPermissions(
        makeRequest("GET"),
        "11111111-1111-4111-8111-111111111111",
        () => true,
        { ignoreSandbox: true },
      );

      expect("response" in result).toBe(false);
    });

    it("throws if ignoreSandbox is combined with a mutating request method", async () => {
      getServiceClient.mockReturnValue(baseRows());

      const { requireOrgPermissions } = await import("./permissions");

      // This must fail loudly rather than silently letting a sandboxed
      // caller's write reach their real org — ignoreSandbox is meant for
      // read-only endpoints (e.g. billing) only.
      await expect(
        requireOrgPermissions(
          makeRequest("POST"),
          "11111111-1111-4111-8111-111111111111",
          () => true,
          { ignoreSandbox: true },
        ),
      ).rejects.toThrow(/ignoreSandbox must not be used with POST/);
    });
  });
});
