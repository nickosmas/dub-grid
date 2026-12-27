// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase-keys", () => ({
  getSupabaseUrl: () => "https://db.test",
  getSupabaseSecretKey: () => "secret",
}));

const fetchMock = vi.fn();

async function load() {
  vi.resetModules();
  return import("./sentry-switch");
}

describe("errorReportingEnabled", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("stops sending once the switch is off, and asks again after 30 seconds", async () => {
    fetchMock.mockImplementation(async () => Response.json([{ enabled: false }]));
    const { errorReportingEnabled } = await load();
    expect(await errorReportingEnabled()).toBe(false);
    expect(await errorReportingEnabled()).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockImplementation(async () => Response.json([{ enabled: true }]));
    vi.advanceTimersByTime(30_000);
    expect(await errorReportingEnabled()).toBe(true);
  });

  it("keeps reporting when there is no row or the read fails", async () => {
    fetchMock.mockImplementation(async () => Response.json([]));
    expect(await (await load()).errorReportingEnabled()).toBe(true);
    fetchMock.mockRejectedValue(new Error("down"));
    expect(await (await load()).errorReportingEnabled()).toBe(true);
  });
});
