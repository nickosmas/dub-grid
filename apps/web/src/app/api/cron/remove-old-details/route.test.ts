import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const isFeatureEnabled = vi.fn();
const rpc = vi.fn();

vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({ rpc }) }));
vi.mock("@/lib/feature-flags", () => ({
  isFeatureEnabled: (key: string) => isFeatureEnabled(key),
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));
vi.mock("@/features/gridmaster/server/job-runs", () => ({
  recordedJob: (_key: string, handler: unknown) => handler,
}));

import { GET } from "./route";

const call = (secret = "test-cron-secret") =>
  GET(
    new NextRequest("http://localhost/api/cron/remove-old-details", {
      headers: { authorization: `Bearer ${secret}` },
    }),
  );
const batch = (more: boolean, addressesRemoved: number) => ({
  data: { more, addressesRemoved, teamRolesDeleted: 0 },
  error: null,
});

describe("GET /api/cron/remove-old-details", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    process.env.CRON_SECRET = "test-cron-secret";
    isFeatureEnabled.mockResolvedValue(true);
  });

  it("refuses a request without the cron secret", async () => {
    expect((await call("wrong")).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does nothing while its switch is off", async () => {
    isFeatureEnabled.mockResolvedValue(false);
    expect(await (await call()).json()).toMatchObject({ skipped: true });
    expect(isFeatureEnabled).toHaveBeenCalledWith("cron_remove_old_details");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("asks again until nothing is left, and adds up what went", async () => {
    rpc.mockResolvedValueOnce(batch(true, 1000)).mockResolvedValueOnce(batch(false, 12));
    expect(await (await call()).json()).toEqual({
      ok: true,
      addressesRemoved: 1012,
      teamRolesDeleted: 0,
    });
  });

  it("leaves the rest for tomorrow once its time is nearly up", async () => {
    vi.useFakeTimers();
    rpc.mockImplementation(async () => {
      vi.advanceTimersByTime(41_000);
      return batch(true, 1000);
    });
    expect((await call()).status).toBe(200);
    vi.useRealTimers();
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("fails when the database does", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("down") });
    expect((await call()).status).toBe(500);
  });
});
