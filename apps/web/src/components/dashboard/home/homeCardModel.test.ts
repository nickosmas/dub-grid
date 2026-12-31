import { describe, expect, it } from "vitest";
import {
  formatHomeCardCaption,
  formatHomeShiftCount,
  pickableHomeDate,
  describeHomePeriod,
  describeHomeTeamFigure,
  toHomeDayTile,
  toHomeWaitingMark,
  homeDayTileHint,
  homePeriodStepLabel,
} from "./homeCardModel";
import type { HomeWeekRow } from "./homeWeekRows";

const TODAY = "2026-12-01";

describe("describeHomePeriod", () => {
  it("names this, next and last week", () => {
    expect(describeHomePeriod("week", "2026-11-29", "2026-12-05", TODAY)).toBe("This week");
    expect(describeHomePeriod("week", "2026-12-06", "2026-12-12", TODAY)).toBe("Next week");
    expect(describeHomePeriod("week", "2026-11-22", "2026-11-28", TODAY)).toBe("Last week");
  });

  it("names 2 weeks the same way", () => {
    expect(describeHomePeriod("2weeks", "2026-11-29", "2026-12-12", TODAY)).toBe("These 2 weeks");
    expect(describeHomePeriod("2weeks", "2026-12-13", "2026-12-26", TODAY)).toBe("Next 2 weeks");
    expect(describeHomePeriod("2weeks", "2026-11-15", "2026-11-28", TODAY)).toBe("Last 2 weeks");
  });

  it("falls back to the dates further away", () => {
    expect(describeHomePeriod("week", "2026-12-13", "2026-12-19", TODAY)).toBe("Dec 13 - 19");
    expect(describeHomePeriod("week", "2026-11-15", "2026-11-21", TODAY)).toBe("Nov 15 - 21");
    expect(describeHomePeriod("week", "2027-06-06", "2027-06-12", TODAY)).toBe("Jun 6 - 12, 2027");
  });
});

describe("formatHomeCardCaption", () => {
  it("names the dates beside the count under a title that doesn't", () => {
    expect(formatHomeCardCaption(9, "2weeks", "2026-12-06", "2026-12-19", TODAY)).toBe(
      "9 shifts · Dec 6 - 19",
    );
    expect(formatHomeCardCaption(0, "week", "2026-11-29", "2026-12-05", TODAY)).toBe(
      "No shifts · Nov 29 - Dec 5",
    );
    expect(formatHomeCardCaption(7, "2weeks", "2026-12-20", "2027-01-02", "2026-12-08")).toBe(
      "7 shifts · Dec 20 - Jan 2, 2027",
    );
  });

  it("gives only the count when the title is the dates, and in Month", () => {
    expect(formatHomeCardCaption(5, "week", "2026-12-13", "2026-12-19", TODAY)).toBe("5 shifts");
    expect(formatHomeCardCaption(5, "month", "2026-12-01", "2026-12-31", TODAY)).toBe("5 shifts");
  });
});

describe("toHomeWaitingMark", () => {
  it("keeps who acts next and describes the shift a claimer would get", () => {
    const mark = toHomeWaitingMark(
      {
        requestId: "r1",
        type: "pickup",
        role: "claimer",
        waitingOn: "manager",
        wouldGet: {
          kind: "worked",
          segments: [{ shiftId: 4, jobId: 1, position: 0 }],
          absenceTypeId: null,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: false,
        },
      },
      () => ({ title: "Night Shift", startTime: "23:00", endTime: "07:00" }),
    );
    expect(mark).toEqual({
      type: "pickup",
      role: "claimer",
      waitingOn: "manager",
      wouldGet: { title: "Night Shift", startTime: "23:00", endTime: "07:00" },
    });
  });
});

describe("describeHomeTeamFigure", () => {
  it("shows coverage with the counts behind it", () => {
    expect(
      describeHomeTeamFigure({
        counts: { scheduled: 338, required: 344, short: 8, pct: 98 },
        shortAhead: 6,
        hasRequirements: true,
        canManageCoverage: false,
      }),
    ).toEqual({
      value: "98",
      caption: "338 of 344 staff scheduled",
      short: "6 short",
      setupHref: null,
      label: "Team coverage 98 percent, 338 of 344 staff scheduled, 6 short",
    });
    expect(
      describeHomeTeamFigure({
        counts: { scheduled: 20, required: 20, short: 0, pct: 100 },
        shortAhead: 0,
        hasRequirements: true,
        canManageCoverage: false,
      }).short,
    ).toBe("Every shift staffed");
  });

  it("waits for a publish before measuring", () => {
    expect(
      describeHomeTeamFigure({
        counts: null,
        shortAhead: 0,
        hasRequirements: true,
        canManageCoverage: true,
      }),
    ).toMatchObject({ value: null, caption: "Not published yet", short: null, setupHref: null });
  });

  it("says coverage isn't set up, with a link for someone who can set it up", () => {
    expect(
      describeHomeTeamFigure({
        counts: null,
        shortAhead: 0,
        hasRequirements: false,
        canManageCoverage: true,
      }),
    ).toEqual({
      value: null,
      caption: "Not set up",
      short: null,
      setupHref: "/settings?section=schedule-coverage",
      label: "Team coverage is not set up",
    });
    expect(
      describeHomeTeamFigure({
        counts: null,
        shortAhead: 0,
        hasRequirements: false,
        canManageCoverage: false,
      }).setupHref,
    ).toBeNull();
  });
});

describe("toHomeDayTile", () => {
  const row = (overrides: Partial<HomeWeekRow>): HomeWeekRow => ({
    key: "r",
    head: "TUE 1",
    weekday: "TUE",
    day: "1",
    dateKeys: ["2026-12-01"],
    isPast: false,
    isToday: false,
    lines: [{ kind: "shift", title: "Day Shift", time: "7:00 AM - 3:00 PM", struck: false }],
    tags: [],
    hasNote: false,
    claimOutline: false,
    ...overrides,
  });

  it("names the day and its first line", () => {
    expect(toHomeDayTile(row({ isToday: true }))).toMatchObject({
      dateKey: "2026-12-01",
      head: "TUE 1",
      title: "Day Shift",
      wide: false,
      isToday: true,
    });
  });

  it("counts a second shift and widens a run", () => {
    expect(
      toHomeDayTile(
        row({
          lines: [
            { kind: "shift", title: "Day Shift", time: "", struck: false },
            { kind: "shift", title: "Evening Shift", time: "", struck: false },
          ],
        }),
      ).title,
    ).toBe("Day Shift +1");
    const run = toHomeDayTile(
      row({
        head: "WED 2 - FRI 4",
        dateKeys: ["2026-12-02", "2026-12-03", "2026-12-04"],
        lines: [{ kind: "absence", title: "Vacation ×3", time: null }],
      }),
    );
    expect(run).toMatchObject({ wide: true, title: "Vacation ×3", dateKey: "2026-12-02" });
  });

  it("keeps one dot per tag tone and the note dot", () => {
    const tile = toHomeDayTile(
      row({
        tags: [
          { label: "Changed", tone: "amber" },
          { label: "Swap waiting", tone: "amber" },
          { label: "New", tone: "green" },
        ],
        hasNote: true,
      }),
    );
    expect(tile.dots).toEqual(["amber", "green"]);
    expect(tile.hasNote).toBe(true);
  });
});

describe("describeHomePeriod in Month", () => {
  it("names this, next and last month, else the month and year", () => {
    expect(describeHomePeriod("month", "2026-12-01", "2026-12-31", "2026-12-02")).toBe(
      "This month",
    );
    expect(describeHomePeriod("month", "2027-01-01", "2027-01-31", "2026-12-02")).toBe(
      "Next month",
    );
    expect(describeHomePeriod("month", "2026-11-01", "2026-11-30", "2026-12-02")).toBe(
      "Last month",
    );
    expect(describeHomePeriod("month", "2027-03-01", "2027-03-31", "2026-12-02")).toBe(
      "March 2027",
    );
  });
});

describe("pickableHomeDate", () => {
  it("picks the row's own day, past days included", () => {
    expect(pickableHomeDate(["2026-12-01"], "2026-12-02")).toBe("2026-12-01");
    expect(pickableHomeDate(["2026-11-28", "2026-11-29"], "2026-12-02")).toBe("2026-11-28");
    expect(pickableHomeDate(["2026-12-02"], "2026-12-02")).toBe("2026-12-02");
    expect(pickableHomeDate(["2026-12-05"], "2026-12-02")).toBe("2026-12-05");
  });

  it("picks the first day from today on in a run that started before it", () => {
    expect(
      pickableHomeDate(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"], "2026-12-02"),
    ).toBe("2026-12-02");
  });
});

describe("formatHomeShiftCount", () => {
  it("counts the period's shifts", () => {
    expect(formatHomeShiftCount(0)).toBe("No shifts");
    expect(formatHomeShiftCount(1)).toBe("1 shift");
    expect(formatHomeShiftCount(4)).toBe("4 shifts");
  });
});

describe("homePeriodStepLabel", () => {
  it("names the span the arrow moves by", () => {
    expect(homePeriodStepLabel("2weeks", "previous")).toBe("Previous 2 weeks");
    expect(homePeriodStepLabel("month", "next")).toBe("Next month");
    expect(homePeriodStepLabel("week", "next")).toBe("Next week");
  });
});

describe("homeDayTileHint", () => {
  it("spells out every shift, the tags its dots stand for and its notes", () => {
    const row: HomeWeekRow = {
      key: "2026-12-14",
      head: "MON 14",
      weekday: "MON",
      day: "14",
      dateKeys: ["2026-12-14"],
      isPast: false,
      isToday: false,
      lines: [
        {
          kind: "shift",
          title: "Day Shift",
          time: "7:00 AM - 3:00 PM",
          job: { name: "Caregiver", tone: null },
          detail: "Memory Care",
          struck: false,
          result: { kind: "taken", title: "Picked up" },
        },
        { kind: "shift", title: "Evening Shift", time: "3:00 PM - 11:00 PM", struck: true },
      ],
      tags: [{ label: "Swap waiting", tone: "amber" }],
      hasNote: true,
      noteCount: 2,
      claimOutline: false,
    };
    expect(homeDayTileHint(row)).toEqual([
      "Day Shift, 7:00 AM - 3:00 PM, Caregiver, Memory Care, Picked up",
      "Evening Shift (removed), 3:00 PM - 11:00 PM",
      "Swap waiting",
      "2 schedule notes",
    ]);
  });
});
