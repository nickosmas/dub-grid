import { describe, expect, it } from "vitest";
import { groupPastByPeriod, groupWaitingByPeriod, requestPeriodOf } from "./request-periods";
import type { SectionableRequest } from "./shift-request-sections";

// A Monday.
const TODAY = "2026-12-21";
const titleOf = (date: string, today = TODAY) => requestPeriodOf(date, today).title;

describe("requestPeriodOf", () => {
  it.each([
    ["2026-12-21", "Today, Dec 21"],
    ["2026-12-22", "Tomorrow, Dec 22"],
    ["2026-12-23", "Later this week"],
    ["2026-12-26", "Later this week"],
    ["2026-12-27", "Next week"],
    ["2027-01-02", "Next week"],
    ["2027-01-03", "January 2027"],
    ["2026-12-20", "Yesterday, Dec 20"],
    ["2026-12-19", "Last week"],
    ["2026-12-13", "Last week"],
    ["2026-12-12", "December"],
    ["2026-11-30", "November"],
    ["2025-12-31", "December 2025"],
  ])("puts %s under %s", (date, title) => {
    expect(titleOf(date)).toBe(title);
  });

  it("names the rest of the week behind, and tomorrow before next week", () => {
    expect(titleOf("2026-12-22", "2026-12-24")).toBe("Earlier this week");
    expect(titleOf("2026-12-27", "2026-12-26")).toBe("Tomorrow, Dec 27");
    expect(titleOf("2026-12-19", "2026-12-20")).toBe("Yesterday, Dec 19");
  });
});

const waiting = (id: string, requesterShiftDate: string, targetShiftDate: string | null = null) =>
  ({ id, requesterShiftDate, targetShiftDate }) as SectionableRequest;

describe("groupWaitingByPeriod", () => {
  it("groups by the soonest shift and counts the whole list", () => {
    const rows = [
      waiting("a", "2026-12-21"),
      waiting("b", "2026-12-30", "2026-12-23"),
      waiting("c", "2026-12-25"),
      waiting("d", "2026-12-26"),
    ];
    expect(
      groupWaitingByPeriod(rows.slice(0, 3), rows, TODAY).map((group) => [
        group.title,
        group.count,
        group.items.map((row) => row.id),
      ]),
    ).toEqual([
      ["Today, Dec 21", 1, ["a"]],
      ["Later this week", 3, ["b", "c"]],
    ]);
  });
});

describe("groupPastByPeriod", () => {
  const group = (days: string[], hasMore: boolean, monthCounts?: Record<string, number>) =>
    groupPastByPeriod(days, {
      today: TODAY,
      answeredOn: (day) => day,
      hasMore,
      monthCounts,
    }).map(({ title, count, items }) => [title, count, items.length]);

  it("counts each section once all of it has loaded", () => {
    const days = ["2026-12-21", "2026-12-20", "2026-12-18", "2026-12-14", "2026-12-02"];
    expect(group(days, false)).toEqual([
      ["Today, Dec 21", 1, 1],
      ["Yesterday, Dec 20", 1, 1],
      ["Last week", 2, 2],
      ["December", 1, 1],
    ]);
    expect(group(days, true).at(-1)).toEqual(["December", null, 1]);
  });

  it("uses a whole month's count, never one the recent sections share", () => {
    expect(group(["2026-11-28"], true, { "2026-11": 30 })).toEqual([["November", 30, 1]]);
    expect(group(["2026-12-02"], true, { "2026-12": 30 })).toEqual([["December", null, 1]]);
  });
});
