import { beforeEach, describe, expect, it, vi } from "vitest";

const isPlatformTeamAccount = vi.fn();
const forgetEmail = vi.fn();
const notice = vi.fn();
const rejectTokens = vi.fn();
const holds = vi.hoisted(() => ({ people: [] as string[], organizations: [] as string[] }));
vi.mock("@/lib/db/legal-holds", () => ({
  ACCOUNT_KEPT_MESSAGE: "kept",
  isAccountHeld: async (_db: unknown, id: string) => holds.people.includes(id),
  readHeldAccounts: async () => new Set(holds.people),
  readHeldOrganizations: async () => holds.organizations,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/platform-team", () => ({
  isPlatformTeamAccount: (...args: unknown[]) => isPlatformTeamAccount(...args),
}));
vi.mock("@/features/account/server/forget-email", () => ({
  forgetEmail: (...args: unknown[]) => forgetEmail(...args),
}));
vi.mock("@/features/account/server/account-deleted-notice", () => ({
  scheduleAccountDeletedNotice: (...args: unknown[]) => notice(...args),
}));
vi.mock("@/features/account/server/account-deletion", () => ({
  rejectDeletedAccountTokens: (...args: unknown[]) => rejectTokens(...args),
}));

import type { DataRequest } from "../data-requests";
import { erasePerson, refuseErasure } from "./data-requests";

const request: DataRequest = {
  id: "request-1",
  kind: "erase",
  userId: "user-1",
  name: "Ash Asker",
  email: "ash@example.com",
  requestedOn: "2026-12-01",
  dueOn: "2026-12-31",
  openedBy: "gm-1",
  copiedAt: null,
  status: "open",
  closedAt: null,
  closedBy: null,
  note: null,
};

type Tables = Record<string, unknown>;

function fakeDb(tables: Tables, options: { account?: boolean; deleteError?: unknown } = {}) {
  const steps: string[] = [];
  const updates: unknown[] = [];
  const db = {
    from: (table: string) => {
      const answer = { data: tables[table] ?? [], error: null };
      const chain: Record<string, unknown> = {
        maybeSingle: async () => ({ data: tables[table] ?? null, error: null }),
        update: (values: unknown) => (updates.push(values), chain),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(answer).then(resolve),
      };
      for (const method of ["select", "eq", "is", "neq", "order", "range"]) {
        chain[method] = () => chain;
      }
      return chain;
    },
    rpc: async (name: string) => (steps.push(name), { data: null, error: null }),
    auth: {
      admin: {
        getUserById: async () =>
          options.account === false
            ? { data: { user: null }, error: { status: 404 } }
            : { data: { user: { id: "user-1", email: "ash@example.com" } }, error: null },
        deleteUser: async () => (
          steps.push("delete account"),
          { error: options.deleteError ?? null }
        ),
      },
    },
  };
  return { db: db as never, steps, updates };
}

describe("refusing an erasure", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isPlatformTeamAccount.mockResolvedValue(false);
  });

  it("allows someone in no organization", async () => {
    expect(await refuseErasure(fakeDb({}).db, request)).toBeNull();
  });

  it("leaves someone still at an organization to that organization, named once", async () => {
    const at = [{ organizations: { name: "Harbor House" } }];
    const { db } = fakeDb({ organization_memberships: at, employees: at });
    expect(await refuseErasure(db, request)).toBe(
      "They're still at Harbor House. It has to offboard them first.",
    );
  });

  it("never erases the DubGrid team", async () => {
    isPlatformTeamAccount.mockResolvedValue(true);
    expect(await refuseErasure(fakeDb({}).db, request)).toMatch(/DubGrid team/);
  });

  it("erases nothing on a legal hold", async () => {
    holds.people = [request.userId];
    const refusal = await refuseErasure(fakeDb({}).db, request);
    holds.people = [];
    expect(refusal).toBe("Their records are on a legal hold. End it first.");
  });

  it("waits for the copy they also asked for", async () => {
    const { db } = fakeDb({ data_requests: [{ id: "copy-1", kind: "copy", status: "open" }] });
    expect(await refuseErasure(db, request)).toMatch(/Send it and close that request first/);
  });
});

describe("erasing someone", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    forgetEmail.mockResolvedValue({ failed: false });
  });

  it("saves who they were, deletes the account, then closes the request with their name", async () => {
    const { db, steps, updates } = fakeDb({});
    expect(await erasePerson(db, request, "gm-1")).toEqual({ incomplete: false });
    expect(steps).toEqual([
      "keep_deleted_account",
      "gdpr_erase_user_data",
      "delete account",
      "erase_deleted_account",
    ]);
    expect(notice).toHaveBeenCalledWith("ash@example.com");
    expect(updates[0]).toEqual({ email: null });
    expect(updates[1]).toMatchObject({ status: "done", closed_by: "gm-1" });
  });

  it("finishes for an account that is already gone, with no second email", async () => {
    const { db, steps } = fakeDb({}, { account: false });
    expect(await erasePerson(db, request, "gm-1")).toEqual({ incomplete: false });
    expect(steps).toEqual(["erase_deleted_account"]);
    expect(notice).not.toHaveBeenCalled();
  });

  it("keeps the request open, with its email, when something is left behind", async () => {
    forgetEmail.mockResolvedValue({ failed: true });
    const { db, updates } = fakeDb({});
    expect(await erasePerson(db, request, "gm-1")).toEqual({ incomplete: true });
    expect(updates).toEqual([]);
  });

  it("stops when the account can't be deleted", async () => {
    const { db, updates } = fakeDb({}, { deleteError: new Error("down") });
    await expect(erasePerson(db, request, "gm-1")).rejects.toThrow("down");
    expect(updates).toEqual([]);
  });
});
