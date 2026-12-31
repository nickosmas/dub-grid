import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const validateCsrfOrigin = vi.fn();
const requestRpc = vi.fn();
const serviceFrom = vi.fn();
const serviceRpc = vi.fn();
const profileUpdate = vi.fn();
const profileEq = vi.fn();
const auditInsert = vi.fn();
const membershipLookup = vi.fn();
const userSessionsIn = vi.fn();
const mobileTokensIn = vi.fn();
const membershipsIn = vi.fn();
const membershipFilters = vi.fn();
const forceLogoutOrder = vi.fn();
const profilesIn = vi.fn();
const endUserSessions = vi.fn();
const requireSensitiveActionAuth = vi.fn();
const loadPersonTarget = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  platformRpcClient: () => ({
    rpc: (name: string) => {
      const pages = { order: () => pages, range: () => requestRpc(name) };
      return pages;
    },
  }),
  requirePlatformPermission: async (req: NextRequest, permission: unknown) => ({
    access: ["owner"],
    ...(await requirePlatformPermission(req, permission)),
  }),
  refusePlatformAction: () => null,
  requireSensitiveActionAuth: (req: NextRequest) => requireSensitiveActionAuth(req),
}));

vi.mock("@/features/gridmaster/server/person-target", () => ({
  loadPersonTarget: (...args: unknown[]) => loadPersonTarget(...args),
}));

const isSwitchedOn = vi.fn(async (_key: string) => false);
vi.mock("@/lib/feature-flags", () => ({ isSwitchedOn: (key: string) => isSwitchedOn(key) }));
vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    from: serviceFrom,
    rpc: serviceRpc,
  }),
}));

vi.mock("@/lib/auth/revocation", () => ({
  endUserSessions: (userId: string) => endUserSessions(userId),
}));

vi.mock("@/lib/logger", () => ({
  default: {
    error: vi.fn(),
  },
}));

vi.mock("@/features/gridmaster/server/account-origins", async (original) => {
  const actual = await original<typeof import("@/features/gridmaster/server/account-origins")>();
  return { loadAccountOrigins: vi.fn(actual.loadAccountOrigins) };
});

import { loadAccountOrigins } from "@/features/gridmaster/server/account-origins";
import { GET, PATCH } from "./route";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const ORG_ID = "22222222-2222-4222-8222-222222222222";
const PAST_ORG_ID = "55555555-5555-4555-8555-555555555555";
const OTHER_ORG_ID = "44444444-4444-4444-8444-444444444444";

function makePatchRequest(body: unknown) {
  return new NextRequest("http://localhost/api/gridmaster/users", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

describe("GET /api/gridmaster/users", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    serviceRpc.mockResolvedValue({ data: [], error: null });
    requirePlatformPermission.mockResolvedValue({
      user: { id: "gridmaster-user", email: "gm@example.com" },
      session: { access_token: "token" },
    });
    requestRpc.mockResolvedValue({
      data: [
        {
          id: USER_ID,
          email: "user@example.com",
          platform_role: "none",
          org_role: "admin",
          org_id: ORG_ID,
          org_name: "Arden Wood",
          org_slug: "arden-wood",
          created_at: "2026-05-01T15:00:00.000Z",
          last_sign_in_at: null,
          deactivated_at: null,
        },
        {
          id: "33333333-3333-4333-8333-333333333333",
          email: "gm-target@example.com",
          platform_role: "gridmaster",
          org_role: null,
          org_id: null,
          org_name: null,
          org_slug: null,
          created_at: "2026-05-01T16:00:00.000Z",
          last_sign_in_at: null,
          deactivated_at: null,
        },
      ],
      error: null,
    });
    userSessionsIn.mockResolvedValue({
      data: [{ user_id: USER_ID, last_active_at: new Date().toISOString() }],
      error: null,
    });
    mobileTokensIn.mockResolvedValue({
      data: [{ user_id: USER_ID, disabled_at: null }],
      error: null,
    });
    membershipsIn.mockResolvedValue({
      data: [
        {
          user_id: USER_ID,
          org_id: OTHER_ORG_ID,
          org_role: "user",
          organizations: { name: "Birch Court" },
        },
        {
          user_id: USER_ID,
          org_id: ORG_ID,
          org_role: "admin",
          organizations: { name: "Arden Wood" },
        },
        {
          user_id: USER_ID,
          org_id: PAST_ORG_ID,
          org_role: "user",
          archived_at: "2026-04-01T00:00:00.000Z",
          organizations: { name: "Cedar House" },
        },
      ],
      error: null,
    });
    forceLogoutOrder.mockResolvedValue({
      data: [{ resource_id: USER_ID, created_at: "2026-05-01T17:00:00.000Z" }],
      error: null,
    });
    profilesIn.mockResolvedValue({
      data: [
        {
          id: USER_ID,
          first_name: "Dana",
          last_name: "Reyes",
          terminated_at: "2026-05-02T09:00:00.000Z",
          terminated_reason: "abuse",
        },
      ],
      error: null,
    });
    const answers: Record<string, typeof profilesIn> = {
      profiles: profilesIn,
      user_sessions: userSessionsIn,
      mobile_device_tokens: mobileTokensIn,
      organization_memberships: membershipsIn,
      audit_log: forceLogoutOrder,
    };
    serviceFrom.mockImplementation((table: string) => {
      const answer = answers[table];
      if (answer) {
        // `range` ends every read, and memberships add `returns` after it.
        let ids: string[] = [];
        const read = () => answer(table, ids);
        const chain: Record<string, unknown> = {
          select: () => chain,
          in: (_column: string, values: string[]) => ((ids = values), chain),
          is: (...args: unknown[]) => (membershipFilters(...args), chain),
          eq: (...args: unknown[]) => (
            table === "organization_memberships" && membershipFilters(...args),
            chain
          ),
          order: () => chain,
          range: () => chain,
          returns: () => chain,
          then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
            Promise.resolve(read()).then(resolve, reject),
        };
        return chain;
      }
      throw new Error(`Unexpected table: ${table}`);
    });
  });

  it("reads what it knows about hundreds of accounts in groups", async () => {
    const ids = Array.from(
      { length: 400 },
      (_, index) => `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`,
    );
    requestRpc.mockResolvedValue({
      data: ids.map((id) => ({ id, platform_role: "none", created_at: "2026-05-01T15:00:00Z" })),
      error: null,
    });
    const none = { data: [], error: null };
    for (const read of [userSessionsIn, mobileTokensIn, membershipsIn, forceLogoutOrder]) {
      read.mockResolvedValue(none);
    }
    profilesIn.mockImplementation(async (_table: string, group: string[]) => ({
      data: group.map((id) => ({ id, first_name: `N${ids.indexOf(id)}` })),
      error: null,
    }));
    vi.mocked(loadAccountOrigins).mockResolvedValueOnce(new Map());

    const response = await GET(new NextRequest("http://localhost/api/gridmaster/users"));
    const { users } = await response.json();

    expect(users).toHaveLength(400);
    expect(users.at(-1).firstName).toBe("N399");
    for (const [, group] of profilesIn.mock.calls) {
      expect((group as string[]).length).toBeLessThanOrEqual(150);
    }
  });

  it("rejects non-gridmaster sessions before loading users", async () => {
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(new NextRequest("http://localhost/api/gridmaster/users"));

    expect(response.status).toBe(403);
    expect(requestRpc).not.toHaveBeenCalled();
    expect(serviceRpc).not.toHaveBeenCalled();
  });

  it("says when an account nobody can use is due for deletion", async () => {
    serviceRpc.mockResolvedValue({
      data: [{ user_id: USER_ID, kind: "left", due_on: "2026-08-01T00:00:00.000Z" }],
      error: null,
    });
    isSwitchedOn.mockResolvedValueOnce(true);
    const response = await GET(new NextRequest("http://localhost/api/gridmaster/users"));

    const body = await response.json();
    expect(body.users[0].unused).toEqual({ kind: "left", dueOn: "2026-08-01T00:00:00.000Z" });
    expect(body.deletesUnused).toBe(true);
    expect(isSwitchedOn).toHaveBeenCalledWith("cron_unused_accounts");
    expect(serviceRpc).toHaveBeenCalledWith("list_unused_accounts", { p_user_id: null });
  });

  it("loads users with the authenticated request client", async () => {
    const response = await GET(new NextRequest("http://localhost/api/gridmaster/users"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      deletesUnused: false,
      users: [
        {
          id: USER_ID,
          email: "user@example.com",
          firstName: "Dana",
          lastName: "Reyes",
          platformRole: "none",
          orgRole: "admin",
          orgId: ORG_ID,
          orgName: "Arden Wood",
          orgSlug: "arden-wood",
          createdAt: "2026-05-01T15:00:00.000Z",
          lastSignInAt: null,
          deactivatedAt: null,
          membershipCount: 2,
          memberships: [
            { orgId: ORG_ID, orgName: "Arden Wood", orgRole: "admin" },
            { orgId: OTHER_ORG_ID, orgName: "Birch Court", orgRole: "user" },
          ],
          pastMemberships: [
            {
              orgId: PAST_ORG_ID,
              orgName: "Cedar House",
              orgRole: "user",
              leftAt: "2026-04-01T00:00:00.000Z",
            },
          ],
          unused: null,
          activeSessionCount: 1,
          mobileDeviceCount: 1,
          lastForceLogoutAt: "2026-05-01T17:00:00.000Z",
          terminatedAt: "2026-05-02T09:00:00.000Z",
          terminatedReason: "abuse",
        },
      ],
    });
    expect(membershipFilters.mock.calls).toEqual([["organizations.workspace_kind", "real"]]);
    expect(requestRpc).toHaveBeenCalledWith("get_all_users_with_profiles");
    expect(serviceRpc).not.toHaveBeenCalledWith("get_all_users_with_profiles");
  });

  it("filters gridmaster accounts out of the organization-user response", async () => {
    const response = await GET(new NextRequest("http://localhost/api/gridmaster/users"));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.users).toHaveLength(1);
    expect(body.users[0].email).toBe("user@example.com");
    expect(body.users).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ platformRole: "gridmaster" })]),
    );
  });
});

describe("PATCH /api/gridmaster/users", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    validateCsrfOrigin.mockReturnValue(null);
    requirePlatformPermission.mockResolvedValue({
      user: { id: "gridmaster-user", email: "gm@example.com" },
      session: { access_token: "token" },
    });
    requireSensitiveActionAuth.mockResolvedValue({
      user: { id: "gridmaster-user" },
      sessionId: "s",
    });
    loadPersonTarget.mockResolvedValue({ userId: USER_ID, email: "ada@example.com" });
    profileEq.mockResolvedValue({ error: null });
    profileUpdate.mockReturnValue({ eq: profileEq });
    auditInsert.mockResolvedValue({ error: null });
    serviceFrom.mockImplementation((table: string) => {
      if (table === "profiles") {
        return { update: profileUpdate };
      }
      if (table === "audit_log") {
        return { insert: auditInsert };
      }
      if (table === "organization_memberships") {
        const chain = { select: () => chain, eq: () => chain, maybeSingle: membershipLookup };
        return chain;
      }
      throw new Error(`Unexpected table: ${table}`);
    });
    membershipLookup.mockResolvedValue({ data: { org_id: ORG_ID }, error: null });
  });

  it("files the row under no organization when the person is not a member of the one sent (F-93)", async () => {
    membershipLookup.mockResolvedValueOnce({ data: null, error: null });

    const response = await PATCH(
      makePatchRequest({ userId: USER_ID, orgId: ORG_ID, deactivate: true }),
    );

    expect(response.status).toBe(200);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({ action: "user.deactivated", org_id: null }),
    );
  });

  it("rejects CSRF failures before gridmaster auth", async () => {
    validateCsrfOrigin.mockReturnValueOnce(
      NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    );

    const response = await PATCH(
      makePatchRequest({ userId: USER_ID, orgId: ORG_ID, deactivate: true }),
    );

    expect(response.status).toBe(403);
    expect(requirePlatformPermission).not.toHaveBeenCalled();
    expect(serviceFrom).not.toHaveBeenCalled();
  });

  it("rejects non-gridmaster sessions before validation", async () => {
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await PATCH(
      makePatchRequest({ userId: "not-a-uuid", orgId: ORG_ID, deactivate: true }),
    );

    expect(response.status).toBe(403);
    expect(profileUpdate).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("changes nothing on a stale session (F-80)", async () => {
    requireSensitiveActionAuth.mockResolvedValueOnce({
      response: NextResponse.json({ code: "STEP_UP_REQUIRED" }, { status: 403 }),
    });
    const response = await PATCH(
      makePatchRequest({ userId: USER_ID, orgId: ORG_ID, deactivate: true }),
    );
    expect(response.status).toBe(403);
    expect(profileUpdate).not.toHaveBeenCalled();
    expect(endUserSessions).not.toHaveBeenCalled();
  });

  it("refuses a Gridmaster target (F-80)", async () => {
    loadPersonTarget.mockResolvedValueOnce(null);
    const response = await PATCH(
      makePatchRequest({ userId: USER_ID, orgId: ORG_ID, deactivate: true }),
    );
    expect(response.status).toBe(404);
    expect(profileUpdate).not.toHaveBeenCalled();
  });

  it("validates input before mutating", async () => {
    const response = await PATCH(
      makePatchRequest({ userId: "not-a-uuid", orgId: ORG_ID, deactivate: true }),
    );

    expect(response.status).toBe(400);
    expect(profileUpdate).not.toHaveBeenCalled();
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("updates activation state, revokes issued tokens, and writes a platform audit event", async () => {
    const response = await PATCH(
      makePatchRequest({ userId: USER_ID, orgId: ORG_ID, deactivate: true }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
    expect(profileUpdate).toHaveBeenCalledWith({
      deactivated_at: expect.any(String),
      deactivated_by: "gridmaster-user",
    });
    // The account is refused at the next token issue; the watermark makes the
    // tokens already in hand fail immediately instead of at expiry.
    expect(endUserSessions).toHaveBeenCalledWith(USER_ID);
    expect(profileEq).toHaveBeenCalledWith("id", USER_ID);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: ORG_ID,
        actor_id: "gridmaster-user",
        actor_email: "gm@example.com",
        action: "user.deactivated",
        resource_type: "user",
        resource_id: USER_ID,
        details: expect.objectContaining({
          initiated_by: "gridmaster",
          targetUserId: USER_ID,
        }),
      }),
    );
  });
});
