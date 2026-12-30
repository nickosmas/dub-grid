import { leadRow } from "@/__tests__/helpers/platform-lead-row";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const deleteUserAccountWithCleanup = vi.fn();
const isFeatureEnabled = vi.fn(async (_key: string) => true);
const dueQuery = vi.fn();
let dueOrganizations: { data: unknown; error: unknown };
let subscriptions: { data: unknown; error: unknown };
let waitingAccounts: string[];
let membershipCounts: Record<string, number>;
let teamRoles: Record<string, string[]>;
let profiles: Record<string, { platform_role: string; is_internal: boolean }>;

function chain(result: () => unknown) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "not", "lte", "order"]) {
    query[method] = (...args: unknown[]) => {
      dueQuery(method, ...args);
      return query;
    };
  }
  query.limit = () => Promise.resolve(result());
  return query;
}

const holds = vi.hoisted(() => ({ people: [] as string[], organizations: [] as string[] }));
vi.mock("@/lib/db/legal-holds", () => ({
  ACCOUNT_KEPT_MESSAGE: "kept",
  isAccountHeld: async (_db: unknown, id: string) => holds.people.includes(id),
  readHeldAccounts: async () => new Set(holds.people),
  readHeldOrganizations: async () => holds.organizations,
}));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    rpc: (...args: unknown[]) => rpc(...args),
    from: (table: string) => {
      if (table === "organizations") return chain(() => dueOrganizations);
      if (table === "accounts_of_purged_organizations") {
        return {
          select: () => ({
            order: () => ({
              limit: async () => ({
                data: waitingAccounts.map((user_id) => ({ user_id })),
                error: null,
              }),
            }),
          }),
          delete: () => ({
            eq: async (_column: string, userId: string) => {
              waitingAccounts = waitingAccounts.filter((id) => id !== userId);
              return { error: null };
            },
          }),
        };
      }
      if (table === "subscriptions") {
        return { select: () => ({ not: () => ({ lte: async () => subscriptions }) }) };
      }
      if (table === "organization_memberships") {
        return {
          select: () => ({
            eq: (_column: string, userId: string) =>
              Promise.resolve({ count: membershipCounts[userId] ?? 0, error: null }),
          }),
        };
      }
      if (table === "platform_leads") {
        return {
          select: () => ({
            eq: (_column: string, userId: string) => ({
              maybeSingle: async () => ({ data: leadRow(profiles[userId]), error: null }),
            }),
          }),
        };
      }
      if (table === "platform_role_assignments") {
        return {
          select: () => ({
            eq: (_column: string, userId: string) => ({
              is: async () => ({
                data: (teamRoles[userId] ?? []).map((role) => ({ role })),
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "profiles") {
        return {
          select: () => ({
            eq: (_column: string, userId: string) => ({
              maybeSingle: () => Promise.resolve({ data: profiles[userId] ?? null, error: null }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/feature-flags", () => ({
  isFeatureEnabled: (key: string) => isFeatureEnabled(key),
}));
vi.mock("@/features/account/server/account-deletion", () => ({
  deleteUserAccountWithCleanup: (...args: unknown[]) => deleteUserAccountWithCleanup(...args),
}));

import { GET } from "./route";

const SECRET = "test-cron-secret";

function request(authorization = `Bearer ${SECRET}`) {
  return new NextRequest("http://localhost/api/cron/purge-archived-organizations", {
    headers: { authorization },
  });
}

describe("GET /api/cron/purge-archived-organizations", () => {
  beforeEach(() => {
    holds.people = [];
    holds.organizations = [];
    vi.clearAllMocks();
    process.env.CRON_SECRET = SECRET;
    isFeatureEnabled.mockResolvedValue(true);
    dueOrganizations = { data: [{ id: "org-old" }], error: null };
    subscriptions = { data: [], error: null };
    membershipCounts = {};
    teamRoles = {};
    profiles = {
      "only-here": { platform_role: "none", is_internal: false },
      "elsewhere-too": { platform_role: "none", is_internal: false },
      support: { platform_role: "gridmaster", is_internal: true },
    };
    waitingAccounts = ["only-here", "elsewhere-too", "support"];
    rpc.mockResolvedValue({ data: [], error: null });
    deleteUserAccountWithCleanup.mockResolvedValue({ success: true });
  });

  it("refuses a request without the cron secret", async () => {
    const response = await GET(request("Bearer wrong"));

    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("settles a DubGrid team account without deleting it", async () => {
    profiles.teammate = { platform_role: "none", is_internal: false };
    teamRoles.teammate = ["support"];
    waitingAccounts = ["teammate"];

    await GET(request());

    expect(deleteUserAccountWithCleanup).not.toHaveBeenCalled();
    expect(waitingAccounts).toEqual([]);
  });

  it("does nothing while its switch is off", async () => {
    isFeatureEnabled.mockResolvedValue(false);

    const response = await GET(request());

    expect(await response.json()).toEqual({ ok: true, skipped: true, reason: "disabled" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("asks only for real organizations deleted at least 90 days ago", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-13T09:00:00Z") });
    await GET(request());
    vi.useRealTimers();

    expect(dueQuery).toHaveBeenCalledWith("eq", "workspace_kind", "real");
    expect(dueQuery).toHaveBeenCalledWith("not", "archived_at", "is", null);
    expect(dueQuery).toHaveBeenCalledWith("lte", "archived_at", "2026-08-15T09:00:00.000Z");
  });

  it("purges each due organization and deletes only accounts it leaves with nothing", async () => {
    membershipCounts["elsewhere-too"] = 1;

    const response = await GET(request());

    expect(rpc).toHaveBeenCalledWith("purge_archived_organization", { p_org_id: "org-old" });
    expect(deleteUserAccountWithCleanup).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        userId: "only-here",
        actorId: null,
        reason: "organization_purged",
      }),
    );
    expect(await response.json()).toEqual({ ok: true, purged: 1, accountsDeleted: 1, failed: 0 });
    expect(waitingAccounts).toEqual([]);
  });

  it("settles accounts an earlier run left behind, with no organization due", async () => {
    dueOrganizations = { data: [], error: null };
    waitingAccounts = ["only-here"];

    await GET(request());

    expect(rpc).not.toHaveBeenCalled();
    expect(deleteUserAccountWithCleanup).toHaveBeenCalledTimes(1);
    expect(waitingAccounts).toEqual([]);
  });

  it("leaves an account on a legal hold waiting", async () => {
    holds.people = ["only-here"];
    waitingAccounts = ["only-here"];

    await GET(request());

    expect(deleteUserAccountWithCleanup).not.toHaveBeenCalled();
    expect(waitingAccounts).toEqual(["only-here"]);
  });

  it("reports an organization it couldn't purge and carries on", async () => {
    dueOrganizations = { data: [{ id: "org-a" }, { id: "org-b" }], error: null };
    waitingAccounts = [];
    rpc
      .mockResolvedValueOnce({ data: null, error: { message: "boom" } })
      .mockResolvedValueOnce({ data: [], error: null });

    const response = await GET(request());

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, purged: 1, accountsDeleted: 0, failed: 1 });
  });

  it("keeps going when one account can't be deleted, and tries it again next time", async () => {
    waitingAccounts = ["only-here", "also-only-here"];
    profiles["also-only-here"] = { platform_role: "none", is_internal: false };
    deleteUserAccountWithCleanup
      .mockRejectedValueOnce(new Error("auth down"))
      .mockResolvedValueOnce({ success: true });

    const response = await GET(request());

    expect(deleteUserAccountWithCleanup).toHaveBeenCalledTimes(2);
    expect(await response.json()).toMatchObject({ purged: 1, accountsDeleted: 1 });
    expect(waitingAccounts).toEqual(["only-here"]);
  });

  it("keeps an organization Stripe still bills, and one it can't tell about", async () => {
    subscriptions.data = [
      { org_id: "org-billed", status: "active" },
      { org_id: "org-ended", status: "canceled" },
    ];
    await GET(request());
    expect(dueQuery).toHaveBeenCalledWith("not", "id", "in", "(org-billed)");

    rpc.mockClear();
    subscriptions = { data: null, error: { message: "timeout" } };
    expect((await GET(request())).status).toBe(500);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("leaves out organizations on a legal hold", async () => {
    holds.organizations = ["org-held", "org-too"];
    await GET(request());
    expect(dueQuery).toHaveBeenCalledWith("not", "id", "in", "(org-held,org-too)");
  });
});
