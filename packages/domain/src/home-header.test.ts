import { describe, expect, it } from "vitest";
import {
  formatHomeCoverageCaption,
  formatHomeDateLine,
  formatHomeWeekCaption,
  getHomeGreeting,
  splitHoursFigure,
} from "./home-header";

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
  it("names the weekday, month and day", () => {
    expect(formatHomeDateLine("2026-11-30")).toBe("Monday, Nov 30");
    expect(formatHomeDateLine("2026-12-05")).toBe("Saturday, Dec 5");
  });

  it("spells the month out when asked", () => {
    expect(formatHomeDateLine("2026-12-01", "long")).toBe("Tuesday, December 1");
  });
});

describe("splitHoursFigure", () => {
  it("keeps the decimal and the h apart from the whole hours", () => {
    expect(splitHoursFigure(32.5)).toEqual({ whole: "32", rest: ".5h" });
    expect(splitHoursFigure(40)).toEqual({ whole: "40", rest: "h" });
    expect(splitHoursFigure(0)).toEqual({ whole: "0", rest: "h" });
    expect(splitHoursFigure(-2)).toEqual({ whole: "0", rest: "h" });
  });
});

describe("formatHomeWeekCaption", () => {
  it("counts the shifts before the dates", () => {
    expect(formatHomeWeekCaption(4, "Nov 29 - Dec 5")).toBe("4 shifts · Nov 29 - Dec 5");
    expect(formatHomeWeekCaption(1, "Dec 6 - 12")).toBe("1 shift · Dec 6 - 12");
    expect(formatHomeWeekCaption(0, "Dec 6 - 12")).toBe("Nothing scheduled · Dec 6 - 12");
  });
});

describe("formatHomeCoverageCaption", () => {
  it("counts the open gaps before the dates", () => {
    expect(formatHomeCoverageCaption(3, "Nov 29 - Dec 5")).toBe("3 open gaps · Nov 29 - Dec 5");
    expect(formatHomeCoverageCaption(1, "Dec 6 - 12")).toBe("1 open gap · Dec 6 - 12");
  });
});
