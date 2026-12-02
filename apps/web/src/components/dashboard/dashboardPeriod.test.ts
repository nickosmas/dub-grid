import { describe, expect, it } from "vitest";
import {
  getDashboardPeriodDays,
  getDashboardPeriodLabel,
  stepDashboardPeriod,
} from "./DashboardView";

describe("dashboard periods", () => {
  it("makes a month as long as the calendar month", () => {
    expect(getDashboardPeriodDays("month", new Date(2026, 11, 1))).toBe(31);
    expect(getDashboardPeriodDays("month", new Date(2027, 1, 1))).toBe(28);
    expect(getDashboardPeriodDays("2weeks", new Date(2026, 11, 1))).toBe(14);
    expect(getDashboardPeriodDays("week", new Date(2026, 11, 1))).toBe(7);
  });

  it("steps a month at a time across a year", () => {
    const next = stepDashboardPeriod(new Date(2026, 11, 1), "month", 1);
    expect([next.getFullYear(), next.getMonth(), next.getDate()]).toEqual([2027, 0, 1]);
    const back = stepDashboardPeriod(new Date(2026, 0, 1), "month", -1);
    expect([back.getFullYear(), back.getMonth(), back.getDate()]).toEqual([2025, 11, 1]);
    const twoWeeks = stepDashboardPeriod(new Date(2026, 10, 29), "2weeks", 1);
    expect(twoWeeks.getDate()).toBe(13);
  });

  it("names the current month", () => {
    expect(
      getDashboardPeriodLabel(
        "month",
        { startDate: "2026-12-01", endDate: "2026-12-31" },
        "2026-12-02",
      ),
    ).toBe("this month");
  });
});
