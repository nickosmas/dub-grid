import { beforeEach, describe, expect, it, vi } from "vitest";

const checkRateLimit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/rate-limit", () => ({ busyRouteLimiter: null, checkRateLimit }));

async function load() {
  vi.resetModules();
  return (await import("./busy-route-limit")).refuseRunawayUse;
}

describe("refuseRunawayUse", () => {
  beforeEach(() => vi.clearAllMocks());

  it("counts each person on each route apart, and refuses only past the limit", async () => {
    const refuse = await load();
    checkRateLimit.mockResolvedValueOnce({ limited: false });
    expect(await refuse("schedule-manage", "user-1")).toBeNull();
    expect(checkRateLimit).toHaveBeenCalledWith(null, "schedule-manage:user-1");

    checkRateLimit.mockResolvedValueOnce({ limited: true, reset: Date.now() + 5_000 });
    const response = await refuse("schedule-manage", "user-1");
    expect(response?.status).toBe(429);
    expect(Number(response?.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("lets requests through when Redis is down, without waiting on it each time", async () => {
    const refuse = await load();
    checkRateLimit.mockResolvedValue({ limited: true, misconfigured: true });
    expect(await refuse("employees-manage", "user-1")).toBeNull();
    expect(await refuse("employees-manage", "user-1")).toBeNull();
    expect(checkRateLimit).toHaveBeenCalledTimes(1);
  });
});
