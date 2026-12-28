import { beforeEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();

vi.mock("@/lib/sentry", () => ({
  captureException: (...args: unknown[]) => captureException(...args),
}));

import {
  evaluateOrgBillingAccess,
  getPlatformBillingPolicy,
  invalidatePlatformBillingPolicyCache,
  resetBillingPolicyMemoForTests,
} from "./billing-policy";

function clientReturning(
  result: { data: unknown; error: unknown },
  paymentsSwitch: { data: unknown; error: unknown } = { data: { enabled: true }, error: null },
) {
  const maybeSingle = vi.fn(async () => result);
  return {
    maybeSingle,
    from: vi.fn((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle:
            table === "platform_feature_flags" ? async () => paymentsSwitch : maybeSingle,
        }),
      }),
    })),
  };
}

const platformRow = {
  default_trial_days: 21,
  trial_grace_days: 5,
  trial_reminder_days: 10,
  payment_grace_days: 7,
};

beforeEach(() => {
  vi.clearAllMocks();
  resetBillingPolicyMemoForTests();
  vi.useRealTimers();
});

describe("getPlatformBillingPolicy", () => {
  it("reads when billing went off", async () => {
    const client = clientReturning({
      data: { ...platformRow, billing_off_since: "2026-12-01T00:00:00Z" },
      error: null,
    });
    await expect(getPlatformBillingPolicy(client)).resolves.toMatchObject({
      billingOffSince: "2026-12-01T00:00:00Z",
    });
  });

  it("keeps the last policy it read when a later read fails, so billing stays off", async () => {
    const off = clientReturning({
      data: { ...platformRow, billing_off_since: "2026-12-01T00:00:00Z" },
      error: null,
    });
    await getPlatformBillingPolicy(off);
    await invalidatePlatformBillingPolicyCache();

    const failing = clientReturning({ data: null, error: { message: "down" } });
    await expect(getPlatformBillingPolicy(failing)).resolves.toMatchObject({
      trialDays: 21,
      billingOffSince: "2026-12-01T00:00:00Z",
    });
  });

  it("dates the payments switch, and keeps the last answer when it can't be read", async () => {
    const off = clientReturning(
      { data: platformRow, error: null },
      { data: { enabled: false, updated_at: "2026-12-20T00:00:00Z" }, error: null },
    );
    await expect(getPlatformBillingPolicy(off)).resolves.toMatchObject({
      paymentsOffSince: "2026-12-20T00:00:00Z",
    });
    await invalidatePlatformBillingPolicyCache();

    const failing = clientReturning(
      { data: platformRow, error: null },
      { data: null, error: { message: "down" } },
    );
    await expect(getPlatformBillingPolicy(failing)).resolves.toMatchObject({
      paymentsOffSince: "2026-12-20T00:00:00Z",
    });
  });

  it("holds deadlines for a minute after payments return, then lets go", async () => {
    const read = async (paymentsSwitch: { enabled: boolean; updated_at: string }) => {
      await invalidatePlatformBillingPolicyCache();
      const client = clientReturning(
        { data: platformRow, error: null },
        { data: paymentsSwitch, error: null },
      );
      return (await getPlatformBillingPolicy(client)).paymentsOffSince;
    };
    vi.useFakeTimers({ now: new Date("2026-12-27T12:00:00Z") });
    const offSince = "2026-12-20T00:00:00Z";
    await read({ enabled: false, updated_at: offSince });

    const back = { enabled: true, updated_at: "2026-12-27T12:00:00Z" };
    await expect(read(back)).resolves.toBe(offSince);
    vi.advanceTimersByTime(61_000);
    await expect(read(back)).resolves.toBeNull();
  });

  it("reads the platform row once and serves it from the memo", async () => {
    const client = clientReturning({ data: platformRow, error: null });

    const first = await getPlatformBillingPolicy(client);
    const second = await getPlatformBillingPolicy(client);

    expect(first).toEqual({
      trialDays: 21,
      trialGraceDays: 5,
      trialReminderDays: 10,
      paymentGraceDays: 7,
      billingOffSince: null,
      paymentsOffSince: null,
    });
    expect(second).toBe(first);
    expect(client.maybeSingle).toHaveBeenCalledTimes(1);
  });

  it("falls back to the built-in defaults on a read error, and asks again next time", async () => {
    const failing = clientReturning({ data: null, error: { message: "down" } });

    await expect(getPlatformBillingPolicy(failing)).resolves.toMatchObject({
      trialDays: 14,
      trialGraceDays: 3,
    });
    expect(captureException).toHaveBeenCalled();
    await getPlatformBillingPolicy(failing);
    expect(failing.maybeSingle).toHaveBeenCalledTimes(2);
  });

  it("shares one read between requests that arrive together", async () => {
    const client = clientReturning({ data: platformRow, error: null });

    const [first, second] = await Promise.all([
      getPlatformBillingPolicy(client),
      getPlatformBillingPolicy(client),
    ]);

    expect(second).toBe(first);
    expect(client.maybeSingle).toHaveBeenCalledTimes(1);
  });

  it("asks again once the memo expires and after an invalidation", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const client = clientReturning({ data: platformRow, error: null });
    await getPlatformBillingPolicy(client);

    vi.setSystemTime(Date.now() + 59_000);
    await getPlatformBillingPolicy(client);
    expect(client.maybeSingle).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 2_000);
    await getPlatformBillingPolicy(client);
    expect(client.maybeSingle).toHaveBeenCalledTimes(2);

    await invalidatePlatformBillingPolicyCache();
    await getPlatformBillingPolicy(client);
    expect(client.maybeSingle).toHaveBeenCalledTimes(3);
  });
});

describe("evaluateOrgBillingAccess", () => {
  it("keeps an organization open through its own longer grace period", async () => {
    const client = clientReturning({ data: platformRow, error: null });
    const now = new Date("2026-10-15T12:00:00Z");
    const org = {
      subscription_status: "trialing",
      trial_ends_at: "2026-10-10T12:00:00Z",
      trial_grace_days_override: 10,
    };

    await expect(evaluateOrgBillingAccess(client, org, { now })).resolves.toMatchObject({
      state: "trial_grace",
      isLocked: false,
    });
    await expect(
      evaluateOrgBillingAccess(client, { ...org, trial_grace_days_override: null }, { now }),
    ).resolves.toMatchObject({ state: "locked", reason: "trial_expired" });
  });

  it("reads a suspension from the row", async () => {
    const client = clientReturning({ data: platformRow, error: null });

    await expect(
      evaluateOrgBillingAccess(client, {
        subscription_status: "active",
        suspended_at: "2026-10-01T00:00:00Z",
      }),
    ).resolves.toMatchObject({ state: "suspended" });
  });
});
