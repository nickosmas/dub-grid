import { describe, expect, it } from "vitest";
import {
  buildDraft,
  draftRequirements,
  isSameAllWeek,
  setMinimumAllWeek,
  setSameEveryDay,
  summarizeDays,
  summarizeMaximums,
  withConsistentMaximums,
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

const none = Array.from({ length: 7 }, () => null);

describe("isSameAllWeek", () => {
  it("is true for seven equal days, however they are stored", () => {
    expect(isSameAllWeek({ everyDay: true, values: [3], maximums: [null] })).toBe(true);
    expect(isSameAllWeek({ everyDay: false, values: weekdays(3, 3), maximums: none })).toBe(true);
    expect(isSameAllWeek({ everyDay: false, values: weekdays(3, 2), maximums: none })).toBe(false);
  });
});

describe("setSameEveryDay", () => {
  it("gives each day the one pair of numbers, and keeps Monday's going back", () => {
    const varies = setSameEveryDay({ everyDay: true, values: [3], maximums: [5] }, false);
    expect(varies).toEqual({ everyDay: false, values: weekdays(3, 3), maximums: weekdays(5, 5) });
    expect(
      setSameEveryDay({ everyDay: false, values: weekdays(4, 1), maximums: weekdays(6, 2) }, true),
    ).toEqual({ everyDay: true, values: [4], maximums: [6] });
  });
});

describe("setMinimumAllWeek", () => {
  it("becomes one number for every day when the maximum is one too", () => {
    expect(
      setMinimumAllWeek({ everyDay: false, values: weekdays(3, 3), maximums: none }, 4),
    ).toEqual({ everyDay: true, values: [4], maximums: [null] });
  });

  it("keeps maximums that differ by day, raised where they must be", () => {
    expect(
      setMinimumAllWeek({ everyDay: false, values: weekdays(2, 2), maximums: weekdays(6, 3) }, 4),
    ).toEqual({ everyDay: false, values: weekdays(4, 4), maximums: weekdays(6, 4) });
  });
});

describe("withConsistentMaximums", () => {
  it("follows each day's minimum up and goes on a day that needs nobody", () => {
    expect(
      withConsistentMaximums({
        everyDay: false,
        values: weekdays(6, 0),
        maximums: weekdays(4, 4),
      }).maximums,
    ).toEqual([null, 6, 6, 6, 6, 6, null]);
  });
});

describe("summarizeMaximums", () => {
  const of = (values: number[], maximums: (number | null)[]) =>
    summarizeMaximums({ everyDay: false, values, maximums });

  it("says one number when every day that needs someone has it", () => {
    expect(of(weekdays(2, 2), none)).toBeNull();
    expect(of(weekdays(2, 2), weekdays(4, 4))).toBe("Maximum 4");
    expect(of(weekdays(2, 0), [null, 4, 4, 4, 4, 4, null])).toBe("Maximum 4");
  });

  it("names the days when they differ, and leaves out days with no limit", () => {
    expect(of(weekdays(2, 1), weekdays(4, 2))).toBe("Maximum Mon - Fri: 4, Sat - Sun: 2");
    expect(of(weekdays(2, 1), [1, null, null, null, null, null, 1])).toBe("Maximum Sat - Sun: 1");
  });
});

describe("saving and reading back", () => {
  const option = { jobId: 7, shiftId: 9 };
  const stored = (draft: Parameters<typeof draftRequirements>[0]) =>
    draftRequirements(draft)
      .filter((row) => row.minStaff > 0)
      .map((row, index) => ({
        id: index + 1,
        orgId: "org-1",
        focusAreaId: 1,
        jobId: 7,
        preferredShiftId: 9,
        ...row,
      }));

  it("starts with no maximum", () => {
    expect(buildDraft([], 1, option)).toEqual({ everyDay: true, values: [0], maximums: [null] });
  });

  it("sends one row for every day, or one per day with its own maximum", () => {
    const same = { everyDay: true, values: [2], maximums: [3] };
    expect(draftRequirements(same)).toEqual([{ dayOfWeek: null, minStaff: 2, maxStaff: 3 }]);
    expect(buildDraft(stored(same), 1, option)).toEqual(same);

    const varies = { everyDay: false, values: weekdays(4, 2), maximums: weekdays(6, 2) };
    expect(draftRequirements(varies)[0]).toEqual({ dayOfWeek: 0, minStaff: 2, maxStaff: 2 });
    expect(buildDraft(stored(varies), 1, option)).toEqual(varies);
  });
});
