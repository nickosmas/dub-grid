import { describe, expect, it } from "vitest";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  countScheduledShifts,
  formatHomeCoverageCaption,
  formatHomeDateLine,
  formatHomeWeekCaption,
  splitHoursFigure,
} from "./home-glass-header";

describe("formatHomeDateLine", () => {
  it("names the weekday, month and day in sentence case", () => {
    expect(formatHomeDateLine("2026-11-30")).toBe("Monday, Nov 30");
    expect(formatHomeDateLine("2026-12-05")).toBe("Saturday, Dec 5");
  });
});

describe("splitHoursFigure", () => {
  it("keeps the decimal and the h apart from the whole hours", () => {
    expect(splitHoursFigure(32.5)).toEqual({ whole: "32", rest: ".5h" });
    expect(splitHoursFigure(40)).toEqual({ whole: "40", rest: "h" });
    expect(splitHoursFigure(0)).toEqual({ whole: "0", rest: "h" });
  });
});

describe("formatHomeWeekCaption", () => {
  it("counts the shifts before the dates", () => {
    expect(formatHomeWeekCaption(4, "Nov 29 - Dec 5")).toBe("4 shifts · Nov 29 - Dec 5");
    expect(formatHomeWeekCaption(1, "Dec 6 - 12")).toBe("1 shift · Dec 6 - 12");
    expect(formatHomeWeekCaption(0, "Dec 6 - 12")).toBe("Dec 6 - 12");
  });
});

describe("countScheduledShifts", () => {
  function entry(overrides: Partial<MobileScheduleEntry> = {}): MobileScheduleEntry {
    return { absenceTypeId: null, change: null, ...overrides } as unknown as MobileScheduleEntry;
  }

  it("leaves out absences and deleted days, as the hours do", () => {
    expect(
      countScheduledShifts([
        entry(),
        entry(),
        entry({ absenceTypeId: 3 } as Partial<MobileScheduleEntry>),
        entry({ change: { kind: "deleted" } } as unknown as Partial<MobileScheduleEntry>),
      ]),
    ).toBe(2);
  });
});

describe("formatHomeCoverageCaption", () => {
  it("counts the open gaps before the dates", () => {
    expect(formatHomeCoverageCaption(3, "Nov 29 - Dec 5")).toBe("3 staff needed · Nov 29 - Dec 5");
    expect(formatHomeCoverageCaption(1, "Dec 6 - 12")).toBe("1 staff needed · Dec 6 - 12");
    expect(formatHomeCoverageCaption(0, "Dec 6 - 12")).toBe("Every shift staffed · Dec 6 - 12");
  });
});
