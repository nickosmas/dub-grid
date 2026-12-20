import { describe, expect, it } from "vitest";
import {
  archivedNamesHint,
  billingRowRiskHint,
  coverageShortHint,
  markAwayBlockedReason,
  oversightScore,
  oversightScoreHint,
  staffCountHint,
} from "./gridmaster-hints";

describe("oversight score", () => {
  it("takes each risk's points off 100, never below 0", () => {
    expect(oversightScore([])).toBe(100);
    expect(oversightScore(["setup_incomplete", "pending_invites"])).toBe(70);
    expect(oversightScore(["suspended", "archived", "billing_risk", "setup_incomplete"])).toBe(0);
  });

  it("explains the score with the points each risk took", () => {
    expect(oversightScoreHint(["setup_incomplete", "pending_invites"])).toEqual([
      "Out of 100, minus points for each risk",
      "Setup Incomplete: -20",
      "Pending Invites: -10",
    ]);
    expect(oversightScoreHint([])).toEqual(["Out of 100. No risks found, so nothing is taken off"]);
  });
});

describe("billing row risk", () => {
  it("names each reason a row is red", () => {
    expect(billingRowRiskHint("Past Due", true, -2)).toEqual([
      "At risk: billing status is Past Due",
      "At risk: 2 more app users than billed seats",
    ]);
    expect(billingRowRiskHint("Active", false, -1)).toEqual([
      "At risk: 1 more app user than billed seats",
    ]);
  });

  it("is null for a row that isn't red", () => {
    expect(billingRowRiskHint("Active", false, 0)).toBeNull();
    expect(billingRowRiskHint("Active", false, null)).toBeNull();
  });
});

describe("coverageShortHint", () => {
  it("lists only shifts short of their requirement", () => {
    expect(
      coverageShortHint([
        { name: "Day", coverageStatus: { actual: 1, required: 3, isMet: false } },
        { name: "Evening", coverageStatus: { actual: 2, required: 2, isMet: true } },
        { name: "Night", coverageStatus: null },
      ]),
    ).toEqual(["Day: 2 short (1 of 3)"]);
  });
});

describe("archivedNamesHint", () => {
  it("names up to three and counts the rest", () => {
    expect(archivedNamesHint([{ name: "East" }, { name: " " }])).toBe("Archived: East, Unnamed");
    expect(
      archivedNamesHint([
        { name: "A" },
        { name: "B" },
        { name: "C" },
        { name: "D" },
        { name: "E" },
      ]),
    ).toBe("Archived: A, B, C and 2 more");
  });
});

describe("staffCountHint", () => {
  it("counts staff in words", () => {
    expect(staffCountHint(1)).toBe("1 staff member, not counting archived");
    expect(staffCountHint(12)).toBe("12 staff members, not counting archived");
  });
});

describe("markAwayBlockedReason", () => {
  const can = { onSchedule: true, awayPlanned: false, suspended: false };

  it("allows Mark away for someone on the schedule with nothing planned", () => {
    expect(markAwayBlockedReason(can)).toBeNull();
  });

  it("says why it can't be used", () => {
    expect(markAwayBlockedReason({ ...can, onSchedule: false })).toMatch(/aren't on the schedule/);
    expect(markAwayBlockedReason({ ...can, awayPlanned: true })).toMatch(/already set to be away/);
    expect(markAwayBlockedReason({ ...can, suspended: true })).toMatch(/end the suspension/);
  });
});
