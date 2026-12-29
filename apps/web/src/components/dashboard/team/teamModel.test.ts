import { describe, expect, it } from "vitest";
import type { EmployeeHours, OpenShift, SectionCoverage } from "@/lib/dashboard-stats";
import type { ShiftJobSegment, ShiftRequest } from "@/types";
import {
  coverageCell,
  coverageCounts,
  describeAreaNeed,
  describeRequestMeta,
  describeRequestTitle,
  describeScheduledOfRequired,
  describeShort,
  describeShortShiftCounts,
  describeSwapMeta,
  describeUnpublished,
  describeWeekFigure,
  describeWeekHours,
  formatLastPublished,
  formatWeekRange,
  hoursByWeek,
  isPastWeekLimit,
  orderAreasWorstFirst,
  periodWeekStarts,
  relativeDayWord,
  requestShiftName,
  shortShiftsByDay,
  teamSectionTitle,
  weekDays,
} from "./teamModel";

function day(dateKey: string, filledCount: number, requiredCount: number) {
  return {
    dateKey,
    dayLabel: "",
    filledCount,
    requiredCount,
    staffCount: filledCount,
    status: "none" as const,
  };
}

function area(name: string, days: ReturnType<typeof day>[]): SectionCoverage {
  return {
    focusAreaId: name.length,
    focusAreaName: name,
    filledTotal: 0,
    requiredTotal: 0,
    pct: 0,
    daily: days,
  };
}

function shift(dateKey: string, needed: number, timeRange = "7:00 AM - 3:00 PM"): OpenShift {
  const [y, m, d] = dateKey.split("-").map(Number);
  return {
    id: `${dateKey}-${timeRange}`,
    date: new Date(y, m - 1, d),
    dayOfWeek: "",
    dayOfMonth: d,
    focusAreaId: 1,
    requirementAssignmentDefinitionId: 1,
    eligibleAssignmentDefinitionIds: [],
    preferredOpenAssignmentDefinitionId: 1,
    ruleLabel: "Day Shift",
    assignmentLabel: "Day Shift",
    focusAreaName: "ICU",
    timeRange,
    needed,
    scheduled: 0,
    required: needed,
    urgency: "low",
  };
}

describe("teamSectionTitle", () => {
  it("names the section's own period", () => {
    expect(teamSectionTitle("Short", "These 2 weeks")).toBe("Short these 2 weeks");
    expect(teamSectionTitle("Hours", "Next 2 weeks")).toBe("Hours next 2 weeks");
    expect(teamSectionTitle("Short", "Last 2 weeks")).toBe("Short last 2 weeks");
    expect(teamSectionTitle("Short", "Dec 27 - Jan 9")).toBe("Short Dec 27 - Jan 9");
  });
});

describe("coverage counts", () => {
  const icu = area("ICU", [
    day("2026-12-13", 6, 6),
    day("2026-12-15", 4, 6),
    day("2026-12-16", 7, 6),
  ]);
  const rehab = area("Rehab", [day("2026-12-13", 0, 0), day("2026-12-14", 3, 3)]);

  it("counts each day, never letting an extra person cover another day's gap", () => {
    expect(coverageCounts([icu, rehab])).toEqual({
      scheduled: 19,
      required: 21,
      short: 2,
      pct: 90,
    });
  });

  it("has no percent when nothing is required", () => {
    expect(coverageCounts([area("Empty", [day("2026-12-13", 2, 0)])]).pct).toBeNull();
  });

  it("reads as staff scheduled out of needed", () => {
    expect(describeScheduledOfRequired({ scheduled: 338, required: 344 })).toBe(
      "338 of 344 staff scheduled",
    );
    expect(describeShort(6)).toBe("6 short");
    expect(describeShort(0)).toBe("Every shift staffed");
  });

  it("puts the area short the most first", () => {
    expect(orderAreasWorstFirst([rehab, icu]).map((s) => s.focusAreaName)).toEqual([
      "ICU",
      "Rehab",
    ]);
  });

  it("says what an area needs a day", () => {
    expect(describeAreaNeed(icu)).toBe("6 a day");
    expect(describeAreaNeed(area("Mixed", [day("a", 1, 4), day("b", 1, 6)]))).toBe("Up to 6 a day");
    expect(describeAreaNeed(area("None", [day("a", 1, 0)]))).toBeNull();
  });

  it("reads each cell as scheduled out of needed", () => {
    expect(coverageCell(day("a", 4, 6))).toEqual({
      state: "short",
      text: "4/6",
      label: "4 of 6 scheduled, 2 short",
    });
    expect(coverageCell(day("a", 7, 6))).toEqual({
      state: "staffed",
      text: "6/6",
      label: "6 of 6 scheduled",
    });
    expect(coverageCell(day("a", 2, 0)).state).toBe("none");
  });
});

describe("short shifts", () => {
  const key = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

  it("lists by day, then time", () => {
    const sorted = shortShiftsByDay([
      shift("2026-12-17", 1),
      shift("2026-12-15", 1, "3:00 PM - 11:00 PM"),
      shift("2026-12-15", 1, "11:00 PM - 7:00 AM"),
    ]);
    expect(sorted.map((s) => `${key(s.date)} ${s.timeRange}`)).toEqual([
      "2026-12-15 11:00 PM - 7:00 AM",
      "2026-12-15 3:00 PM - 11:00 PM",
      "2026-12-17 7:00 AM - 3:00 PM",
    ]);
  });

  it("names tomorrow and nothing else", () => {
    expect(relativeDayWord("2026-12-15", "2026-12-14")).toBe("Tomorrow");
    expect(relativeDayWord("2026-12-16", "2026-12-14")).toBeNull();
  });

  it("says how short and how many are scheduled", () => {
    expect(describeShortShiftCounts({ needed: 2, scheduled: 0, required: 2 })).toEqual({
      short: "2 short",
      counts: "0 of 2 scheduled",
    });
  });
});

describe("hours by week", () => {
  const keys = Array.from({ length: 14 }, (_, i) => `2026-12-${String(13 + i).padStart(2, "0")}`);
  const entry = (empId: string, daily: Record<string, number>): EmployeeHours => ({
    empId,
    totalHours: 0,
    dailyHours: daily,
    isOvertime: false,
    overtimeHours: 0,
  });

  it("splits the period into its Sunday weeks", () => {
    expect(periodWeekStarts(keys)).toEqual(["2026-12-13", "2026-12-20"]);
    expect(formatWeekRange("2026-12-13")).toBe("Dec 13 - 19");
    expect(formatWeekRange("2026-12-27")).toBe("Dec 27 - Jan 2");
  });

  it("counts each week's hours and days, busiest first, leaving out people with none", () => {
    const busy = Object.fromEntries(keys.slice(0, 6).map((k) => [k, 8]));
    const light = { "2026-12-21": 8, "2026-12-22": 4 };
    const rows = hoursByWeek([entry("light", light), entry("busy", busy), entry("none", {})], keys);
    expect(rows.map((row) => row.empId)).toEqual(["busy", "light"]);
    expect(rows[0].weeks).toMatchObject([
      { weekStart: "2026-12-13", hours: 48, days: 6, pastLimit: true },
      { weekStart: "2026-12-20", hours: 0, days: 0, pastLimit: false },
    ]);
    expect(rows[0].weeks[0].daily).toHaveLength(7);
    expect(rows[0].pastLimit).toBe(true);
    expect(rows[1]).toMatchObject({ total: 12, pastLimit: false });
  });

  it("marks each day from the one that breaks a limit: a sixth day, or the day that passes 40 hours", () => {
    const period = new Set(keys);
    // Sun 12, Mon 8, Tue off, Wed 12, Thu 8, Fri 9, Sat 8: 57 hours over 6 days.
    const long = weekDays(
      "2026-12-13",
      {
        "2026-12-13": 12,
        "2026-12-14": 8,
        "2026-12-16": 12,
        "2026-12-17": 8,
        "2026-12-18": 9,
        "2026-12-19": 8,
      },
      period,
    );
    expect(long.map((d) => d.limit)).toEqual([
      null,
      null,
      null,
      null,
      null,
      "past-hours",
      "extra-day",
    ]);
    expect(long[5]).toMatchObject({ soFar: 49, dayOfWork: 5 });
    // A day that carries the week over 40 is marked whole.
    const passes = weekDays(
      "2026-12-13",
      { "2026-12-13": 12, "2026-12-14": 12, "2026-12-16": 12, "2026-12-18": 12 },
      period,
    );
    expect(passes.map((d) => d.limit)).toEqual([
      null,
      null,
      null,
      null,
      null,
      "passes-hours",
      null,
    ]);
    const outside = weekDays("2026-12-27", { "2026-12-27": 8 }, period);
    expect(outside.every((d) => d.hours === null)).toBe(true);
  });

  it("hovers a week as its range and totals, then each day worked and the limit it broke", () => {
    const [week] = hoursByWeek(
      [
        entry("a", {
          "2026-12-13": 12,
          "2026-12-14": 8,
          "2026-12-16": 12,
          "2026-12-17": 8,
          "2026-12-18": 9,
          "2026-12-19": 7.5,
        }),
      ],
      keys,
    )[0].weeks;
    expect(describeWeekHours(week)).toEqual([
      "Dec 13 - 19 · 56.5 hours, 6 days",
      "Sun 12h",
      "Mon 8h",
      "Wed 12h",
      "Thu 8h",
      "Fri 9h · past 40 hours",
      "Sat 7.5h · 6th day",
    ]);
    const [, quiet] = hoursByWeek([entry("b", { "2026-12-13": 8 })], keys)[0].weeks;
    expect(describeWeekHours(quiet)).toEqual(["Dec 20 - 26", "Unscheduled"]);
  });

  it("counts a shiftless job's day as worked, drawn with no hours, as the work limits count it", () => {
    // Beverly's week: Office Sun and Thu, Partial Mon and Fri, 8 hours Tue, Wed and Sat.
    const daily = { "2026-12-15": 8, "2026-12-16": 8, "2026-12-19": 8 };
    const workedDates = keys.slice(0, 7);
    const [row] = hoursByWeek([{ ...entry("bev", daily), workedDates }], keys);
    const [week] = row.weeks;
    expect(week).toMatchObject({ hours: 24, days: 7, pastLimit: true });
    expect(week.daily.map((day) => day.worked)).toEqual(Array(7).fill(true));
    expect(week.daily.map((day) => day.limit)).toEqual([
      null,
      null,
      null,
      null,
      null,
      "extra-day",
      "extra-day",
    ]);
    expect(describeWeekHours(week)[1]).toBe("Sun no set hours");
    // Without days worked from the schedule, a day with no hours stays a day off.
    const [plain] = hoursByWeek([entry("bev", daily)], keys)[0].weeks;
    expect(plain).toMatchObject({ days: 3, pastLimit: false });
  });

  it("marks only past 40 hours or 5 days in a week", () => {
    expect(isPastWeekLimit(40, 5)).toBe(false);
    expect(isPastWeekLimit(40.5, 5)).toBe(true);
    expect(isPastWeekLimit(30, 6)).toBe(true);
  });
});

describe("needs you rows", () => {
  const ask = (overrides: Partial<Parameters<typeof describeRequestTitle>[0]>) => ({
    type: "swap" as const,
    requesterEmpId: "aisha",
    requesterName: "Aisha Patel",
    targetEmpId: null,
    targetName: null,
    parentRequestId: null,
    ...overrides,
  });
  it("names the kind, then who", () => {
    expect(
      describeRequestTitle(ask({ targetEmpId: "dana", targetName: "Dana Brooks" }), "sam"),
    ).toBe("Swap · Aisha Patel and Dana Brooks");
    expect(describeRequestTitle(ask({ type: "calloff" }), "sam")).toBe("Call-off · Aisha Patel");
    expect(
      describeRequestTitle(ask({ type: "pickup", targetEmpId: "x", targetName: "X" }), "sam"),
    ).toBe("Pickup · Aisha Patel");
  });

  it("says you for the reader's own side of a swap", () => {
    const swap = ask({ targetEmpId: "dana", targetName: "Dana Brooks" });
    expect(describeRequestTitle(swap, "dana")).toBe("Swap · Aisha Patel and you");
    expect(describeRequestTitle(swap, "aisha")).toBe("Swap · You and Dana Brooks");
  });

  it("names whoever claimed the shift a call-off left, never the person who called off", () => {
    const claim = ask({
      type: "pickup",
      parentRequestId: "call-off",
      targetEmpId: "casey",
      targetName: "Casey Lee",
    });
    expect(describeRequestTitle(claim, "aisha")).toBe("Pickup · Casey Lee");
    expect(describeRequestTitle(claim, "casey")).toBe("Pickup · You");
  });

  it("puts the day first", () => {
    expect(describeRequestMeta("2026-12-18", "Night Shift", "Memory Care")).toBe(
      "Fri, Dec 18 · Night Shift · Memory Care",
    );
    expect(describeRequestMeta("2026-12-18", "Night Shift", null)).toBe(
      "Fri, Dec 18 · Night Shift",
    );
  });

  it("gives a swap both shifts, each with its own day", () => {
    const request = {
      type: "swap",
      requesterShiftDate: "2026-12-18",
      targetShiftDate: "2026-12-20",
      requesterCustomStartTime: "23:00",
      requesterCustomEndTime: "07:00",
    } as ShiftRequest;
    const name = (party: "requester" | "target") =>
      party === "requester" ? "Night Shift" : "Day Shift";
    expect(describeSwapMeta(request, name, "Memory Care", "2026-12-15")).toBe(
      "Night Shift, 11:00 PM - 7:00 AM on Fri, Dec 18 for Day Shift on Sun, Dec 20 · Memory Care",
    );
    expect(
      describeSwapMeta({ ...request, type: "pickup" }, name, "Memory Care", "2026-12-15"),
    ).toBeNull();
  });

  it("counts unpublished changes", () => {
    expect(describeUnpublished(6)).toBe("6 changes not published");
    expect(describeUnpublished(1)).toBe("1 change not published");
    expect(describeUnpublished(0)).toBeNull();
  });
});

describe("formatLastPublished", () => {
  it("says when and who in the organization's zone", () => {
    expect(formatLastPublished("2026-12-12T00:12:00Z", "Sam Lee", "America/Los_Angeles")).toBe(
      "Published Fri, Dec 11 at 4:12 PM by Sam Lee",
    );
  });

  it("leaves the name out where it is hidden, and says nothing for a bad time", () => {
    expect(formatLastPublished("2026-12-12T00:12:00Z", null, "America/Los_Angeles")).toBe(
      "Published Fri, Dec 11 at 4:12 PM",
    );
    expect(formatLastPublished("nope", "Sam Lee", null)).toBeNull();
  });
});

describe("requestShiftName", () => {
  const shiftNames = new Map([
    [11, "Day Shift"],
    [12, "Evening Shift"],
  ]);
  const segment = (overrides: Partial<ShiftJobSegment>): ShiftJobSegment => ({
    shiftId: 11,
    jobId: 102,
    position: 0,
    label: "D",
    shiftName: "Day Shift",
    jobName: "Supervisor",
    ...overrides,
  });
  const request = (fields: Partial<ShiftRequest>) => fields as ShiftRequest;

  it("names each shift with its job, never the grid's code", () => {
    expect(
      requestShiftName(
        request({
          requesterSegments: [
            segment({}),
            segment({ shiftId: 12, position: 1, label: "E", jobName: "CNA" }),
          ],
          requesterShiftLabel: "D·S/E·C",
        }),
        new Map(),
        shiftNames,
      ),
    ).toBe("Day Shift · Supervisor + Evening Shift · CNA");
  });

  it("leaves out the job that is the shift's own", () => {
    expect(
      requestShiftName(
        request({
          requesterSegments: [segment({ isShiftOnly: true, jobName: "Day Shift" })],
          requesterShiftLabel: "D",
        }),
        new Map(),
        shiftNames,
      ),
    ).toBe("Day Shift");
  });

  it("names a job hidden on the grid, since there is room", () => {
    expect(
      requestShiftName(
        request({ requesterSegments: [segment({ showJobOnGrid: false })] }),
        new Map(),
        shiftNames,
      ),
    ).toBe("Day Shift · Supervisor");
  });

  it("falls back to the cell's label with nothing else to go on", () => {
    expect(
      requestShiftName(
        request({ requesterShiftLabel: "D", requesterAssignmentDefinitionIds: [] }),
        new Map(),
        shiftNames,
      ),
    ).toBe("D");
  });
});

describe("describeWeekFigure", () => {
  const week = (hours: number, days: number) =>
    ({ weekStart: "2026-12-13", hours, days, daily: [] }) as unknown as Parameters<
      typeof describeWeekFigure
    >[0];
  it("spells out the hours and days", () => {
    expect(describeWeekFigure(week(38, 5))).toEqual({
      hours: "38 hours this week",
      days: "5 days worked this week",
    });
    expect(describeWeekFigure(week(1, 1))).toEqual({
      hours: "1 hour this week",
      days: "1 day worked this week",
    });
  });
  it("names the limit a red figure is past", () => {
    expect(describeWeekFigure(week(56.5, 6))).toEqual({
      hours: "56.5 hours this week, past 40",
      days: "6 days worked this week, past 5",
    });
  });
});
