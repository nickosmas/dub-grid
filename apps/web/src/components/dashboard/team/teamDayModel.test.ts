import { describe, expect, it } from "vitest";
import type { ShiftRecordLookups } from "@/lib/shift-records";
import type {
  AbsenceType,
  AssignmentDefinition,
  FocusArea,
  JobDefinition,
  ShiftCategory,
  ShiftMap,
} from "@/types";
import { hoursByWeek } from "./teamModel";
import {
  buildDayDetails,
  describeDayLimit,
  describeRestLine,
  describeStretchLine,
  findHoursIssues,
} from "./teamDayModel";
import { describeDaySquare } from "./HoursDayCard";

// Calm Haven's shifts: Day 7:00 AM - 3:30 PM, Evening 3:30 PM - 12:00 AM, Night 12:00 AM - 8:00 AM.
const DAY = 1;
const EVENING = 2;
const NIGHT = 3;
const lookups: ShiftRecordLookups = {
  assignmentById: new Map([
    [
      DAY,
      { id: DAY, name: "Day", shiftId: 10, jobId: 100, focusAreaId: 5 } as AssignmentDefinition,
    ],
    [
      EVENING,
      {
        id: EVENING,
        name: "Eve",
        shiftId: 11,
        jobId: null,
        focusAreaId: 5,
      } as AssignmentDefinition,
    ],
    [
      NIGHT,
      {
        id: NIGHT,
        name: "Night",
        shiftId: 12,
        jobId: null,
        focusAreaId: 5,
      } as AssignmentDefinition,
    ],
  ]),
  shiftById: new Map([
    [10, { id: 10, name: "Day Shift", startTime: "07:00", endTime: "15:30" } as ShiftCategory],
    [11, { id: 11, name: "Evening Shift", startTime: "15:30", endTime: "00:00" } as ShiftCategory],
    [12, { id: 12, name: "Night Shift", startTime: "00:00", endTime: "08:00" } as ShiftCategory],
  ]),
  jobById: new Map([[100, { id: 100, name: "Supervisor" } as JobDefinition]]),
  focusAreaById: new Map([[5, { id: 5, name: "Skilled Nursing" } as FocusArea]]),
  absenceById: new Map([[7, { id: 7, name: "Vacation", label: "V" } as AbsenceType]]),
};

function cell(ids: number[], overrides: Partial<ShiftMap[string]> = {}): ShiftMap[string] {
  return {
    assignmentIds: ids,
    publishedAssignmentDefinitionIds: ids,
    isDraft: false,
    isDelete: false,
    draftKind: null,
    ...overrides,
  } as ShiftMap[string];
}

function dates(from: string, count: number): string[] {
  const [y, m, d] = from.split("-").map(Number);
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10),
  );
}

// Sun, Dec 13 to Sat, Dec 26: two weeks.
const PERIOD = dates("2026-12-13", 14);
const TODAY = "2026-12-18";

function issues(shifts: ShiftMap, empIds: string[], today = TODAY) {
  const detailsOf = (empId: string) => buildDayDetails(empId, shifts, PERIOD, lookups, null);
  const rows = hoursByWeek(
    empIds.map((empId) => {
      const details = detailsOf(empId);
      const dailyHours: Record<string, number> = {};
      for (const date of PERIOD) {
        if (details.get(date)?.shifts.length) {
          dailyHours[date] = shifts[`${empId}_${date}`].assignmentIds.length === 2 ? 17 : 8.5;
        }
      }
      return { empId, totalHours: 0, dailyHours, isOvertime: false, overtimeHours: 0 };
    }),
    PERIOD,
  );
  return { findings: findHoursIssues(rows, detailsOf, today), rows, detailsOf };
}

describe("buildDayDetails", () => {
  it("spells out each day and the time off since the day before", () => {
    const details = buildDayDetails(
      "a",
      {
        "a_2026-12-21": cell([EVENING]),
        "a_2026-12-22": cell([DAY]),
        "a_2026-12-23": cell([], { absenceTypeId: 7 }),
      },
      PERIOD,
      lookups,
      null,
    );
    expect(details.get("2026-12-22")).toMatchObject({
      shifts: [{ name: "Day Shift", jobName: "Supervisor", time: "7:00 AM - 3:30 PM" }],
      area: "Skilled Nursing",
      rest: {
        hours: 7,
        fromDate: "2026-12-21",
        fromName: "Evening Shift",
        off: "12:00 AM",
        until: "7:00 AM",
        name: "Day Shift",
      },
      stretch: null,
    });
    expect(details.get("2026-12-21")?.rest).toBeNull();
    expect(details.get("2026-12-23")).toMatchObject({ shifts: [], absence: "Vacation" });
    expect(describeRestLine(details.get("2026-12-22"))).toBe(
      "7 hours off since Mon Evening Shift, under 10",
    );
  });

  it("joins shifts with no break into one stretch, across midnight or in one day", () => {
    const details = buildDayDetails(
      "a",
      {
        "a_2026-12-20": cell([EVENING]),
        "a_2026-12-21": cell([NIGHT]),
        "a_2026-12-24": cell([DAY, EVENING]),
      },
      PERIOD,
      lookups,
      null,
    );
    expect(details.get("2026-12-21")).toMatchObject({
      rest: null,
      stretch: {
        hours: 16.5,
        parts: [
          { date: "2026-12-20", name: "Evening Shift" },
          { date: "2026-12-21", name: "Night Shift" },
        ],
        start: "3:30 PM",
        end: "8:00 AM",
      },
    });
    expect(describeStretchLine(details.get("2026-12-21"))).toBe(
      "Straight on from Sun Evening Shift: 16.5 hours, no break",
    );
    expect(describeStretchLine(details.get("2026-12-24"))).toBe(
      "Straight on from Day Shift: 17 hours, no break",
    );
    expect(details.get("2026-12-20")?.stretch).toBeNull();
  });

  it("leaves two short shifts back to back alone", () => {
    const short: ShiftRecordLookups = {
      ...lookups,
      shiftById: new Map([
        ...lookups.shiftById,
        [10, { id: 10, name: "Day Shift", startTime: "08:00", endTime: "12:00" } as ShiftCategory],
        [
          11,
          { id: 11, name: "Evening Shift", startTime: "12:00", endTime: "16:00" } as ShiftCategory,
        ],
      ]),
    };
    const details = buildDayDetails(
      "a",
      { "a_2026-12-21": cell([DAY, EVENING]) },
      PERIOD,
      short,
      null,
    );
    expect(details.get("2026-12-21")?.stretch).toBeNull();
  });
});

describe("findHoursIssues", () => {
  it("reads the three rows from the screenshot as they should: a double, and nothing past", () => {
    const { findings } = issues(
      {
        "k_2026-12-20": cell([EVENING]),
        "k_2026-12-21": cell([NIGHT]),
        "d_2026-12-14": cell([EVENING]),
        "d_2026-12-15": cell([DAY]),
      },
      ["k", "d"],
    );
    expect(findings).toEqual([
      {
        empId: "k",
        date: "2026-12-21",
        kind: "stretch",
        headline: "16.5 hours straight",
        detail: "Sun, Dec 20 Evening Shift, then Mon Night Shift · 3:30 PM - 8:00 AM, no break",
      },
    ]);
  });

  it("names a short rest by both days and the time off", () => {
    const { findings } = issues({ "d_2026-12-21": cell([EVENING]), "d_2026-12-22": cell([DAY]) }, [
      "d",
    ]);
    expect(findings).toEqual([
      {
        empId: "d",
        date: "2026-12-22",
        kind: "short-rest",
        headline: "7 hours off between shifts",
        detail: "Mon, Dec 21 Evening Shift, then Tue Day Shift · Off 12:00 AM - 7:00 AM",
      },
    ]);
  });

  it("names a week past 40 hours, past 5 days, or both, from the first red day ahead", () => {
    const shifts: ShiftMap = {};
    for (const date of dates("2026-12-20", 5)) shifts[`t_${date}`] = cell([DAY]);
    for (const date of dates("2026-12-21", 6)) shifts[`h_${date}`] = cell([DAY]);
    const { findings } = issues(shifts, ["t", "h"]);
    expect(findings).toEqual([
      {
        empId: "t",
        date: "2026-12-24",
        kind: "week",
        headline: "42.5 hours in a week",
        detail: "Dec 20 - 26 · 2.5 hours overtime, from Thu, Dec 24",
      },
      {
        empId: "h",
        date: "2026-12-25",
        kind: "week",
        headline: "51 hours over 6 days",
        detail: "Dec 20 - 26 · 11 hours overtime, from Fri, Dec 25 · 6th day: Sat, Dec 26",
      },
    ]);
  });

  it("names days in a row across weeks once, and a run inside one week only as the week", () => {
    const shifts: ShiftMap = {};
    for (const date of dates("2026-12-16", 6)) shifts[`c_${date}`] = cell([DAY]);
    const { findings, detailsOf } = issues(shifts, ["c"]);
    expect(findings).toEqual([
      {
        empId: "c",
        date: "2026-12-21",
        kind: "row",
        headline: "6 days in a row",
        detail: "Wed, Dec 16 - Mon, Dec 21 · 6th day: Mon, Dec 21, Day Shift",
      },
    ]);
    expect(detailsOf("c").get("2026-12-21")?.rowLimit).toMatchObject({ position: 6, days: 6 });
    expect(detailsOf("c").get("2026-12-20")?.rowLimit).toBeNull();
  });

  it("shows nothing for a period that has passed, and puts the soonest first", () => {
    const shifts: ShiftMap = {
      "a_2026-12-24": cell([EVENING]),
      "a_2026-12-25": cell([DAY]),
      "b_2026-12-20": cell([EVENING]),
      "b_2026-12-21": cell([NIGHT]),
    };
    expect(issues(shifts, ["a", "b"], "2026-12-27").findings).toEqual([]);
    expect(issues(shifts, ["a", "b"]).findings.map((finding) => finding.date)).toEqual([
      "2026-12-21",
      "2026-12-25",
    ]);
  });

  it("says why a red day is red in the day card", () => {
    const shifts: ShiftMap = {};
    for (const date of dates("2026-12-20", 6)) shifts[`h_${date}`] = cell([DAY]);
    const { rows } = issues(shifts, ["h"]);
    const week = rows[0].weeks[1];
    expect(week.daily.map((day) => describeDayLimit(day)).filter(Boolean)).toEqual([
      "Overtime from here: 42.5 hours so far this week, 2.5 of them overtime",
      "6th day this week",
    ]);
  });
});

describe("describeDaySquare", () => {
  const keys = dates("2026-12-13", 7);

  it("reads a shiftless day as worked with no set hours, and a sixth day as red", () => {
    const [row] = hoursByWeek(
      [
        {
          empId: "bev",
          totalHours: 24,
          dailyHours: { "2026-12-15": 8, "2026-12-16": 8, "2026-12-19": 8 },
          workedDates: keys,
          isOvertime: false,
          overtimeHours: 0,
        },
      ],
      keys,
    );
    const [week] = row.weeks;
    expect(describeDaySquare(week.daily[0], undefined)).toBe("Sun, Dec 13, Worked, no set hours");
    expect(describeDaySquare(week.daily[5], undefined)).toBe(
      "Fri, Dec 18, Worked, no set hours, 6th day this week",
    );
  });
});
