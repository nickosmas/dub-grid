import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchDueMobilePushTickets = vi.fn();
const disableMobilePushTokens = vi.fn(async () => undefined);
const deleteMobilePushTickets = vi.fn(async () => undefined);

vi.mock("@dubgrid/data-access", () => ({
  fetchDueMobilePushTickets: (...args: unknown[]) => fetchDueMobilePushTickets(...args),
  disableMobilePushTokens: (...args: unknown[]) => disableMobilePushTokens(...(args as [])),
  deleteMobilePushTickets: (...args: unknown[]) => deleteMobilePushTickets(...(args as [])),
}));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({}) }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/env.server", () => ({ serverEnv: { CRON_SECRET: "secret" } }));
vi.mock("@/features/mobile/server/push", () => ({
  expoHeaders: () => ({ "Content-Type": "application/json" }),
}));

import { GET } from "./route";

const NOW = new Date("2026-12-09T12:00:00.000Z");

function request(auth = "Bearer secret") {
  return new NextRequest("http://localhost/api/cron/push-receipts", {
    headers: { authorization: auth },
  });
}

function receiptsAnswer(data: Record<string, unknown>, ok = true) {
  return vi.fn(async (_url: string, _init: RequestInit) => ({
    ok,
    status: ok ? 200 : 503,
    json: async () => ({ data }),
  }));
}

describe("GET /api/cron/push-receipts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("refuses a caller without the cron secret", async () => {
    const res = await GET(request("Bearer nope"));
    expect(res.status).toBe(401);
    expect(fetchDueMobilePushTickets).not.toHaveBeenCalled();
  });

  it("reads tickets old enough for a receipt, disables gone devices and drops what it read", async () => {
    fetchDueMobilePushTickets.mockResolvedValueOnce([
      { ticketId: "t1", token: "token-a", createdAt: "2026-12-09T11:00:00.000Z" },
      { ticketId: "t2", token: "token-b", createdAt: "2026-12-09T11:00:00.000Z" },
    ]);
    const fetchMock = receiptsAnswer({
      t1: { status: "error", details: { error: "DeviceNotRegistered" } },
      t2: { status: "ok" },
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await GET(request());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, read: 2, disabled: 1 });
    expect(fetchDueMobilePushTickets).toHaveBeenCalledWith({}, "2026-12-09T11:45:00.000Z", 1000);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toEqual({ ids: ["t1", "t2"] });
    expect(disableMobilePushTokens).toHaveBeenCalledWith({}, ["token-a"]);
    expect(deleteMobilePushTickets).toHaveBeenCalledWith({}, ["t1", "t2"]);
  });

  it("keeps a ticket whose receipt isn't ready, unless it is past Expo's day", async () => {
    fetchDueMobilePushTickets.mockResolvedValueOnce([
      { ticketId: "fresh", token: "token-a", createdAt: "2026-12-09T11:00:00.000Z" },
      { ticketId: "stale", token: "token-b", createdAt: "2026-12-08T10:00:00.000Z" },
    ]);
    vi.stubGlobal("fetch", receiptsAnswer({}));

    const res = await GET(request());

    expect(await res.json()).toEqual({ ok: true, read: 0, disabled: 0 });
    expect(deleteMobilePushTickets).toHaveBeenCalledWith({}, ["stale"]);
  });

  it("answers 500 when Expo can't be read, keeping every ticket", async () => {
    fetchDueMobilePushTickets.mockResolvedValueOnce([
      { ticketId: "t1", token: "token-a", createdAt: "2026-12-09T11:00:00.000Z" },
    ]);
    vi.stubGlobal("fetch", receiptsAnswer({}, false));

    const res = await GET(request());

    expect(res.status).toBe(500);
    expect(deleteMobilePushTickets).not.toHaveBeenCalled();
  });
});
