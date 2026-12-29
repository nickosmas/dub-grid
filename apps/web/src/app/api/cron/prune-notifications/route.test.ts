import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const isFeatureEnabled = vi.fn(async (_key: string) => true);
const calls: Array<{ channel?: string; filters: unknown[][] }> = [];
const deleted: string[][] = [];
const deliveriesBefore = vi.fn(async (_column: string, _cutoff: string) => ({
  count: 4,
  error: null,
}));
let batches: Record<string, Array<{ data: unknown; error: unknown }>>;

function selectQuery() {
  const entry: { channel?: string; filters: unknown[][] } = { filters: [] };
  calls.push(entry);
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "lt", "not", "or", "order"]) {
    query[method] = (...args: unknown[]) => {
      if (method === "eq" && args[0] === "channel") entry.channel = args[1] as string;
      entry.filters.push([method, ...args]);
      return query;
    };
  }
  query.limit = () =>
    Promise.resolve(batches[entry.channel ?? ""]?.shift() ?? { data: [], error: null });
  return query;
}

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      if (table === "email_deliveries") return { delete: () => ({ lt: deliveriesBefore }) };
      if (table !== "notifications") throw new Error(`Unexpected table: ${table}`);
      return {
        select: (...args: unknown[]) =>
          (selectQuery().select as (...a: unknown[]) => unknown)(...args),
        delete: () => ({
          in: (_column: string, ids: string[]) => {
            deleted.push(ids);
            return Promise.resolve({ error: null });
          },
        }),
      };
    },
  }),
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/env.server", () => ({ serverEnv: { CRON_SECRET: "secret" } }));
vi.mock("@/lib/feature-flags", () => ({
  isFeatureEnabled: (key: string) => isFeatureEnabled(key),
}));
vi.mock("@/features/notifications/server/events", () => ({
  REPEAT_GUARD_NOTIFICATION_TYPES: ["billing_trial_expired", "invitation_expired"],
}));

const runOwnerDigest = vi.hoisted(() => vi.fn());
vi.mock("@/features/gridmaster/server/owner-digest", () => ({ runOwnerDigest }));

import { GET } from "./route";

const NOW = new Date("2026-12-01T10:00:00.000Z");
const ids = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}` }));

function request(auth = "Bearer secret") {
  return new NextRequest("http://localhost/api/cron/prune-notifications", {
    headers: { authorization: auth },
  });
}

describe("GET /api/cron/prune-notifications", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    calls.length = 0;
    deleted.length = 0;
    batches = { in_app: [], email: [] };
    isFeatureEnabled.mockResolvedValue(true);
    runOwnerDigest.mockReset().mockResolvedValue({ reminded: false, summary: false });
  });

  it("refuses a request without the cron secret", async () => {
    const response = await GET(request("Bearer wrong"));
    expect(response.status).toBe(401);
    expect(calls).toHaveLength(0);
    expect(runOwnerDigest).not.toHaveBeenCalled();
  });

  it("still reminds the Owners with the switch off, and prunes when that fails", async () => {
    isFeatureEnabled.mockResolvedValue(false);
    await GET(request());
    expect(runOwnerDigest).toHaveBeenCalledOnce();
    isFeatureEnabled.mockResolvedValue(true);
    runOwnerDigest.mockRejectedValue(new Error("down"));
    expect((await GET(request())).status).toBe(200);
    expect(calls).not.toHaveLength(0);
  });

  it("does nothing while the kill switch is off", async () => {
    isFeatureEnabled.mockResolvedValue(false);
    const response = await GET(request());
    expect(await response.json()).toMatchObject({ skipped: true });
    expect(isFeatureEnabled).toHaveBeenCalledWith("cron_prune_notifications");
    expect(calls).toHaveLength(0);
  });

  it("deletes only read or archived alerts past 180 days, never a repeat guard", async () => {
    batches.in_app = [{ data: ids(2, "alert"), error: null }];
    const response = await GET(request());

    expect(await response.json()).toEqual({ ok: true, alerts: 2, emails: 0, deliveries: 4 });
    const alerts = calls.find((call) => call.channel === "in_app")!;
    expect(alerts.filters).toContainEqual(["lt", "created_at", "2026-06-04T10:00:00.000Z"]);
    expect(alerts.filters).toContainEqual([
      "not",
      "type",
      "in",
      "(billing_trial_expired,invitation_expired)",
    ]);
    expect(alerts.filters).toContainEqual(["or", "read_at.not.is.null,archived_at.not.is.null"]);
    expect(deleted).toEqual([["alert-0", "alert-1"]]);
  });

  it("deletes email records past 90 days whether or not they were read", async () => {
    batches.email = [{ data: ids(1, "email"), error: null }];
    const response = await GET(request());

    expect(await response.json()).toEqual({ ok: true, alerts: 0, emails: 1, deliveries: 4 });
    const emails = calls.find((call) => call.channel === "email")!;
    expect(emails.filters).toContainEqual(["lt", "created_at", "2026-09-02T10:00:00.000Z"]);
    expect(deliveriesBefore).toHaveBeenLastCalledWith("sent_at", "2026-09-02T10:00:00.000Z");
    expect(emails.filters.some(([method]) => method === "or")).toBe(false);
  });

  it("keeps deleting full batches until one comes back short", async () => {
    batches.in_app = [
      { data: ids(500, "a"), error: null },
      { data: ids(3, "b"), error: null },
    ];
    const response = await GET(request());

    expect(await response.json()).toMatchObject({ alerts: 503 });
    // Each batch in short lists: a longer one is refused as too long a URL (F-329).
    expect(deleted.map((batch) => batch.length)).toEqual([150, 150, 150, 50, 3]);
  });

  it("answers 500 when a lookup fails", async () => {
    batches.in_app = [{ data: null, error: { message: "boom" } }];
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(deleted).toHaveLength(0);
  });
});
