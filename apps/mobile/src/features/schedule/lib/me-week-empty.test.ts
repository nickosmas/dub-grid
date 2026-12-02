import { describe, expect, it } from "vitest";
import { getMeWeekEmptyCopy } from "./me-week-empty";

const WEEK = [
  "2026-11-08",
  "2026-11-09",
  "2026-11-10",
  "2026-11-11",
  "2026-11-12",
  "2026-11-13",
  "2026-11-14",
];

describe("getMeWeekEmptyCopy", () => {
  it("speaks of this week while today is in it", () => {
    expect(
      getMeWeekEmptyCopy({ weekDates: WEEK, today: "2026-11-10", hasWeekItems: false }),
    ).toEqual({
      scene: "me-week-empty",
      title: "Nothing scheduled for you this week",
      body: "Your shifts show here once they're published.",
      todayIndex: 2,
    });
    expect(
      getMeWeekEmptyCopy({ weekDates: WEEK, today: "2026-11-10", hasWeekItems: true }),
    ).toMatchObject({
      scene: "me-week-done",
      title: "Nothing more this week",
      todayIndex: 2,
    });
  });

  it("says a past week had no shifts, with nothing to wait for", () => {
    const copy = getMeWeekEmptyCopy({ weekDates: WEEK, today: "2026-12-01", hasWeekItems: false });
    expect(copy).toEqual({
      scene: "me-week-empty",
      title: "You had no shifts that week",
      todayIndex: -1,
    });
  });

  it("checks off every day of a past week that had shifts", () => {
    expect(
      getMeWeekEmptyCopy({ weekDates: WEEK, today: "2026-11-15", hasWeekItems: true }),
    ).toEqual({
      scene: "me-week-done",
      title: "That week is done",
      todayIndex: 7,
    });
  });

  it("says a later week isn't scheduled yet", () => {
    expect(
      getMeWeekEmptyCopy({ weekDates: WEEK, today: "2026-11-07", hasWeekItems: false }),
    ).toEqual({
      scene: "me-week-empty",
      title: "Nothing scheduled for you yet",
      body: "Your shifts for that week show here once they're published.",
      todayIndex: -1,
    });
  });
});
