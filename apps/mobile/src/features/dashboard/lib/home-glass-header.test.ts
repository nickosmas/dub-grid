import { describe, expect, it } from "vitest";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  countScheduledShifts,
  formatHomeCoverageCaption,
  formatHomeDateLine,
  formatHomeWeekCaption,
  getHomeGreeting,
  splitHoursFigure,
} from "./home-glass-header";

describe("getHomeGreeting", () => {
  it("follows the time of day", () => {
    expect(getHomeGreeting(0)).toBe("Good morning,");
    expect(getHomeGreeting(11)).toBe("Good morning,");
    expect(getHomeGreeting(12)).toBe("Good afternoon,");
    expect(getHomeGreeting(17)).toBe("Good afternoon,");
    expect(getHomeGreeting(18)).toBe("Good evening,");
    expect(getHomeGreeting(23)).toBe("Good evening,");
  });
});

describe("formatHomeDateLine", () => {
  it("names the weekday, month and day in capitals", () => {
    expect(formatHomeDateLine("2026-11-30")).toBe("MONDAY, NOV 30");
    expect(formatHomeDateLine("2026-12-05")).toBe("SATURDAY, DEC 5");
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
    expect(formatHomeWeekCaption(4, "Nov 29 - Dec 5")).toBe("4 SHIFTS · NOV 29 - DEC 5");
    expect(formatHomeWeekCaption(1, "Dec 6 - 12")).toBe("1 SHIFT · DEC 6 - 12");
    expect(formatHomeWeekCaption(0, "Dec 6 - 12")).toBe("NOTHING SCHEDULED · DEC 6 - 12");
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
    expect(formatHomeCoverageCaption(3, "Nov 29 - Dec 5")).toBe("3 OPEN GAPS · NOV 29 - DEC 5");
    expect(formatHomeCoverageCaption(1, "Dec 6 - 12")).toBe("1 OPEN GAP · DEC 6 - 12");
  });
});
