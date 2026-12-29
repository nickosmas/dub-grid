import type { PlatformAccess } from "@dubgrid/authz";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const readTeamAccess = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/platform-team", () => ({
  readTeamAccess: (_db: unknown, userId: string) => readTeamAccess(userId),
}));
vi.mock("@/lib/db/deleted-accounts", () => ({
  fetchAccountNames: async () => [{ id: "owner-1", first_name: "Olive", last_name: "Owner" }],
}));

import { listLegalHolds, mayHandleHold } from "./legal-holds";

const caller = (id: string, ...access: PlatformAccess) => ({ id, access });
const OWNER = caller("owner-1", "owner");
const ADMINISTRATOR = caller("admin-1", "administrator");
const db = {} as SupabaseClient;

describe("who may handle a legal hold", () => {
  beforeEach(() => {
    readTeamAccess.mockImplementation(
      async (id: string) =>
        ({
          "owner-1": ["owner"],
          "admin-1": ["administrator"],
          "admin-2": ["administrator"],
          "support-1": ["support"],
        })[id] ?? [],
    );
  });

  it.each([
    ["an Administrator, on a customer", ADMINISTRATOR, "customer-1", true],
    ["an Administrator, on Support", ADMINISTRATOR, "support-1", true],
    ["an Administrator, on another Administrator", ADMINISTRATOR, "admin-2", false],
    ["an Administrator, on an Owner", ADMINISTRATOR, "owner-1", false],
    ["an Administrator, on themself", ADMINISTRATOR, "admin-1", false],
    ["an Owner, on an Administrator", OWNER, "admin-2", true],
    ["an Owner, on themself", OWNER, "owner-1", false],
  ] as const)("%s", async (_case, who, userId, allowed) => {
    expect(await mayHandleHold(db, { ...who }, { userId })).toBe(allowed);
  });

  it("allows an organization's", async () => {
    expect(await mayHandleHold(db, ADMINISTRATOR, { orgId: "org-1" })).toBe(true);
  });

  it("never lists one to the person it is about, or their equals", async () => {
    const row = (id: string, user_id: string) => ({
      id,
      user_id,
      org_id: null,
      reason: "Case 12",
      started_at: "2026-12-29T00:00:00Z",
      started_by: "owner-1",
      ended_at: null,
      ended_by: null,
    });
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "is", "eq", "order"]) chain[method] = () => chain;
    chain.range = async () => ({
      data: [row("h1", "admin-1"), row("h2", "admin-2"), row("h3", "customer-1")],
      error: null,
    });
    const holds = await listLegalHolds(
      { from: () => chain } as unknown as SupabaseClient,
      ADMINISTRATOR,
    );
    expect(holds).toMatchObject([{ id: "h3", startedBy: "Olive Owner" }]);
  });
});
