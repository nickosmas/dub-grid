import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const requireSensitiveActionAuth = vi.fn();
const rpc = vi.fn();
const deleteUserAccountWithCleanup = vi.fn();
const refuseActionBurst = vi.fn();

const holds = vi.hoisted(() => ({ people: [] as string[], organizations: [] as string[] }));
vi.mock("@/lib/db/legal-holds", () => ({
  ACCOUNT_KEPT_MESSAGE: "kept",
  isAccountHeld: async (_db: unknown, id: string) => holds.people.includes(id),
  readHeldAccounts: async () => new Set(holds.people),
  readHeldOrganizations: async () => holds.organizations,
}));
vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: (...args: unknown[]) => requirePlatformPermission(...args),
  requireSensitiveActionAuth: (...args: unknown[]) => requireSensitiveActionAuth(...args),
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));
vi.mock("@/lib/platform-impact", () => ({
  refuseActionBurst: (...args: unknown[]) => refuseActionBurst(...args),
}));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({ rpc }) }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/features/account/server/account-deletion", () => ({
  deleteUserAccountWithCleanup: (...args: unknown[]) => deleteUserAccountWithCleanup(...args),
}));

import { POST } from "./route";

const UNUSED = "11111111-1111-4111-8111-111111111111";
const IN_USE = "22222222-2222-4222-8222-222222222222";
const OWNER = { id: "owner", email: "owner@example.com" };

const call = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/gridmaster/users/delete", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

describe("POST /api/gridmaster/users/delete", () => {
  beforeEach(() => {
    holds.people = [];
    holds.organizations = [];
    vi.clearAllMocks();
    requirePlatformPermission.mockResolvedValue({ user: OWNER, access: ["owner"] });
    requireSensitiveActionAuth.mockResolvedValue({ user: OWNER });
    refuseActionBurst.mockResolvedValue(null);
    rpc.mockImplementation(async (_name: string, { p_user_id }: { p_user_id: string }) => ({
      data: p_user_id === UNUSED ? [{ user_id: UNUSED, kind: "left", due_on: null }] : [],
      error: null,
    }));
    deleteUserAccountWithCleanup.mockResolvedValue({ success: true });
  });

  it("deletes an unused account and leaves one that came into use", async () => {
    const response = await call({ userIds: [UNUSED, IN_USE], reason: "Left in March" });

    expect(await response.json()).toEqual({
      deleted: [UNUSED],
      inUse: [IN_USE],
      onHold: [],
      failed: [],
    });
    expect(deleteUserAccountWithCleanup).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        userId: UNUSED,
        actorId: OWNER.id,
        reason: "gridmaster_deleted",
        explanation: "Left in March",
      }),
    );
  });

  it("says which account it couldn't delete and carries on", async () => {
    deleteUserAccountWithCleanup.mockRejectedValueOnce(new Error("auth down"));
    expect(await (await call({ userIds: [UNUSED], reason: "Old" })).json()).toEqual({
      deleted: [],
      inUse: [],
      onHold: [],
      failed: [UNUSED],
    });
  });

  it("needs its own permission and fresh proof", async () => {
    const refusal = () => ({ response: NextResponse.json({}, { status: 403 }) });
    requirePlatformPermission.mockResolvedValueOnce(refusal());
    expect((await call({ userIds: [UNUSED], reason: "Old" })).status).toBe(403);
    expect(requirePlatformPermission).toHaveBeenCalledWith(expect.anything(), "people.delete");
    requireSensitiveActionAuth.mockResolvedValueOnce(refusal());
    expect((await call({ userIds: [UNUSED], reason: "Old" })).status).toBe(403);
    expect(deleteUserAccountWithCleanup).not.toHaveBeenCalled();
  });

  it.each([
    ["no reason", { userIds: [UNUSED], reason: " " }],
    ["no accounts", { userIds: [], reason: "Old" }],
    ["too many accounts", { userIds: Array.from({ length: 21 }, () => UNUSED), reason: "Old" }],
  ])("refuses %s", async (_case, body) => {
    expect((await call(body)).status).toBe(400);
    expect(deleteUserAccountWithCleanup).not.toHaveBeenCalled();
  });

  it("keeps an account on a legal hold and says so", async () => {
    holds.people = [UNUSED];
    const response = await call({ userIds: [UNUSED], reason: "Old" });
    expect(await response.json()).toMatchObject({ deleted: [], onHold: [UNUSED], failed: [] });
    expect(deleteUserAccountWithCleanup).not.toHaveBeenCalled();
  });
});
