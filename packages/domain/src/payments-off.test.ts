import { describe, expect, it } from "vitest";
import { evaluateOrganizationBillingAccess } from "./billing";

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
