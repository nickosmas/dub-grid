import { describe, expect, it } from "vitest";
import {
  formatSplitDayTitle,
  formatWeekdayDayTitle,
  getWeekHeading,
  todayLies,
  todayLiesFromMonth,
} from "./week-range-label";

describe("getWeekHeading", () => {
  const week = (startDate: string, endDate: string) => ({ startDate, endDate });

  it("names the weeks around today with their dates under the name", () => {
    expect(getWeekHeading(week("2026-11-15", "2026-11-21"), "2026-11-21")).toEqual({
      title: "This week",
      dates: "Nov 15 - 21",
      isThisWeek: true,
    });
    expect(getWeekHeading(week("2026-11-22", "2026-11-28"), "2026-11-21").title).toBe("Next week");
    expect(getWeekHeading(week("2026-11-08", "2026-11-14"), "2026-11-21").title).toBe("Last week");
  });

  it("names a week further out by its distance, with its dates under it", () => {
    expect(getWeekHeading(week("2026-11-29", "2026-12-05"), "2026-11-21")).toEqual({
      title: "In 2 weeks",
      dates: "Nov 29 - Dec 5",
      isThisWeek: false,
    });
    expect(getWeekHeading(week("2026-10-25", "2026-10-31"), "2026-11-21").title).toBe(
      "3 weeks ago",
    );
  });

  it("adds the year to the dates once the week leaves this year", () => {
    expect(getWeekHeading(week("2026-12-27", "2027-01-02"), "2026-11-21").dates).toBe(
      "Dec 27 - Jan 2, 2027",
    );
    expect(getWeekHeading(week("2027-01-03", "2027-01-09"), "2026-11-21").dates).toBe(
      "Jan 3 - 9, 2027",
    );
  });
});

describe("todayLies", () => {
  it("lies ahead of a past week and behind a future one", () => {
    expect(todayLies("2026-12-13", "2026-12-23")).toBe("ahead");
    expect(todayLies("2026-12-27", "2026-12-23")).toBe("behind");
  });

  it("goes by the month on screen, and by the chosen day within this month", () => {
    expect(todayLiesFromMonth("2026-11-01", "2026-12-28", "2026-12-23")).toBe("ahead");
    expect(todayLiesFromMonth("2027-01-01", "2026-12-10", "2026-12-23")).toBe("behind");
    expect(todayLiesFromMonth("2026-12-01", "2026-12-10", "2026-12-23")).toBe("ahead");
    expect(todayLiesFromMonth("2026-12-01", "2026-12-28", "2026-12-23")).toBe("behind");
  });
});

describe("formatSplitDayTitle", () => {
  it("calls today Today", () => {
    expect(formatSplitDayTitle("2026-11-22", "2026-11-22")).toBe("Today");
  });

  it("names any other day by its weekday and date", () => {
    expect(formatSplitDayTitle("2026-11-25", "2026-11-22")).toBe("Wednesday 25");
  });
});

describe("formatWeekdayDayTitle", () => {
  it("names the weekday and the day, leaving the month to the calendar beside it", () => {
    expect(formatWeekdayDayTitle("2026-11-22")).toBe("Sunday, 22");
    expect(formatWeekdayDayTitle("2026-10-05")).toBe("Monday, 5");
  });
});
