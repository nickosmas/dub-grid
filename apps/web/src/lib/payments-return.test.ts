// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest";

const invalidateOrganizationBillingCache = vi.fn();
vi.mock("@/lib/stripe", () => ({
  invalidateOrganizationBillingCache: (...args: unknown[]) =>
    invalidateOrganizationBillingCache(...args),
}));

const getPlatformBillingPolicy = vi.fn();
vi.mock("@/lib/billing-policy", () => ({
  getPlatformBillingPolicy: (...args: unknown[]) => getPlatformBillingPolicy(...args),
}));

import { moveDeadlinesForPaymentsReturn } from "./payments-return";

const OFF_SINCE = "2026-12-20T00:00:00.000Z";
const NOW = new Date("2026-12-27T12:00:00.000Z");
const IN_A_WEEK = "2027-01-03T12:00:00.000Z";

const POLICY = {
  trialDays: 14,
  trialGraceDays: 3,
  trialReminderDays: 7,
  paymentGraceDays: 14,
  billingOffSince: null,
  paymentsOffSince: OFF_SINCE,
};

function org(overrides: Record<string, unknown>) {
  return {
    id: "org-1",
    subscription_status: "trialing",
    trial_ends_at: null,
    payment_grace_started_at: null,
    billing_paused_at: null,
    suspended_at: null,
    archived_at: null,
    subscriptions: null,
    ...overrides,
  };
}

/** Ended two days into the outage, so its three extra days ran out in it. */
const TRIAL = org({ trial_ends_at: "2026-12-19T00:00:00.000Z" });

function database(
  rows: Record<string, unknown>[],
  write: { data: unknown; error: unknown } = { data: [{ id: "org-1" }], error: null },
) {
  const updates: Record<string, unknown>[] = [];
  const read = {
    eq: () => read,
    or: () => read,
    order: () => read,
    range: async () => ({ data: rows, error: null }),
  };
  const client = {
    from: () => ({
      select: () => read,
      update: (values: Record<string, unknown>) => {
        updates.push(values);
        return { eq: () => ({ eq: () => ({ select: async () => write }) }) };
      },
    }),
  };
  return { client: client as never, updates };
}

beforeEach(() => {
  vi.clearAllMocks();
  getPlatformBillingPolicy.mockResolvedValue(POLICY);
});

describe("moveDeadlinesForPaymentsReturn", () => {
  it("gives a trial that ran out meanwhile a full week, its grace included", async () => {
    const { client, updates } = database([TRIAL]);
    const moved = await moveDeadlinesForPaymentsReturn(client, OFF_SINCE, NOW);

    expect(updates).toEqual([{ trial_ends_at: "2026-12-31T12:00:00.000Z" }]);
    expect(moved).toEqual([
      expect.objectContaining({
        reason: "trial",
        previousDeadline: "2026-12-22T00:00:00.000Z",
        deadline: IN_A_WEEK,
        tell: true,
      }),
    ]);
    expect(invalidateOrganizationBillingCache).toHaveBeenCalledWith("org-1");
  });

  it("moves an overdue payment by the organization's own number of days", async () => {
    const { client, updates } = database([
      org({
        subscription_status: "past_due",
        payment_grace_started_at: "2026-12-18T00:00:00.000Z",
        payment_grace_days_override: 5,
      }),
    ]);
    const [moved] = await moveDeadlinesForPaymentsReturn(client, OFF_SINCE, NOW);

    expect(updates).toEqual([{ payment_grace_started_at: "2026-12-29T12:00:00.000Z" }]);
    expect(moved).toMatchObject({ reason: "payment", deadline: IN_A_WEEK });
  });

  it.each([
    ["canceled", "subscription"],
    ["unpaid", "payment"],
  ])("gives one Stripe marked %s meanwhile a full week", async (subscription_status, reason) => {
    const { client, updates } = database([
      org({ subscription_status, payment_grace_started_at: "2026-12-14T00:00:00.000Z" }),
    ]);
    const [moved] = await moveDeadlinesForPaymentsReturn(client, OFF_SINCE, NOW);

    expect(updates).toEqual([{ payment_grace_started_at: "2026-12-20T12:00:00.000Z" }]);
    expect(moved).toMatchObject({ reason, deadline: IN_A_WEEK, tell: true });
  });

  it.each([
    ["locked before payments went off", org({ trial_ends_at: "2026-12-10T00:00:00.000Z" })],
    ["has more than a week left", org({ trial_ends_at: "2027-01-10T00:00:00.000Z" })],
    ["is paying", org({ subscription_status: "active", trial_ends_at: TRIAL.trial_ends_at })],
    ["canceled", org({ subscription_status: "canceled", trial_ends_at: TRIAL.trial_ends_at })],
  ])("leaves an organization that %s", async (_name, row) => {
    const { client, updates } = database([row]);
    await expect(moveDeadlinesForPaymentsReturn(client, OFF_SINCE, NOW)).resolves.toEqual([]);
    expect(updates).toEqual([]);
  });

  it.each([
    [
      "has already subscribed",
      { subscriptions: [{ stripe_subscription_id: "sub_1", status: "trialing" }] },
    ],
    ["is suspended", { suspended_at: OFF_SINCE }],
    ["is archived", { archived_at: OFF_SINCE }],
  ])("moves the date but asks nothing of one that %s", async (_name, overrides) => {
    const { client } = database([{ ...TRIAL, ...overrides }]);
    const [moved] = await moveDeadlinesForPaymentsReturn(client, OFF_SINCE, NOW);
    expect(moved).toMatchObject({ deadline: IN_A_WEEK, tell: false });
  });

  it("leaves a date someone else changed meanwhile", async () => {
    const { client } = database([TRIAL], { data: [], error: null });
    await expect(moveDeadlinesForPaymentsReturn(client, OFF_SINCE, NOW)).resolves.toEqual([]);
  });

  it("throws when a date can't be written, so payments stay off", async () => {
    const { client } = database([TRIAL], { data: null, error: new Error("down") });
    await expect(moveDeadlinesForPaymentsReturn(client, OFF_SINCE, NOW)).rejects.toThrow("down");
  });
});
