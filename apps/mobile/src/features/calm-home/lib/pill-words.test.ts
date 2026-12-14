import { describe, expect, it } from "vitest";
import { NEXT_SHIFT_LABEL, calmPillWords, daysBetween, isCalmPillWeek } from "./pill-words";

const TODAY = "2026-12-10"; // a Thursday
const next = (date: string, when: string) => ({ label: NEXT_SHIFT_LABEL, date, when });
const dealt = (date: string, when: string) =>
  [0, 1, 2].map((deal) => calmPillWords(next(date, when), TODAY, deal));

describe("calmPillWords", () => {
  it("says tomorrow once", () => {
    expect(dealt("2026-12-11", "Tomorrow, 7:00 AM")).toEqual([
      { label: "See you tomorrow", detail: "7:00 AM" },
      { label: "Up next", detail: "Tomorrow, 7:00 AM" },
      { label: "Coming up", detail: "Tomorrow, 7:00 AM" },
    ]);
  });

  it("names the day this week beside the time", () => {
    expect(dealt("2026-12-12", "Saturday, 7:00 AM")).toEqual([
      { label: "Coming up", detail: "Saturday, 7:00 AM" },
      { label: "Up next", detail: "Saturday, 7:00 AM" },
      { label: "Next on your schedule", detail: "Saturday, 7:00 AM" },
    ]);
  });

  it("names the date a week or more away", () => {
    expect(dealt("2026-12-18", "Fri, Dec 18, 7:00 AM")).toEqual([
      { label: "Up next", detail: "Fri, Dec 18, 7:00 AM" },
      { label: "Coming up", detail: "Fri, Dec 18, 7:00 AM" },
      { label: "Next on your schedule", detail: "Fri, Dec 18, 7:00 AM" },
    ]);
  });

  it("never says back", () => {
    for (const date of ["2026-12-11", "2026-12-13", "2026-12-25"]) {
      for (let deal = 0; deal < 6; deal += 1) {
        expect(calmPillWords(next(date, "Friday, 7:00 AM"), TODAY, deal).label).not.toMatch(
          /back/i,
        );
      }
    }
  });

  it("deals the next label each time Home opens and wraps around", () => {
    const words = dealt("2026-12-12", "Saturday, 7:00 AM");
    expect(calmPillWords(next("2026-12-12", "Saturday, 7:00 AM"), TODAY, 3)).toEqual(words[0]);
    expect(calmPillWords(next("2026-12-12", "Saturday, 7:00 AM"), TODAY, 99_997)).toEqual(words[1]);
  });

  it("leaves no time for a shift with no set hours when the label names the day", () => {
    expect(calmPillWords(next("2026-12-11", "Tomorrow"), TODAY, 0)).toEqual({
      label: "See you tomorrow",
      detail: null,
    });
  });

  it("keeps Your shift while arriving late", () => {
    expect(
      calmPillWords({ label: "Your shift", date: TODAY, when: "Today, 11:00 AM" }, TODAY, 3),
    ).toEqual({ label: "Your shift", detail: "Today, 11:00 AM" });
  });

  it("counts days across a month and a year", () => {
    expect(daysBetween("2026-12-31", "2027-01-08")).toBe(8);
  });
});

describe("isCalmPillWeek", () => {
  const week = (startDate: string, endDate: string) => ({ startDate, endDate });
  it("offers the pill on the week holding today, its first and last days included", () => {
    expect(isCalmPillWeek(week("2026-12-06", "2026-12-12"), TODAY)).toBe(true);
    expect(isCalmPillWeek(week("2026-12-06", "2026-12-12"), "2026-12-06")).toBe(true);
    expect(isCalmPillWeek(week("2026-12-06", "2026-12-12"), "2026-12-12")).toBe(true);
  });
  it("leaves it off a past week", () => {
    expect(isCalmPillWeek(week("2026-11-29", "2026-12-05"), TODAY)).toBe(false);
  });
  it("leaves it off a later week", () => {
    expect(isCalmPillWeek(week("2026-12-13", "2026-12-19"), TODAY)).toBe(false);
    expect(isCalmPillWeek(week("2026-12-27", "2027-01-02"), TODAY)).toBe(false);
  });
});
