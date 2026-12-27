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
  resetPassword: vi.fn(),
  endSessions: vi.fn(),
  audit: vi.fn(),
  update: vi.fn(),
  lockDelete: vi.fn(),
  assignment: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: mocks.permission,
  requireSensitiveActionAuth: mocks.assurance,
  stepUpResponseForRefusal: async () => null,
  createRequestSupabaseClient: () => ({ rpc: mocks.rpc }),
  createAnonClient: () => ({ auth: { resetPasswordForEmail: mocks.resetPassword } }),
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/auth/revocation", () => ({ endUserSessions: mocks.endSessions }));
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
      if (table === "platform_role_assignments") {
        return {
          select: () => ({ eq: () => ({ is: () => ({ maybeSingle: mocks.assignment }) }) }),
        };
      }
      if (table === "jwt_refresh_locks") return { delete: () => ({ eq: mocks.lockDelete }) };
      return { update: (values: unknown) => ({ eq: () => mocks.update(values) }) };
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
  role: "support",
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
  mocks.permission.mockResolvedValue({ user: { id: OWNER }, role: "owner" });
  mocks.assurance.mockResolvedValue({ user: { id: OWNER } });
  mocks.rpc.mockResolvedValue({ data: { user_id: MEMBER }, error: null });
  mocks.createUser.mockResolvedValue({ data: { user: { id: MEMBER } }, error: null });
  mocks.getUserById.mockResolvedValue({
    data: { user: { email: "jordan@example.com" } },
    error: null,
  });
  mocks.assignment.mockResolvedValue({ data: { role: "support" }, error: null });
  mocks.resetPassword.mockResolvedValue({ error: null });
  mocks.lockDelete.mockResolvedValue({ error: null });
  mocks.update.mockResolvedValue({ error: null });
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

  it("creates an account for a new email and sends the link that sets its password", async () => {
    mocks.findByEmail.mockResolvedValue(null);
    const response = await post(add);
    expect(await response.json()).toMatchObject({ accountCreated: true, emailSent: true });
    expect(mocks.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: "jordan@example.com", email_confirm: true }),
    );
    expect(mocks.resetPassword).toHaveBeenCalledWith("jordan@example.com", {
      redirectTo: "http://gridmaster.localhost/reset-password",
    });
    expect(mocks.lockDelete).toHaveBeenCalledWith("user_id", MEMBER);
  });

  it("removes the account it created when the role is refused", async () => {
    mocks.findByEmail.mockResolvedValue(null);
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "TEAM_ACCOUNT_NOT_FOUND" } });
    expect((await post(add)).status).toBe(404);
    expect(mocks.deleteUser).toHaveBeenCalledWith(MEMBER);
    expect(mocks.resetPassword).not.toHaveBeenCalled();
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

  it("never hands out the Owner's role", async () => {
    expect((await post({ ...add, role: "owner" })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("ends every session when a role changes or goes", async () => {
    await post({ action: "changeRole", userId: MEMBER, role: "billing" });
    expect(mocks.rpc).toHaveBeenCalledWith("assign_platform_role", {
      p_email: "jordan@example.com",
      p_role: "billing",
    });
    await post({ action: "remove", userId: MEMBER });
    expect(mocks.rpc).toHaveBeenCalledWith("revoke_platform_role", { p_user_id: MEMBER });
    expect(mocks.endSessions).toHaveBeenCalledTimes(2);
  });

  it("deactivates only someone who holds a role, and signs them out", async () => {
    expect((await post({ action: "setActive", userId: MEMBER, active: false })).status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ deactivated_at: expect.any(String), deactivated_by: OWNER }),
    );
    expect(mocks.endSessions).toHaveBeenCalledWith(MEMBER);

    mocks.assignment.mockResolvedValue({ data: null, error: null });
    mocks.update.mockClear();
    expect((await post({ action: "setActive", userId: MEMBER, active: false })).status).toBe(404);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("refuses a change to your own access", async () => {
    expect((await post({ action: "remove", userId: OWNER.toUpperCase() })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
