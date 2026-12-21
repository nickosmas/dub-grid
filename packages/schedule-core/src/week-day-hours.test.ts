import { describe, expect, it } from "vitest";
import { hoursShade, weekDayLimits } from "./week-day-hours";

describe("weekDayLimits", () => {
  it("marks nothing in a week inside both limits", () => {
    expect(weekDayLimits([0, 8, 8, 8, 8, 8, 0])).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it("marks the sixth day worked and every one after it", () => {
    expect(weekDayLimits([4, 4, 4, 4, 4, 4, 4])).toEqual([
      null,
      null,
      null,
      null,
      null,
      "extra-day",
      "extra-day",
    ]);
  });

  it("marks the day that passes 40 hours, then each day past it", () => {
    expect(weekDayLimits([12, 12, 12, 0, 8, 4, null])).toEqual([
      null,
      null,
      null,
      null,
      "passes-hours",
      "past-hours",
      null,
    ]);
  });

  it("does not mark the day that lands on exactly 40", () => {
    expect(weekDayLimits([10, 10, 10, 10, 2])).toEqual([null, null, null, null, "past-hours"]);
  });

  it("names a sixth day over the hours it carries", () => {
    expect(weekDayLimits([8, 8, 8, 8, 8, 8])[5]).toBe("extra-day");
  });
});

describe("weekDayLimits with days worked", () => {
  it("counts a worked day with no set hours as a day", () => {
    const worked = [true, true, true, true, true, true, true];
    expect(weekDayLimits([0, 0, 8, 8, 0, 0, 8], worked)).toEqual([
      null,
      null,
      null,
      null,
      null,
      "extra-day",
      "extra-day",
    ]);
  });

  it("leaves a day off unmarked even with hours elsewhere", () => {
    const worked = [false, false, true, true, false, false, true];
    expect(weekDayLimits([0, 0, 8, 8, 0, 0, 8], worked)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("hoursShade", () => {
  it("darkens with the length of the day", () => {
    expect([2, 4, 4.5, 8, 9, 10, 10.5, 12].map(hoursShade)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });
});
