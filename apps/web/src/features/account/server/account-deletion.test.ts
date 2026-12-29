import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const revokeAllUserSessions = vi.fn();
const captureException = vi.fn();

const holds = vi.hoisted(() => ({ people: [] as string[], organizations: [] as string[] }));
vi.mock("@/lib/db/legal-holds", () => ({
  ACCOUNT_KEPT_MESSAGE: "kept",
  isAccountHeld: async (_db: unknown, id: string) => holds.people.includes(id),
  readHeldAccounts: async () => new Set(holds.people),
  readHeldOrganizations: async () => holds.organizations,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/revocation", () => ({
  revokeAllUserSessions: (...args: unknown[]) => revokeAllUserSessions(...args),
}));
vi.mock("@/lib/sentry", () => ({
  captureException: (...args: unknown[]) => captureException(...args),
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn(), info: vi.fn() } }));
const scheduleAccountDeletedNotice = vi.fn();
vi.mock("./account-deleted-notice", () => ({
  scheduleAccountDeletedNotice: (...args: unknown[]) => scheduleAccountDeletedNotice(...args),
}));

const readAccountOrganizations = vi.fn();
vi.mock("@/features/employees/server/only-super-admin", () => ({
  readAccountOrganizations: (...args: unknown[]) => readAccountOrganizations(...args),
}));

import { deleteUserAccountWithCleanup, rejectDeletedAccountTokens } from "./account-deletion";

const USER_ID = "22222222-2222-4222-8222-222222222222";

// Every table read or write resolves empty, which is a member of no
// organization: nothing blocks the deletion.
function makeClient(deleteError: unknown = null, memberships: unknown[] = []) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "is", "delete", "update", "insert", "limit"]) {
    chain[method] = vi.fn(() => chain);
  }
  chain.maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
  chain.then = (resolve: (value: unknown) => unknown) =>
    resolve({ data: memberships, error: null });
  const deleteUser = vi.fn().mockResolvedValue({ error: deleteError });
  const rpc = vi.fn(async (_name: string, _args: object) => ({ error: null as unknown }));
  const client = {
    from: vi.fn(() => chain),
    rpc,
    auth: {
      admin: {
        getUserById: vi.fn().mockResolvedValue({ data: { user: { email: "u@test.com" } } }),
        deleteUser,
      },
    },
  } as unknown as SupabaseClient;
  return { client, deleteUser, rpc };
}

function run(
  client: SupabaseClient,
  reason: Parameters<typeof deleteUserAccountWithCleanup>[0]["reason"] = "admin_approved_request",
) {
  return deleteUserAccountWithCleanup({
    serviceClient: client,
    userId: USER_ID,
    actorId: "approver",
    actorEmail: "approver@test.com",
    reason,
  });
}

describe("rejectDeletedAccountTokens", () => {
  beforeEach(() => vi.clearAllMocks());

  // The watermark write swallows its own failures; the session-row delete is
  // what can reject.
  it("reports a failure instead of failing a deletion that already happened", async () => {
    revokeAllUserSessions.mockRejectedValueOnce(new Error("database unavailable"));

    await expect(rejectDeletedAccountTokens(USER_ID, "test")).resolves.toBeUndefined();
    expect(captureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { userId: USER_ID, context: "test" },
    });
  });
});

describe("deleteUserAccountWithCleanup", () => {
  beforeEach(() => {
    holds.people = [];
    holds.organizations = [];
    vi.clearAllMocks();
    revokeAllUserSessions.mockResolvedValue(undefined);
    readAccountOrganizations.mockResolvedValue({ orgIds: [], isOnlySuperAdmin: false });
  });

  it("deletes nothing for an only Super Admin, or when that can't be checked", async () => {
    const { client, deleteUser } = makeClient();

    readAccountOrganizations.mockResolvedValueOnce({ orgIds: ["o"], isOnlySuperAdmin: true });
    await expect(run(client)).rejects.toThrow("only Super Admin");
    readAccountOrganizations.mockRejectedValueOnce(new Error("read failed"));
    await expect(run(client)).rejects.toThrow("read failed");
    expect(deleteUser).not.toHaveBeenCalled();
  });

  // An administrator-approved deletion ends the sign-in; web would otherwise
  // accept its issued tokens for up to an hour (41b1).
  it("rejects the deleted account's tokens once the account is gone", async () => {
    const { client, deleteUser } = makeClient();

    await run(client);

    expect(revokeAllUserSessions).toHaveBeenCalledWith(USER_ID);
    expect(deleteUser.mock.invocationCallOrder[0]).toBeLessThan(
      revokeAllUserSessions.mock.invocationCallOrder[0],
    );
    expect(scheduleAccountDeletedNotice).toHaveBeenCalledExactlyOnceWith("u@test.com");
  });

  it("leaves the tokens alone when the account could not be deleted", async () => {
    const { client } = makeClient(new Error("auth down"));

    await expect(run(client)).rejects.toThrow("auth down");
    expect(revokeAllUserSessions).not.toHaveBeenCalled();
    expect(scheduleAccountDeletedNotice).not.toHaveBeenCalled();
  });

  it("saves who they were before deleting, and deletes nothing if that fails", async () => {
    const { client, deleteUser, rpc } = makeClient();
    await run(client, "super_admin_deleted");
    expect(rpc).toHaveBeenCalledExactlyOnceWith(
      "keep_deleted_account",
      expect.objectContaining({ p_user_id: USER_ID, p_actor_id: "approver" }),
    );
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(deleteUser.mock.invocationCallOrder[0]);

    const failing = makeClient();
    failing.rpc.mockResolvedValueOnce({ error: new Error("not saved") });
    await expect(run(failing.client, "super_admin_deleted")).rejects.toThrow("not saved");
    expect(failing.deleteUser).not.toHaveBeenCalled();
  });

  it("keeps the name of someone who asked to be deleted, for the history they are in", async () => {
    for (const reason of ["admin_approved_request", "self_service"] as const) {
      const { client, rpc } = makeClient();
      await run(client, reason);
      expect(rpc).toHaveBeenCalledExactlyOnceWith("keep_deleted_account", expect.anything());
    }
  });

  it("keeps someone from a deleted organization only when another one still has them", async () => {
    const nowhere = makeClient();
    await run(nowhere.client, "organization_purged");
    expect(nowhere.rpc).not.toHaveBeenCalled();

    const elsewhere = makeClient(null, [{ org_id: "org-2", org_role: "user" }]);
    await run(elsewhere.client, "organization_purged");
    expect(elsewhere.rpc).toHaveBeenCalledExactlyOnceWith(
      "keep_deleted_account",
      expect.anything(),
    );
  });

  it("deletes nothing while their records are on a legal hold", async () => {
    holds.people = [USER_ID];
    const { client, deleteUser, rpc } = makeClient();
    await expect(run(client, "unused")).rejects.toThrow("kept");
    holds.people = [];
    expect(rpc).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });
});
