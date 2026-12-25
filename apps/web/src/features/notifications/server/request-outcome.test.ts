import { describe, expect, it } from "vitest";
import {
  autoCanceledAlerts,
  autoCanceledReason,
  backedOutAlert,
  expiredAlerts,
  targetDecisionIntro,
} from "./request-outcome";

const pickup = {
  requestType: "pickup" as const,
  requesterName: "Dana Ortiz",
  parentRequestId: null,
};
const calloffShift = { ...pickup, parentRequestId: "calloff-1" };

describe("targetDecisionIntro", () => {
  it("speaks of the shift they were to pick up, never of a claim they didn't make", () => {
    expect(targetDecisionIntro(pickup, true)).toBe(
      "Your pickup of Dana Ortiz's shift was approved.",
    );
    expect(targetDecisionIntro(calloffShift, false)).toBe(
      "Your pickup of an open shift was declined.",
    );
    expect(targetDecisionIntro({ ...pickup, requestType: "swap" }, false)).toBe(
      "The swap with Dana Ortiz was declined.",
    );
  });
});

describe("backedOutAlert", () => {
  const alert = (requestType: "pickup" | "swap", reopened: boolean) =>
    backedOutAlert({ name: "Nico Reyes", requestType, reopened });

  it("says who backed out and where the shift stands", () => {
    expect(alert("pickup", true)).toEqual({
      title: "Your shift is open again",
      message: "Nico Reyes backed out of picking up your shift. Someone else can claim it.",
    });
    expect(alert("pickup", false)).toEqual({
      title: "Pickup canceled",
      message: "Nico Reyes backed out of picking up your shift. You still have it.",
    });
    expect(alert("swap", false)).toEqual({
      title: "Swap canceled",
      message: "Nico Reyes backed out of your swap. Your schedule stays as it was.",
    });
  });
});

describe("expiredAlerts", () => {
  it("tells whoever accepted that they don't have the shift", () => {
    const alerts = expiredAlerts({ ...pickup, targetName: "Marcus Bell" });
    expect(alerts.target?.message).toBe(
      "Your pickup of Dana Ortiz's shift wasn't decided in time. You don't have that shift.",
    );
  });

  it("tells nobody else when nobody had accepted", () => {
    expect(expiredAlerts({ ...pickup, targetName: null }).target).toBeNull();
  });

  it("tells the person who called off about the shift, not a request they never made", () => {
    expect(expiredAlerts({ ...calloffShift, targetName: null }).requester.message).toBe(
      "Nobody picked up the shift you called off before it closed.",
    );
  });
});

describe("autoCanceledReason", () => {
  it("reads the database's reason as a sentence", () => {
    expect(
      autoCanceledReason("Auto-cancelled: open shift was taken by another approved volunteer"),
    ).toBe("Someone else was approved for this open shift.");
  });

  it("is null when a person canceled it, or an approval wrote the note", () => {
    expect(autoCanceledReason("Covered another way")).toBeNull();
    expect(autoCanceledReason("Assigned through the published schedule")).toBeNull();
    expect(autoCanceledReason(null)).toBeNull();
  });

  it("goes to both people in their own words", () => {
    const alerts = autoCanceledAlerts(
      { ...pickup, requestType: "swap" },
      "The shift was called off.",
    );
    expect(alerts.requester).toEqual({
      title: "Swap request canceled",
      message: "The shift was called off. Your schedule stays as it was.",
    });
    expect(alerts.target.message).toBe(
      "Dana Ortiz's swap request was canceled. The shift was called off.",
    );
  });
});
