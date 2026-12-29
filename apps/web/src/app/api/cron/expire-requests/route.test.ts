import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dispatchNotificationEvent = vi.fn();
const shiftRequestsSelect = vi.fn();
const shiftRequestsUpdate = vi.fn();
const invitationsSelect = vi.fn();
const recentlyExpiredSelect = vi.fn();
const noteJobProblem = vi.hoisted(() => vi.fn());
const invitationCalls: Array<[string, unknown[]]> = [];
let archivedOrgRows: Array<{ id: string }> = [];
const selectedById = new Map<string, unknown>();

vi.mock("@/features/notifications/server/events", () => ({
  dispatchNotificationEvent: (...args: unknown[]) => dispatchNotificationEvent(...args),
}));

let fromCallIndex = 0;
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      // Two terminal patterns:
      //   - SELECT chain: .select().lt().in()/.is().is().limit()
      //   - UPDATE chain: .update().eq("org_id").in("id").in("status").select() → the rows it changed
      if (table === "shift_requests") {
        const myIndex = fromCallIndex++;
        const builder: Record<string, unknown> = {};
        let readsExpired = false;
        builder.eq = vi.fn(() => {
          readsExpired = true;
          return builder;
        });
        builder.gt = vi.fn(() => builder);
        builder.order = vi.fn(() => builder);
        builder.select = vi.fn(() => builder);
        builder.update = vi.fn(() => ({
          eq: (_orgColumn: string, orgId: string) => ({
            in: (_column: string, ids: string[]) => ({
              in: () => ({ select: () => shiftRequestsUpdate(ids, orgId) }),
            }),
          }),
        }));
        builder.lt = vi.fn(() => builder);
        builder.in = vi.fn(() => builder);
        builder.limit = vi.fn(async () => {
          if (readsExpired) return recentlyExpiredSelect();
          const result = myIndex === 0 ? await shiftRequestsSelect() : { data: [] };
          for (const row of (result.data ?? []) as Array<{ id: string }>) {
            selectedById.set(row.id, row);
          }
          return result;
        });
        return builder;
      }
      if (table === "invitations") {
        const builder: Record<string, unknown> = {};
        for (const method of ["select", "lt", "gt", "is", "order"]) {
          builder[method] = vi.fn((...args: unknown[]) => {
            invitationCalls.push([method, args]);
            return builder;
          });
        }
        builder.limit = vi.fn(() => invitationsSelect());
        return builder;
      }
      if (table === "organizations") {
        const builder: Record<string, unknown> = {};
        builder.select = vi.fn(() => builder);
        builder.in = vi.fn(() => builder);
        builder.not = vi.fn(async () => ({ data: archivedOrgRows, error: null }));
        return builder;
      }
      return { select: vi.fn(), update: vi.fn() };
    },
  }),
}));

vi.mock("@/features/gridmaster/server/job-runs", () => ({
  noteJobProblem,
  recordedJob: (_key: string, handler: unknown) => handler,
}));

vi.mock("@/lib/logger", () => ({
  default: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

const isFeatureEnabled = vi.fn(async (_key: string) => true);
vi.mock("@/lib/feature-flags", () => ({
  isFeatureEnabled: (key: string) => isFeatureEnabled(key),
}));

import { GET } from "./route";

const SECRET = "test-cron-secret";

function makeReq(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost/api/cron/expire-requests", {
    headers,
  });
}

describe("GET /api/cron/expire-requests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fromCallIndex = 0;
    archivedOrgRows = [];
    invitationCalls.length = 0;
    process.env.CRON_SECRET = SECRET;
    isFeatureEnabled.mockResolvedValue(true);
    dispatchNotificationEvent.mockResolvedValue({ success: true });
    shiftRequestsSelect.mockResolvedValue({ data: [], error: null });
    selectedById.clear();
    shiftRequestsUpdate.mockImplementation(async (ids: string[]) => ({
      data: ids.map((id) => selectedById.get(id)),
      error: null,
    }));
    invitationsSelect.mockResolvedValue({ data: [], error: null });
    recentlyExpiredSelect.mockResolvedValue({ data: [], error: null });
  });

  it("rejects requests without the bearer token", async () => {
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
  });

  it("returns 503 when CRON_SECRET is missing", async () => {
    delete process.env.CRON_SECRET;
    const res = await GET(makeReq({ authorization: `Bearer ${SECRET}` }));
    expect(res.status).toBe(503);
  });

  it("returns 200 skipped (not 503) when intentionally disabled via kill switch", async () => {
    isFeatureEnabled.mockResolvedValue(false);
    const res = await GET(makeReq({ authorization: `Bearer ${SECRET}` }));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, skipped: true, reason: "disabled" });
  });

  it("marks stale shift_requests expired and dispatches per row", async () => {
    shiftRequestsSelect.mockResolvedValueOnce({
      data: [
        { id: "req-a", org_id: "org-1", type: "pickup" },
        { id: "req-b", org_id: "org-1", type: "swap" },
      ],
      error: null,
    });

    const res = await GET(makeReq({ authorization: `Bearer ${SECRET}` }));
    expect(res.status).toBe(200);
    expect(shiftRequestsUpdate).toHaveBeenCalledTimes(1);
    expect(shiftRequestsUpdate).toHaveBeenCalledWith(["req-a", "req-b"], "org-1");
    expect(dispatchNotificationEvent).toHaveBeenCalledWith(
      "expire-requests-cron",
      expect.objectContaining({
        action: "shift_request_expired",
        orgId: "org-1",
        requestId: "req-a",
        requestType: "pickup",
      }),
    );
    expect(dispatchNotificationEvent).toHaveBeenCalledWith(
      "expire-requests-cron",
      expect.objectContaining({
        action: "shift_request_expired",
        requestId: "req-b",
        requestType: "swap",
      }),
    );
  });

  it("expires an archived organization's requests and invitations without alerting anyone (F-209)", async () => {
    archivedOrgRows = [{ id: "org-closed" }];
    shiftRequestsSelect.mockResolvedValueOnce({
      data: [
        { id: "req-open", org_id: "org-1", type: "pickup" },
        { id: "req-closed", org_id: "org-closed", type: "pickup" },
      ],
      error: null,
    });
    invitationsSelect.mockResolvedValueOnce({
      data: [{ id: "inv-closed", org_id: "org-closed", email: "alex@example.com" }],
      error: null,
    });

    const res = await GET(makeReq({ authorization: `Bearer ${SECRET}` }));

    expect(res.status).toBe(200);
    // One statement per organization, each scoped to it.
    expect(shiftRequestsUpdate).toHaveBeenCalledTimes(2);
    expect(shiftRequestsUpdate).toHaveBeenCalledWith(["req-open"], "org-1");
    expect(shiftRequestsUpdate).toHaveBeenCalledWith(["req-closed"], "org-closed");
    expect(dispatchNotificationEvent).toHaveBeenCalledTimes(1);
    expect(dispatchNotificationEvent).toHaveBeenCalledWith(
      "expire-requests-cron",
      expect.objectContaining({ requestId: "req-open" }),
    );
  });

  it("marks a long list in chunks, so the id filter stays inside a URL", async () => {
    shiftRequestsSelect.mockResolvedValueOnce({
      data: Array.from({ length: 400 }, (_, i) => ({
        id: `req-${i}`,
        org_id: "org-1",
        type: "pickup",
      })),
      error: null,
    });

    const res = await GET(makeReq({ authorization: `Bearer ${SECRET}` }));

    await expect(res.json()).resolves.toMatchObject({ shiftRequestsExpired: 400 });
    expect(shiftRequestsUpdate.mock.calls.map(([ids]) => ids.length)).toEqual([150, 150, 100]);
  });

  it("dispatches invitation_expired for stale invitations", async () => {
    invitationsSelect.mockResolvedValueOnce({
      data: [{ id: "inv-x", org_id: "org-1", email: "alex@example.com" }],
      error: null,
    });

    const res = await GET(makeReq({ authorization: `Bearer ${SECRET}` }));
    expect(res.status).toBe(200);
    expect(dispatchNotificationEvent).toHaveBeenCalledWith(
      "expire-requests-cron",
      expect.objectContaining({
        action: "invitation_expired",
        orgId: "org-1",
        invitationId: "inv-x",
        inviteeEmail: "alex@example.com",
      }),
    );
  });

  it("reads only invitations that lapsed in the last six hours, oldest first", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-13T12:00:00.000Z"));
    try {
      const res = await GET(makeReq({ authorization: `Bearer ${SECRET}` }));
      expect(res.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    expect(invitationCalls).toContainEqual(["lt", ["expires_at", "2026-11-13T12:00:00.000Z"]]);
    expect(invitationCalls).toContainEqual(["gt", ["expires_at", "2026-11-13T06:00:00.000Z"]]);
    expect(invitationCalls).toContainEqual(["order", ["expires_at", { ascending: true }]]);
  });

  it("tells nobody about a request answered between the read and the update", async () => {
    shiftRequestsSelect.mockResolvedValueOnce({
      data: [
        { id: "req-a", org_id: "org-1", type: "pickup" },
        { id: "req-answered", org_id: "org-1", type: "swap" },
      ],
      error: null,
    });
    shiftRequestsUpdate.mockImplementationOnce(async () => ({
      data: [{ id: "req-a", org_id: "org-1", type: "pickup" }],
      error: null,
    }));

    const res = await GET(makeReq({ authorization: `Bearer ${SECRET}` }));

    await expect(res.json()).resolves.toMatchObject({ shiftRequestsExpired: 1 });
    expect(dispatchNotificationEvent).toHaveBeenCalledTimes(1);
    expect(dispatchNotificationEvent).toHaveBeenCalledWith(
      "expire-requests-cron",
      expect.objectContaining({ requestId: "req-a" }),
    );
  });

  it("tries again for a request that expired on an earlier run, but not one closed early", async () => {
    const lapsed = { org_id: "org-1", type: "swap", expires_at: "2026-12-28T10:00:00Z" };
    recentlyExpiredSelect.mockResolvedValue({
      data: [
        { ...lapsed, id: "req-untold", resolved_at: "2026-12-28T10:00:00Z" },
        { ...lapsed, id: "req-suspended", resolved_at: "2026-12-27T09:00:00Z" },
      ],
      error: null,
    });

    await GET(makeReq({ authorization: `Bearer ${SECRET}` }));

    expect(dispatchNotificationEvent).toHaveBeenCalledTimes(1);
    expect(dispatchNotificationEvent).toHaveBeenCalledWith(
      "expire-requests-cron",
      expect.objectContaining({ requestId: "req-untold" }),
    );
    expect(noteJobProblem).not.toHaveBeenCalled();
  });

  it("marks the run as having a problem when an alert doesn't send", async () => {
    shiftRequestsSelect.mockResolvedValueOnce({
      data: [{ id: "req-a", org_id: "org-1", type: "pickup" }],
      error: null,
    });
    dispatchNotificationEvent.mockResolvedValue({ success: false });

    await GET(makeReq({ authorization: `Bearer ${SECRET}` }));

    expect(noteJobProblem).toHaveBeenCalledTimes(1);
  });

  it("skips shift_requests with unknown types (defensive)", async () => {
    shiftRequestsSelect.mockResolvedValueOnce({
      data: [{ id: "req-bogus", org_id: "org-1", type: "unknown" }],
      error: null,
    });
    const res = await GET(makeReq({ authorization: `Bearer ${SECRET}` }));
    expect(res.status).toBe(200);
    // Update still runs (mark as expired); dispatch is skipped.
    expect(shiftRequestsUpdate).toHaveBeenCalledTimes(1);
    expect(dispatchNotificationEvent).not.toHaveBeenCalled();
  });

  it("returns counts in the response body", async () => {
    shiftRequestsSelect.mockResolvedValueOnce({
      data: [{ id: "req-a", org_id: "org-1", type: "calloff" }],
      error: null,
    });
    invitationsSelect.mockResolvedValueOnce({
      data: [{ id: "inv-x", org_id: "org-1", email: "x@e.com" }],
      error: null,
    });

    const res = await GET(makeReq({ authorization: `Bearer ${SECRET}` }));
    await expect(res.json()).resolves.toEqual({
      ok: true,
      shiftRequestsExpired: 1,
      invitationsExpired: 1,
    });
  });
});
