import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { platformRoleCan, type PlatformAccess, type PlatformPermission } from "@dubgrid/authz";

const requirePlatformPermission = vi.fn();
const calls: { table: string; steps: unknown[][] }[] = [];

/** A query that remembers each step, and counts 3 rows for o-1, 0 for o-2 and 5 in all. */
function query(table: string) {
  const call = { table, steps: [] as unknown[][] };
  calls.push(call);
  const answer = () => {
    if (table === "organizations") return { data: [{ id: "o-1" }, { id: "o-2" }], error: null };
    if (table === "platform_role_assignments") return { data: [{ user_id: "t-2" }], error: null };
    const org = call.steps.find(([, column]) => String(column).endsWith("org_id"))?.[2];
    return { count: org === "o-1" ? 3 : org === "o-2" ? 0 : 5, error: null };
  };
  const builder: unknown = new Proxy(
    {},
    {
      get: (_target, name) =>
        name === "then"
          ? (resolve: (value: unknown) => void) => resolve(answer())
          : (...args: unknown[]) => {
              call.steps.push([name, ...args]);
              return builder;
            },
    },
  );
  return builder;
}

vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: (...args: unknown[]) => requirePlatformPermission(...args),
  refusePlatformAction: (auth: { access: PlatformAccess }, permission: PlatformPermission) =>
    platformRoleCan(auth.access, permission)
      ? null
      : NextResponse.json({ error: "Forbidden" }, { status: 403 }),
  platformRpcClient: () => ({ rpc: async () => ({ data: [{ id: "t-1" }], error: null }) }),
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({ from: query }) }));

import { GET } from "./route";

const call = (search: string) =>
  GET(new NextRequest(`http://localhost/api/gridmaster/organizations/counts?${search}`));
const stepsOn = (table: string) =>
  calls.filter((entry) => entry.table === table).map((entry) => entry.steps);

describe("GET /api/gridmaster/organizations/counts", () => {
  beforeEach(() => {
    calls.length = 0;
    requirePlatformPermission.mockReset().mockResolvedValue({ access: ["security"] });
  });

  it("refuses a role without the list being counted", async () => {
    requirePlatformPermission.mockResolvedValue({ access: ["support"] });
    expect((await call("of=sessions")).status).toBe(403);
    expect(calls).toEqual([]);
  });

  it("refuses a list it doesn't know, and activity without a period", async () => {
    expect((await call("of=people")).status).toBe(400);
    expect((await call("of=activity")).status).toBe(400);
  });

  it("counts every organization, one with nothing included", async () => {
    expect(await (await call("of=impersonation")).json()).toEqual({
      total: 5,
      byOrganization: { "o-1": 3, "o-2": 0 },
    });
  });

  it("counts activity under the log's own period and filters", async () => {
    const period = "startDate=2026-12-20T00:00:00.000Z&endDate=2026-12-26T23:59:59.999Z";
    await call(`of=activity&${period}&actionPrefixes=billing.,gdpr.&resourceType=billing`);
    for (const steps of stepsOn("audit_log")) {
      expect(steps).toEqual(
        expect.arrayContaining([
          ["gte", "created_at", "2026-12-20T00:00:00.000Z"],
          ["lte", "created_at", "2026-12-26T23:59:59.999Z"],
          ["eq", "resource_type", "billing"],
          ["or", "action.like.billing.%,action.like.gdpr.%"],
        ]),
      );
    }
    expect(stepsOn("audit_log")).toHaveLength(3);
  });

  it("leaves the DubGrid team out of the sessions, as their list does", async () => {
    await call("of=sessions&platform=unknown");
    for (const steps of stepsOn("user_sessions")) {
      expect(steps).toEqual(
        expect.arrayContaining([
          ["not", "refresh_token_hash", "is", null],
          ["filter", "user_id", "not.in", "(t-1,t-2)"],
          ["is", "platform", null],
        ]),
      );
    }
  });
});
