import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const isSwitchedOn = vi.fn();
const deleteUserAccountWithCleanup = vi.fn();
const noteJobProblem = vi.fn();
const NOW = new Date("2027-01-15T09:30:00Z");

type Unused = { user_id: string; kind: string; due_on: string | null };
let unused: Unused[] = [];
let openRequests: { data: { user_id: string }[] | null; error: unknown } = {
  data: [],
  error: null,
};
const rpc = vi.fn(async (_name: string, { p_user_id }: { p_user_id: string | null }) => ({
  data: unused.filter((row) => !p_user_id || row.user_id === p_user_id),
  error: null,
}));

const holds = vi.hoisted(() => ({ people: [] as string[], organizations: [] as string[] }));
vi.mock("@/lib/db/legal-holds", () => ({
  ACCOUNT_KEPT_MESSAGE: "kept",
  isAccountHeld: async (_db: unknown, id: string) => holds.people.includes(id),
  readHeldAccounts: async () => new Set(holds.people),
  readHeldOrganizations: async () => holds.organizations,
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    rpc: (name: string, args: { p_user_id: string | null }) => rpc(name, args),
    from: () => ({ select: () => ({ eq: async () => openRequests }) }),
  }),
}));
vi.mock("@/lib/feature-flags", () => ({ isSwitchedOn: (key: string) => isSwitchedOn(key) }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));
vi.mock("@/features/gridmaster/server/job-runs", () => ({
  recordedJob: (_key: string, handler: unknown) => handler,
  noteJobProblem: (problem: string) => noteJobProblem(problem),
}));
vi.mock("@/features/account/server/account-deletion", () => ({
  deleteUserAccountWithCleanup: (input: { userId: string }) => deleteUserAccountWithCleanup(input),
}));

import { GET } from "./route";

const call = (secret = "test-cron-secret") =>
  GET(
    new NextRequest("http://localhost/api/cron/delete-unused-accounts", {
      headers: { authorization: `Bearer ${secret}` },
    }),
  );
const account = (user_id: string, due_on: string | null, kind = "left") => ({
  user_id,
  kind,
  due_on,
});
const YESTERDAY = "2027-01-14T00:00:00Z";
const deleted = () => deleteUserAccountWithCleanup.mock.calls.map(([input]) => input.userId);

describe("GET /api/cron/delete-unused-accounts", () => {
  beforeEach(() => {
    holds.people = [];
    holds.organizations = [];
    vi.clearAllMocks();
    vi.useFakeTimers({ now: NOW });
    process.env.CRON_SECRET = "test-cron-secret";
    isSwitchedOn.mockResolvedValue(true);
    deleteUserAccountWithCleanup.mockReset().mockResolvedValue({ success: true });
    unused = [];
    openRequests = { data: [], error: null };
  });
  afterEach(() => void vi.useRealTimers());

  it("refuses a request without the cron secret", async () => {
    expect((await call("wrong")).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does nothing until someone turns it on", async () => {
    isSwitchedOn.mockResolvedValue(false);
    unused = [account("a", YESTERDAY)];
    expect(await (await call()).json()).toEqual({ ok: true, skipped: true, reason: "disabled" });
    expect(isSwitchedOn).toHaveBeenCalledWith("cron_unused_accounts");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("deletes only accounts that are due, and never a terminated one", async () => {
    unused = [
      account("due", YESTERDAY),
      account("due-now", NOW.toISOString()),
      account("later", "2027-01-16T00:00:00Z"),
      account("terminated", null, "terminated"),
      account("terminated-with-date", YESTERDAY, "terminated"),
    ];
    expect(await (await call()).json()).toMatchObject({ ok: true, accountsDeleted: 2 });
    expect(deleted()).toEqual(["due", "due-now"]);
    expect(deleteUserAccountWithCleanup).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: null, reason: "unused" }),
    );
  });

  it("keeps an account whose person has an open data request", async () => {
    unused = [account("asked", YESTERDAY), account("due", YESTERDAY)];
    openRequests = { data: [{ user_id: "asked" }], error: null };
    expect(await (await call()).json()).toMatchObject({
      accountsDeleted: 1,
      waitingOnDataRequests: 1,
    });
    expect(deleted()).toEqual(["due"]);
  });

  it("deletes nothing when it can't read the data requests", async () => {
    unused = [account("due", YESTERDAY)];
    openRequests = { data: null, error: { message: "down" } };
    expect((await call()).status).toBe(500);
    expect(deleted()).toEqual([]);
  });

  it("leaves an account that came into use after the list was read", async () => {
    unused = [account("first", YESTERDAY), account("invited", YESTERDAY)];
    deleteUserAccountWithCleanup.mockImplementationOnce(async () => {
      unused = unused.filter(({ user_id }) => user_id !== "invited");
    });
    expect(await (await call()).json()).toMatchObject({ accountsDeleted: 1 });
    expect(deleted()).toEqual(["first"]);
  });

  it("stops at 20 a day", async () => {
    unused = Array.from({ length: 25 }, (_, index) => account(`a${index}`, YESTERDAY));
    expect(await (await call()).json()).toMatchObject({ accountsDeleted: 20 });
    expect(deleted()).toHaveLength(20);
  });

  it("starts no more deletions once its time is nearly up", async () => {
    unused = [account("slow", YESTERDAY), account("next", YESTERDAY)];
    deleteUserAccountWithCleanup.mockImplementationOnce(async () => {
      vi.advanceTimersByTime(41_000);
    });
    await call();
    expect(deleted()).toEqual(["slow"]);
  });

  it("carries on past one it can't delete, and says so", async () => {
    unused = [account("stuck", YESTERDAY), account("due", YESTERDAY)];
    deleteUserAccountWithCleanup.mockRejectedValueOnce(new Error("auth down"));
    expect(await (await call()).json()).toMatchObject({ ok: false, accountsDeleted: 1 });
    expect(noteJobProblem).toHaveBeenCalledWith("Couldn't delete 1 account.");
  });

  it("keeps an account on a legal hold", async () => {
    holds.people = ["held"];
    unused = [account("held", YESTERDAY), account("due", YESTERDAY)];
    expect(await (await call()).json()).toMatchObject({ ok: true, accountsDeleted: 1 });
    expect(deleted()).toEqual(["due"]);
  });
});
