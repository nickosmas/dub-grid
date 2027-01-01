import { describe, expect, it } from "vitest";
import {
  buildPersonStatCards,
  currentMonthRange,
  describeDaysAway,
  formatStatDates,
  personStatCardsRange,
} from "./person-stat-cards";
import type { ShiftRecordLookups } from "./shift-records";
import type {
  AbsenceType,
  AssignmentDefinition,
  FocusArea,
  JobDefinition,
  ShiftCategory,
  ShiftMap,
} from "@/types";

const shift = (id: number, name: string, startTime: string | null, endTime: string | null) =>
  ({ id, name, startTime, endTime, focusAreaId: 5 }) as ShiftCategory;
const assignment = (id: number, shiftId: number, jobId: number | null = null) =>
  ({ id, label: "", name: "", shiftId, categoryId: shiftId, jobId }) as AssignmentDefinition;
const byId = <T extends { id: number }>(items: T[]) =>
  new Map(items.map((item) => [item.id, item]));

const lookups: ShiftRecordLookups = {
  shiftById: byId([
    shift(10, "Day Shift", "07:00", "15:00"),
    shift(20, "Evening Shift", "15:00", "23:00"),
    shift(30, "Office", null, null),
    shift(40, "Night Shift", "23:00", "07:00"),
    shift(50, "Float", "08:00", "12:00"),
    shift(60, "Transport", "08:00", "12:00"),
  ]),
  assignmentById: byId([
    assignment(1, 10, 7),
    assignment(2, 20, 8),
    assignment(3, 30),
    assignment(4, 40),
    assignment(5, 50),
    assignment(6, 60),
  ]),
  jobById: byId([
    { id: 7, name: "Supervisor" } as JobDefinition,
    { id: 8, name: "evening shift" } as JobDefinition,
  ]),
  focusAreaById: byId([{ id: 5, name: "Skilled Nursing" } as FocusArea]),
  absenceById: byId([
    { id: 90, name: "Off", label: "O" } as AbsenceType,
    { id: 91, name: "Sick", label: "S" } as AbsenceType,
    { id: 92, name: "Vacation", label: "V" } as AbsenceType,
  ]),
};

const works = (...assignmentIds: number[]) =>
  ({
    assignmentIds,
    isDelete: false,
    publishedAssignmentDefinitionIds: assignmentIds,
  }) as unknown as ShiftMap[string];
const absent = (absenceTypeId: number) =>
  ({ assignmentIds: [], absenceTypeId, isDelete: false }) as unknown as ShiftMap[string];

const person = { id: "emp", status: "active", statusChangedAt: null };

function build(
  days: Record<string, ShiftMap[string]>,
  overrides: Partial<Parameters<typeof buildPersonStatCards>[0]> = {},
) {
  return buildPersonStatCards({
    person,
    shifts: Object.fromEntries(
      Object.entries(days).map(([date, entry]) => [`emp_${date}`, entry]),
    ) as ShiftMap,
    today: "2026-12-10",
    nowMinutes: 12 * 60,
    lookups,
    dayOffAbsenceTypeId: 90,
    timeZone: "America/New_York",
    ...overrides,
  });
}

describe("the days the cards read", () => {
  it("covers the whole month, leap days included, and 90 days ahead", () => {
    expect(currentMonthRange("2028-02-10")).toEqual({
      startDate: "2028-02-01",
      endDate: "2028-02-29",
    });
    expect(personStatCardsRange("2026-12-10")).toEqual({
      startDate: "2026-12-01",
      endDate: "2027-03-10",
    });
  });
});

describe("next shift", () => {
  it("says the day, how far off it is and everything about the shift", () => {
    expect(build({ "2026-12-12": works(1) }).nextShift).toEqual({
      date: "2026-12-12",
      daysAway: 2,
      shiftName: "Day Shift",
      jobName: "Supervisor",
      focusAreaName: "Skilled Nursing",
      time: "7:00 AM - 3:00 PM",
      hours: 8,
      isDraft: false,
    });
  });

  it("steps over a shift that has started to the day's second one", () => {
    const next = build({ "2026-12-10": works(1, 2) }).nextShift;
    expect(next).toMatchObject({ daysAway: 0, shiftName: "Evening Shift", jobName: null });
    expect(build({ "2026-12-10": works(1, 2) }, { nowMinutes: 16 * 60 }).nextShift).toBeNull();
  });

  it("counts a shift with no set hours only before its day", () => {
    expect(build({ "2026-12-10": works(3) }).nextShift).toBeNull();
    expect(build({ "2026-12-11": works(3) }).nextShift).toMatchObject({
      shiftName: "Office",
      time: null,
      hours: 0,
    });
  });

  it("leaves out absences, past days and shifts being removed", () => {
    expect(
      build({
        "2026-12-09": works(1),
        "2026-12-11": absent(91),
        "2026-12-12": { ...works(1), isDelete: true },
        "2026-12-13": { ...works(1), isDraft: true, draftKind: "deleted" },
      }).nextShift,
    ).toBeNull();
  });

  it("uses the day's own times, and says when it is only a draft", () => {
    expect(
      build({
        "2026-12-12": {
          ...works(1),
          customStartTime: "09:00",
          customEndTime: "13:30",
          isDraft: true,
        },
      }).nextShift,
    ).toMatchObject({ time: "9:00 AM - 1:30 PM", hours: 4.5, isDraft: true });
  });

  it("looks no further than it says it does", () => {
    expect(build({ "2027-03-11": works(1) }).nextShift).toBeNull();
    expect(build({ "2027-03-10": works(1) }).nextShift).not.toBeNull();
  });
});

describe("this month", () => {
  it("adds up this month only, by shift, most first", () => {
    const { month } = build({
      "2026-11-30": works(1),
      "2026-12-01": works(2),
      "2026-12-02": works(1),
      "2026-12-20": works(1),
      "2027-01-01": works(1),
    });
    expect(month).toMatchObject({ name: "December", hours: 24, shiftCount: 3 });
    expect(month.averagePerWeek).toBe(4.8);
    expect(month.mix).toEqual([
      { name: "Day Shift", count: 2, slot: 0 },
      { name: "Evening Shift", count: 1, slot: 1 },
    ]);
  });

  it("folds what doesn't fit into Other, and every shift is still counted", () => {
    const { month } = build({
      "2026-12-01": works(1),
      "2026-12-02": works(2),
      "2026-12-03": works(4),
      "2026-12-04": works(5),
      "2026-12-05": works(6),
      "2026-12-06": works(1),
    });
    expect(month.mix).toHaveLength(4);
    expect(month.mix[3]).toEqual({ name: "Other", count: 2, slot: null });
    expect(month.mix.reduce((sum, item) => sum + item.count, 0)).toBe(month.shiftCount);
  });
});

describe("absences this month", () => {
  it("lists each one with its days and leaves regular days off out", () => {
    expect(
      build({
        "2026-11-30": absent(92),
        "2026-12-04": absent(91),
        "2026-12-05": absent(90),
        "2026-12-21": absent(92),
        "2026-12-22": absent(92),
      }).absences,
    ).toEqual([
      expect.objectContaining({ name: "Sick", startDate: "2026-12-04", endDate: "2026-12-04" }),
      expect.objectContaining({ name: "Vacation", startDate: "2026-12-21", endDate: "2026-12-22" }),
    ]);
  });

  it("keeps time away inside the month", () => {
    expect(
      build(
        {},
        {
          person: {
            ...person,
            status: "inactive",
            statusChangedAt: "2026-11-20T12:00:00Z",
            awayUntil: "2027-01-05",
            awayAbsenceTypeId: 92,
          },
        },
      ).absences,
    ).toEqual([
      expect.objectContaining({ name: "Vacation", startDate: "2026-12-01", endDate: "2026-12-31" }),
    ]);
  });
});

describe("how the cards word dates", () => {
  it("names one day with its weekday, and days in a row as a range", () => {
    expect(formatStatDates("2026-12-04", "2026-12-04")).toBe("Fri, Dec 4");
    expect(formatStatDates("2026-12-04", "2026-12-06")).toBe("Dec 4 - 6");
  });

  it("says today and tomorrow in words", () => {
    expect([0, 1, 2].map(describeDaysAway)).toEqual(["today", "tomorrow", "in 2 days"]);
  });
});
