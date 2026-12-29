import { describe, expect, it } from "vitest";
import {
  deadlineWhenPaymentsReturn,
  endedSubscriptionGraceStart,
  evaluateOrganizationBillingAccess,
} from "./billing";

const now = new Date("2026-12-27T12:00:00Z");
const evaluate = (input: Parameters<typeof evaluateOrganizationBillingAccess>[0]) =>
  evaluateOrganizationBillingAccess({ now, trialGraceDays: 3, paymentGraceDays: 14, ...input });

describe("while payments are switched off", () => {
  const trial = { subscriptionStatus: "trialing", trialEndsAt: "2026-12-20T00:00:00Z" };

  it("keeps an organization open whose trial grace ran out meanwhile, naming no lock date", () => {
    expect(evaluate(trial).isLocked).toBe(true);
    expect(evaluate({ ...trial, paymentsOffSince: "2026-12-22T00:00:00Z" })).toMatchObject({
      state: "trial_grace",
      isLocked: false,
      trialGraceEndsAt: null,
    });
  });

  it("leaves one locked that was locked before", () => {
    expect(evaluate({ ...trial, paymentsOffSince: "2026-12-24T00:00:00Z" }).isLocked).toBe(true);
  });

  it("holds a late payment's deadline the same way", () => {
    const late = {
      subscriptionStatus: "past_due",
      paymentGraceStartedAt: "2026-12-10T00:00:00Z",
    };
    expect(evaluate(late).isLocked).toBe(true);
    expect(evaluate({ ...late, paymentsOffSince: "2026-12-23T00:00:00Z" })).toMatchObject({
      state: "payment_attention_required",
      isLocked: false,
      paymentGraceEndsAt: null,
    });
  });

  it("never reopens a canceled or suspended organization", () => {
    const off = { paymentsOffSince: "2026-12-01T00:00:00Z" };
    expect(evaluate({ subscriptionStatus: "canceled", ...off }).isLocked).toBe(true);
    expect(evaluate({ suspendedAt: "2026-12-05T00:00:00Z", ...off }).isLocked).toBe(true);
  });
});

describe("a subscription that ends while payments are off", () => {
  const offSince = "2026-12-20T00:00:00Z";
  const start = (input: Partial<Parameters<typeof endedSubscriptionGraceStart>[0]> = {}) =>
    endedSubscriptionGraceStart({
      paymentsOffSince: offSince,
      paymentGraceDays: 14,
      now,
      ...input,
    });

  it.each(["canceled", "unpaid", "incomplete_expired"])(
    "keeps a %s organization open for a week, then locks it",
    (subscriptionStatus) => {
      const org = { subscriptionStatus, paymentGraceStartedAt: start() };
      expect(evaluate(org)).toMatchObject({
        state: "payment_attention_required",
        isLocked: false,
        paymentGraceEndsAt: "2027-01-03T12:00:00.000Z",
      });
      const later = new Date("2027-01-03T12:00:00Z");
      expect(evaluate({ ...org, now: later })).toMatchObject({
        state: "locked",
        reason: "payment_status",
      });
      // An outage that lasts longer holds it with no date.
      expect(evaluate({ ...org, now: later, paymentsOffSince: offSince })).toMatchObject({
        isLocked: false,
        paymentGraceEndsAt: null,
      });
    },
  );

  it("locks at once when payments work, or when it had ended before", () => {
    expect(start({ paymentsOffSince: null })).toBeNull();
    expect(start({ endedAt: "2026-12-19T00:00:00Z" })).toBeNull();
  });

  it("keeps a later payment deadline, but never revives one that had passed", () => {
    expect(start({ paymentGraceStartedAt: "2026-12-26T00:00:00Z" })).toBe(
      "2026-12-26T00:00:00.000Z",
    );
    expect(start({ paymentGraceStartedAt: "2026-12-10T00:00:00Z" })).toBe(
      "2026-12-20T12:00:00.000Z",
    );
    expect(start({ paymentGraceStartedAt: "2026-12-01T00:00:00Z" })).toBeNull();
  });

  it("counts from the organization's own number of days", () => {
    const paymentGraceStartedAt = start({ paymentGraceDays: 3 });
    expect(
      evaluate({ subscriptionStatus: "canceled", paymentGraceStartedAt, paymentGraceDays: 3 }),
    ).toMatchObject({ isLocked: false, paymentGraceEndsAt: "2027-01-03T12:00:00.000Z" });
  });
});

describe("when payments come back on", () => {
  const offSince = "2026-12-20T00:00:00Z";
  const moved = (deadline: string) =>
    deadlineWhenPaymentsReturn(new Date(deadline), offSince, now)?.toISOString() ?? null;

  it("gives a week to a deadline that passed meanwhile or is nearly here", () => {
    expect(moved("2026-12-22T00:00:00Z")).toBe("2027-01-03T12:00:00.000Z");
    expect(moved("2026-12-28T00:00:00Z")).toBe("2027-01-03T12:00:00.000Z");
  });

  it("leaves one that passed before, or is more than a week away", () => {
    expect(moved("2026-12-19T00:00:00Z")).toBeNull();
    expect(moved("2027-01-10T00:00:00Z")).toBeNull();
  });
});
