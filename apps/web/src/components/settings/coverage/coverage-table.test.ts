import { describe, expect, it } from "vitest";
import {
  draftRequirements,
  isSameAllWeek,
  setSameEveryDay,
  summarizeDays,
  withConsistentMaximum,
} from "./coverage-table";

// Stored Sunday first.
const weekdays = (weekday: number, weekend: number) => [
  weekend,
  weekday,
  weekday,
  weekday,
  weekday,
  weekday,
  weekend,
];

describe("summarizeDays", () => {
  it("reads Monday first and joins equal days in a row", () => {
    expect(summarizeDays(weekdays(4, 2))).toEqual(["Mon - Fri: 4", "Sat - Sun: 2"]);
  });

  it("keeps a day that stands alone, and days at 0", () => {
    expect(summarizeDays([0, 2, 2, 3, 2, 2, 2])).toEqual([
      "Mon - Tue: 2",
      "Wed: 3",
      "Thu - Sat: 2",
      "Sun: 0",
    ]);
  });
});

describe("isSameAllWeek", () => {
  it("is true for seven equal days, however they are stored", () => {
    expect(isSameAllWeek({ everyDay: true, values: [3], maxStaff: null })).toBe(true);
    expect(isSameAllWeek({ everyDay: false, values: weekdays(3, 3), maxStaff: null })).toBe(true);
    expect(isSameAllWeek({ everyDay: false, values: weekdays(3, 2), maxStaff: null })).toBe(false);
  });
});

describe("setSameEveryDay", () => {
  it("gives each day the one number, and keeps Monday's going back", () => {
    const varies = setSameEveryDay({ everyDay: true, values: [3], maxStaff: 5 }, false);
    expect(varies).toEqual({ everyDay: false, values: weekdays(3, 3), maxStaff: 5 });
    expect(setSameEveryDay({ ...varies, values: weekdays(4, 1) }, true)).toEqual({
      everyDay: true,
      values: [4],
      maxStaff: 5,
    });
  });
});

describe("withConsistentMaximum", () => {
  it("follows the minimum up and goes when nothing is required", () => {
    expect(withConsistentMaximum({ everyDay: true, values: [6], maxStaff: 4 }).maxStaff).toBe(6);
    expect(withConsistentMaximum({ everyDay: true, values: [0], maxStaff: 4 }).maxStaff).toBeNull();
  });
});

describe("draftRequirements", () => {
  it("sends one row for every day, or one per day", () => {
    expect(draftRequirements({ everyDay: true, values: [2], maxStaff: 3 })).toEqual([
      { dayOfWeek: null, minStaff: 2, maxStaff: 3 },
    ]);
    const rows = draftRequirements({ everyDay: false, values: weekdays(4, 2), maxStaff: null });
    expect(rows).toHaveLength(7);
    expect(rows[0]).toEqual({ dayOfWeek: 0, minStaff: 2, maxStaff: null });
    expect(rows[1]).toEqual({ dayOfWeek: 1, minStaff: 4, maxStaff: null });
  });
});
