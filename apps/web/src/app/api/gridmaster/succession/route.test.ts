// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const OWNER = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const mocks = vi.hoisted(() => ({
  requirePlatformPermission: vi.fn(),
  requireSensitiveActionAuth: vi.fn(),
  refuseActionBurst: vi.fn(),
  writeAudit: vi.fn(),
  endUserSessions: vi.fn(),
  rpc: vi.fn(),
  row: { data: null as unknown, error: null as unknown },
}));
vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: mocks.requirePlatformPermission,
  requireSensitiveActionAuth: mocks.requireSensitiveActionAuth,
}));
vi.mock("@/lib/platform-impact", () => ({ refuseActionBurst: mocks.refuseActionBurst }));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/auth/revocation", () => ({ endUserSessions: mocks.endUserSessions }));
vi.mock("@/app/api/gridmaster/_lib/audit", () => ({ writeGridmasterAuditLog: mocks.writeAudit }));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ maybeSingle: async () => mocks.row }) }),
    auth: {
      admin: { getUserById: async () => ({ data: { user: { email: "sam@example.com" } } }) },
    },
  }),
}));

const post = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/gridmaster/succession", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
const signIn = (id: string, access: string[]) =>
  mocks.requirePlatformPermission.mockResolvedValue({ user: { id }, access });

describe("/api/gridmaster/succession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signIn(OWNER, ["owner"]);
    mocks.requireSensitiveActionAuth.mockResolvedValue({ user: { id: OWNER } });
    mocks.refuseActionBurst.mockResolvedValue(null);
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    mocks.row = { data: null, error: null };
  });

  it("shows the arrangement to an Owner and the successor, and no other Administrator", async () => {
    mocks.row.data = { successor_id: ADMIN, requested_at: "2026-12-01T00:00:00Z" };
    const get = async () =>
      (await GET(new NextRequest("http://localhost/api/gridmaster/succession"))).json();
    const expected = {
      succession: { successorId: ADMIN, availableAt: "2026-12-08T00:00:00.000Z" },
    };
    expect(await get()).toMatchObject(expected);
    signIn(ADMIN, ["administrator"]);
    expect(await get()).toMatchObject(expected);
    signIn("33333333-3333-4333-8333-333333333333", ["administrator"]);
    expect(await get()).toEqual({ succession: null });
  });

  it("needs a recent sign-in and stays under the hourly limit", async () => {
    mocks.requireSensitiveActionAuth.mockResolvedValue({
      response: NextResponse.json({}, { status: 403 }),
    });
    expect((await post({ action: "request" })).status).toBe(403);
    mocks.requireSensitiveActionAuth.mockResolvedValue({});
    mocks.refuseActionBurst.mockResolvedValue(NextResponse.json({}, { status: 429 }));
    expect((await post({ action: "request" })).status).toBe(429);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    [{ action: "name", userId: ADMIN }, "gridmaster_succession.named"],
    [{ action: "withdraw" }, "gridmaster_succession.withdrawn"],
    [{ action: "complete" }, "gridmaster_succession.completed"],
  ])("records %o as the signed-in person", async (body, action) => {
    expect((await post(body)).status).toBe(200);
    expect(mocks.rpc.mock.calls[0]![1]).toMatchObject({ p_actor_id: OWNER });
    expect(mocks.writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action }));
    expect(mocks.endUserSessions).toHaveBeenCalledTimes(body.action === "complete" ? 1 : 0);
  });

  it("tells the Owners when the wait ends", async () => {
    mocks.rpc.mockResolvedValue({ data: "2026-12-08T20:00:00Z", error: null });
    await post({ action: "request" });
    expect(mocks.writeAudit.mock.calls[0]![0].details).toMatchObject({
      targetEmail: "sam@example.com",
      availableAt: "December 8, 2026 at 12:00 PM PST",
    });
  });

  it("names who was refused", async () => {
    mocks.rpc.mockResolvedValue({ data: ADMIN, error: null });
    await post({ action: "refuse" });
    expect(mocks.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "gridmaster_succession.refused", resourceId: ADMIN }),
    );
  });

  it("explains the database's refusals and records nothing", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "SUCCESSION_TOO_EARLY" } });
    const response = await post({ action: "complete" });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("The seven days have not passed yet.");
    expect(mocks.writeAudit).not.toHaveBeenCalled();
    expect(mocks.endUserSessions).not.toHaveBeenCalled();
  });

  it("refuses anything it doesn't know", async () => {
    expect((await post({ action: "seize" })).status).toBe(400);
    expect((await post({ action: "name", userId: "x" })).status).toBe(400);
  });
});
