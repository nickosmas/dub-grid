import { describe, expect, it } from "vitest";
import { formatAlertTime, groupAlertsByDay } from "./alert-groups";

const at = (y: number, m: number, d: number, h = 12, min = 0) =>
  new Date(y, m - 1, d, h, min).toISOString();

// Saturday, Dec 5 2026, 3:00 PM local.
const SATURDAY = new Date(2026, 11, 5, 15, 0);

function labels(createdAts: string[], now: Date) {
  return groupAlertsByDay(
    createdAts.map((createdAt) => ({ createdAt })),
    now,
  ).map((group) => [group.label, group.items.length]);
}

describe("groupAlertsByDay", () => {
  it("groups by today, yesterday, this week, last week, then month", () => {
    expect(
      labels(
        [
          at(2026, 12, 5, 9),
          at(2026, 12, 5, 0, 0),
          at(2026, 12, 4, 23, 59),
          at(2026, 12, 1),
          at(2026, 11, 29, 0, 0),
          at(2026, 11, 28, 23, 59),
          at(2026, 11, 22),
          at(2026, 11, 21, 23, 59),
          at(2026, 11, 3),
          at(2026, 10, 30),
        ],
        SATURDAY,
      ),
    ).toEqual([
      ["Today", 2],
      ["Yesterday", 1],
      ["Earlier this week", 2],
      ["Last week", 2],
      ["November", 2],
      ["October", 1],
    ]);
  });

  it("keeps yesterday when it falls in last week, on a Sunday", () => {
    const sunday = new Date(2026, 11, 6, 8, 0);
    expect(labels([at(2026, 12, 5, 22), at(2026, 12, 4), at(2026, 11, 28)], sunday)).toEqual([
      ["Yesterday", 1],
      ["Last week", 1],
      ["November", 1],
    ]);
  });

  it("starts this week on Sunday, so Monday has no earlier-this-week days but Sunday", () => {
    const monday = new Date(2026, 11, 7, 8, 0);
    expect(labels([at(2026, 12, 6), at(2026, 12, 5)], monday)).toEqual([
      ["Yesterday", 1],
      ["Last week", 1],
    ]);
  });

  it("names a month in the current month once it is older than last week", () => {
    const late = new Date(2026, 11, 28, 9, 0);
    expect(labels([at(2026, 12, 2)], late)).toEqual([["December", 1]]);
  });

  it("adds the year to a month from another year, across New Year", () => {
    const newYear = new Date(2027, 0, 1, 9, 0);
    expect(labels([at(2026, 12, 31, 18), at(2026, 12, 20), at(2026, 11, 3)], newYear)).toEqual([
      ["Yesterday", 1],
      ["Last week", 1],
      ["November 2026", 1],
    ]);
  });

  it("keeps each group's items in the given order and puts bad dates under Earlier", () => {
    const groups = groupAlertsByDay(
      [
        { id: "a", createdAt: at(2026, 12, 5, 14) },
        { id: "b", createdAt: at(2026, 12, 5, 10) },
        { id: "c", createdAt: "not a date" },
      ],
      SATURDAY,
    );
    expect(groups.map((group) => [group.label, group.items.map((item) => item.id)])).toEqual([
      ["Today", ["a", "b"]],
      ["Earlier", ["c"]],
    ]);
  });

  it("returns no groups for no alerts", () => {
    expect(groupAlertsByDay([], SATURDAY)).toEqual([]);
  });
});

describe("formatAlertTime", () => {
  it("shows the clock today and yesterday", () => {
    expect(formatAlertTime(at(2026, 12, 5, 9, 42), SATURDAY)).toBe("9:42 AM");
    expect(formatAlertTime(at(2026, 12, 5, 0, 5), SATURDAY)).toBe("12:05 AM");
    expect(formatAlertTime(at(2026, 12, 4, 12, 0), SATURDAY)).toBe("12:00 PM");
  });

  it("adds the weekday this week and last week", () => {
    expect(formatAlertTime(at(2026, 11, 30, 7, 58), SATURDAY)).toBe("Mon 7:58 AM");
    expect(formatAlertTime(at(2026, 11, 22, 16, 30), SATURDAY)).toBe("Sun 4:30 PM");
  });

  it("shows the date before last week, with the year only from another year", () => {
    expect(formatAlertTime(at(2026, 11, 12), SATURDAY)).toBe("Nov 12");
    expect(formatAlertTime(at(2025, 12, 31), SATURDAY)).toBe("Dec 31, 2025");
  });

  it("returns nothing for a bad date", () => {
    expect(formatAlertTime("nope", SATURDAY)).toBe("");
  });
});
