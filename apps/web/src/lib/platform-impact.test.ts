// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { refuseActionBurst } from "./platform-impact";

const { checkRateLimit, writeAudit } = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  writeAudit: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit,
  platformImpactLimiter: "changes",
  platformImpactAlertLimiter: "alerts",
}));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => ({}) }));
vi.mock("@/app/api/gridmaster/_lib/audit", () => ({
  writeGridmasterAuditLogAfterCommit: writeAudit,
}));

const attempt = () =>
  refuseActionBurst(new NextRequest("http://localhost/api"), { id: "u-1", email: "a@example.com" });

describe("refuseActionBurst", () => {
  beforeEach(() => vi.resetAllMocks());

  it("lets a change through under the limit", async () => {
    checkRateLimit.mockResolvedValue({ limited: false });
    expect(await attempt()).toBeNull();
    expect(writeAudit).not.toHaveBeenCalled();
  });

  it("refuses past the limit and records it once an hour", async () => {
    let alerts = 0;
    checkRateLimit.mockImplementation(async (limiter: string) =>
      limiter === "changes"
        ? { limited: true, reset: Date.now() + 60_000 }
        : { limited: ++alerts > 1 },
    );
    const refused = await attempt();
    expect(refused?.status).toBe(429);
    expect(Number(refused?.headers.get("Retry-After"))).toBeGreaterThan(50);
    await attempt();
    expect(writeAudit).toHaveBeenCalledOnce();
    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "gridmaster_team.limit_reached" }),
    );
  });

  it("refuses when the limit can't be read", async () => {
    checkRateLimit.mockResolvedValue({ limited: true, misconfigured: true });
    expect((await attempt())?.status).toBe(503);
    expect(writeAudit).not.toHaveBeenCalled();
  });
});
