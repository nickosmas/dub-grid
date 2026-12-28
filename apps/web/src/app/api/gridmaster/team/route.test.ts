// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  permission: vi.fn(),
  assurance: vi.fn(),
  rpc: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  getUserById: vi.fn(),
  findByEmail: vi.fn(),
  sendInvitation: vi.fn(),
  endSessions: vi.fn(),
  audit: vi.fn(),
  lockDelete: vi.fn(),
  readAccess: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: mocks.permission,
  requireSensitiveActionAuth: mocks.assurance,
  stepUpResponseForRefusal: async () => null,
  createRequestSupabaseClient: () => ({ rpc: mocks.rpc }),
}));
vi.mock("@/features/gridmaster/server/team-invitations", () => ({
  sendTeamInvitation: (_db: unknown, input: unknown) => mocks.sendInvitation(input),
  readTeamInvitationDeadlines: async () => new Map(),
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/auth/revocation", () => ({ endUserSessions: mocks.endSessions }));
vi.mock("@/lib/platform-team", () => ({ readTeamAccess: mocks.readAccess }));
vi.mock("@/lib/supabase-admin-users", () => ({ findAuthUserByEmail: mocks.findByEmail }));
vi.mock("@/app/api/gridmaster/_lib/audit", () => ({ writeGridmasterAuditLog: mocks.audit }));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    auth: {
      admin: {
        createUser: mocks.createUser,
        deleteUser: mocks.deleteUser,
        getUserById: mocks.getUserById,
      },
    },
    from: (table: string) => {
      if (table === "jwt_refresh_locks") return { delete: () => ({ eq: mocks.lockDelete }) };
      throw new Error(`Unexpected table ${table}`);
    },
  }),
}));

import { GET, POST } from "./route";

const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const add = {
  action: "add",
  email: "Jordan@Example.com",
  firstName: "Jordan",
  lastName: "Pike",
  access: ["support"],
};

const post = (body: unknown) =>
  POST(
    new NextRequest("http://gridmaster.localhost/api/gridmaster/team", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  mocks.permission.mockResolvedValue({ user: { id: OWNER }, access: ["owner"] });
  mocks.assurance.mockResolvedValue({ user: { id: OWNER } });
  mocks.rpc.mockResolvedValue({ data: { user_id: MEMBER }, error: null });
  mocks.createUser.mockResolvedValue({ data: { user: { id: MEMBER } }, error: null });
  mocks.getUserById.mockResolvedValue({
    data: { user: { email: "jordan@example.com" } },
    error: null,
  });
  mocks.readAccess.mockResolvedValue(["support"]);
  mocks.sendInvitation.mockResolvedValue(true);
  mocks.lockDelete.mockResolvedValue({ error: null });
});

describe("the Gridmaster team", () => {
  it("asks for the Owner's permission before it reads or changes anyone", async () => {
    mocks.permission.mockResolvedValue({ response: NextResponse.json({}, { status: 403 }) });
    expect((await GET(new NextRequest("http://localhost/api/gridmaster/team"))).status).toBe(403);
    expect((await post(add)).status).toBe(403);
    expect(mocks.permission).toHaveBeenCalledWith(expect.anything(), "team.manage");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("needs a recent sign-in for every change", async () => {
    mocks.assurance.mockResolvedValue({ response: NextResponse.json({}, { status: 403 }) });
    expect((await post({ action: "remove", userId: MEMBER })).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("creates an account for a new email and sends its invitation", async () => {
    mocks.findByEmail.mockResolvedValue(null);
    const response = await post(add);
    expect(await response.json()).toMatchObject({ accountCreated: true, emailSent: true });
    expect(mocks.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: "jordan@example.com", email_confirm: true }),
    );
    expect(mocks.sendInvitation).toHaveBeenCalledWith({
      userId: MEMBER,
      email: "jordan@example.com",
      sentBy: OWNER,
    });
    expect(mocks.lockDelete).toHaveBeenCalledWith("user_id", MEMBER);
  });

  it("removes the account it created when the role is refused", async () => {
    mocks.findByEmail.mockResolvedValue(null);
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "TEAM_ACCOUNT_NOT_FOUND" } });
    expect((await post(add)).status).toBe(404);
    expect(mocks.deleteUser).toHaveBeenCalledWith(MEMBER);
    expect(mocks.sendInvitation).not.toHaveBeenCalled();
  });

  it("refuses an account that belongs to an organization, and leaves it alone", async () => {
    mocks.findByEmail.mockResolvedValue({ id: MEMBER });
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "TEAM_ACCOUNT_IN_ORGANIZATION" } });
    const response = await post(add);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("Use a different email");
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(mocks.endSessions).not.toHaveBeenCalled();
  });

  it.each([[["owner"]], [["administrator", "support"]], [["support", "support"]], [[]]])(
    "refuses %j as someone's access",
    async (access) => {
      expect((await post({ ...add, access })).status).toBe(400);
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );

  it("sends a new invitation to someone who hasn't signed in", async () => {
    const response = await post({ action: "invite", userId: MEMBER });
    expect(await response.json()).toEqual({ success: true, emailSent: true });
    expect(mocks.sendInvitation).toHaveBeenCalledWith({
      userId: MEMBER,
      email: "jordan@example.com",
      sentBy: OWNER,
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "gridmaster_team.invited", resourceId: MEMBER }),
    );
  });

  it("invites nobody who has a password already", async () => {
    mocks.getUserById.mockResolvedValue({
      data: { user: { email: "jordan@example.com", last_sign_in_at: "2026-12-01T00:00:00Z" } },
      error: null,
    });
    expect((await post({ action: "invite", userId: MEMBER })).status).toBe(409);
    expect(mocks.sendInvitation).not.toHaveBeenCalled();
  });

  it("lets an Administrator invite only the roles below", async () => {
    mocks.permission.mockResolvedValue({ user: { id: OWNER }, access: ["administrator"] });
    mocks.readAccess.mockResolvedValue(["administrator"]);
    expect((await post({ action: "invite", userId: MEMBER })).status).toBe(403);
    expect(mocks.sendInvitation).not.toHaveBeenCalled();
  });

  it("never changes an Owner here", async () => {
    mocks.readAccess.mockResolvedValue(["owner"]);
    expect((await post({ action: "remove", userId: MEMBER })).status).toBe(404);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("ends every session when a role changes or goes", async () => {
    const access = ["billing", "engineering"];
    await post({ action: "changeAccess", userId: MEMBER, access });
    expect(mocks.rpc).toHaveBeenCalledWith("set_platform_team_access", {
      p_email: "jordan@example.com",
      p_access: access,
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ fromRole: "support", toRole: "billing, engineering" }),
      }),
    );
    await post({ action: "remove", userId: MEMBER });
    expect(mocks.rpc).toHaveBeenCalledWith("revoke_platform_role", { p_user_id: MEMBER });
    expect(mocks.endSessions).toHaveBeenCalledTimes(2);
  });

  it("deactivates only someone who holds a role, and signs them out", async () => {
    expect((await post({ action: "setActive", userId: MEMBER, active: false })).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("set_gridmaster_account_deactivated", {
      p_target_user_id: MEMBER,
      p_deactivate: true,
    });
    expect(mocks.endSessions).toHaveBeenCalledWith(MEMBER);

    mocks.readAccess.mockResolvedValue([]);
    mocks.rpc.mockClear();
    expect((await post({ action: "setActive", userId: MEMBER, active: false })).status).toBe(404);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("says when a change takes an Owner", async () => {
    mocks.readAccess.mockResolvedValue(["administrator"]);
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "TEAM_ACCOUNT_ABOVE_YOU" } });
    const response = await post({ action: "setActive", userId: MEMBER, active: true });
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("Only an Owner can make this change.");
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("refuses a change to your own access", async () => {
    expect((await post({ action: "remove", userId: OWNER.toUpperCase() })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
