import { describe, expect, it } from "vitest";
import type { ShiftRecordLookups } from "@/lib/shift-records";
import type { AbsenceType, AssignmentDefinition, ShiftCategory, ShiftMap } from "@/types";
import { hoursByWeek } from "./teamModel";
import { buildDayDetails, describeDayLimit, findHoursIssues } from "./teamDayModel";
import { describeDaySquare } from "./HoursDayCard";

const lookups: ShiftRecordLookups = {
  assignmentById: new Map([
    [1, { id: 1, name: "Day", shiftId: 10, jobId: 100, focusAreaId: 5 } as AssignmentDefinition],
    [2, { id: 2, name: "Eve", shiftId: 11, jobId: null, focusAreaId: 5 } as AssignmentDefinition],
  ]),
  shiftById: new Map([
    [10, { id: 10, name: "Day Shift", startTime: "07:00", endTime: "15:00" } as ShiftCategory],
    [11, { id: 11, name: "Evening Shift", startTime: "15:00", endTime: "23:30" } as ShiftCategory],
  ]),
  jobById: new Map([[100, { name: "Supervisor" }]]),
  focusAreaById: new Map([[5, { name: "Skilled Nursing" }]]),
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

const WEEK = [
  "2026-12-13",
  "2026-12-14",
  "2026-12-15",
  "2026-12-16",
  "2026-12-17",
  "2026-12-18",
  "2026-12-19",
];

describe("buildDayDetails", () => {
  it("spells out each day and the rest before it", () => {
    const details = buildDayDetails(
      "a",
      {
        "a_2026-12-14": cell([2]),
        "a_2026-12-15": cell([1]),
        "a_2026-12-16": cell([], { absenceTypeId: 7 }),
      },
      WEEK,
      lookups,
      null,
    );
    expect(details.get("2026-12-15")).toMatchObject({
      shifts: [{ name: "Day Shift", jobName: "Supervisor", time: "7:00 AM - 3:00 PM" }],
      area: "Skilled Nursing",
      restBefore: 7.5,
      restWords: { ended: "Evening Shift ends 11:30 PM", started: "Day Shift starts 7:00 AM" },
    });
    expect(details.get("2026-12-14")?.restBefore).toBeNull();
    expect(details.get("2026-12-16")).toMatchObject({ shifts: [], absence: "Vacation" });
    expect(details.has("2026-12-17")).toBe(false);
  });

  it("counts rest from a shift that ran past midnight", () => {
    const night = {
      id: 12,
      name: "Night Shift",
      startTime: "23:00",
      endTime: "07:00",
    } as ShiftCategory;
    const withNight: ShiftRecordLookups = {
      ...lookups,
      assignmentById: new Map([
        ...lookups.assignmentById,
        [3, { id: 3, name: "Night", shiftId: 12 } as AssignmentDefinition],
      ]),
      shiftById: new Map([...lookups.shiftById, [12, night]]),
    };
    const details = buildDayDetails(
      "a",
      { "a_2026-12-14": cell([3]), "a_2026-12-15": cell([2]) },
      WEEK,
      withNight,
      null,
    );
    expect(details.get("2026-12-15")?.restBefore).toBe(8);
  });
});

describe("findHoursIssues", () => {
  const daily = (hours: number[]) =>
    Object.fromEntries(WEEK.map((date, i) => [date, hours[i] ?? 0]));

  it("names a broken limit and a short turnaround, worst first", () => {
    const rows = hoursByWeek(
      [
        {
          empId: "a",
          totalHours: 48,
          dailyHours: daily([0, 8, 8, 8, 8, 8, 8]),
          isOvertime: true,
          overtimeHours: 8,
        },
        {
          empId: "b",
          totalHours: 16,
          dailyHours: daily([0, 8, 8]),
          isOvertime: false,
          overtimeHours: 0,
        },
      ],
      WEEK,
    );
    const shifts: ShiftMap = Object.fromEntries(
      WEEK.slice(1).map((date) => [`a_${date}`, cell([1])]),
    );
    shifts["b_2026-12-14"] = cell([2]);
    shifts["b_2026-12-15"] = cell([1]);
    const findings = findHoursIssues(rows, (empId) =>
      buildDayDetails(empId, shifts, WEEK, lookups, null),
    );
    expect(findings).toEqual([
      {
        empId: "a",
        date: "2026-12-19",
        kind: "limit",
        headline: "48h over 6 days, Dec 13 - 19",
        detail: "8h overtime · A 6th day on Sat, Dec 19, Day Shift 7:00 AM - 3:00 PM",
      },
      {
        empId: "b",
        date: "2026-12-15",
        kind: "short-rest",
        headline: "7.5h between shifts before Tue, Dec 15",
        detail: "Evening Shift ends 11:30 PM, Day Shift starts 7:00 AM",
      },
    ]);
    const red = rows[0].weeks[0].daily[6];
    expect(describeDayLimit(red, rows[0].weeks[0])).toBe("A 6th day this week.");
  });
});

describe("describeDaySquare", () => {
  const keys = [
    "2026-12-13",
    "2026-12-14",
    "2026-12-15",
    "2026-12-16",
    "2026-12-17",
    "2026-12-18",
    "2026-12-19",
  ];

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
    expect(describeDaySquare(week.daily[0], week, undefined)).toBe(
      "Sun, Dec 13, Worked, no set hours",
    );
    expect(describeDaySquare(week.daily[5], week, undefined)).toBe(
      "Fri, Dec 18, Worked, no set hours, A 6th day this week.",
    );
  });
});
