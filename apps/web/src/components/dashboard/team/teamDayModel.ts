import {
  MAX_DAYS_IN_A_WEEK,
  WEEKLY_OVERTIME_HOURS,
  addDaysToIsoDate,
  formatScheduleTimeValue,
  getMinutesSinceMidnight,
} from "@dubgrid/schedule-core";
import { buildShiftRecords, type ShiftRecordLookups } from "@/lib/shift-records";
import type { ShiftMap } from "@/types";
import type { DayHours, PersonHours, WeekHours } from "./teamModel";
import { formatShortHours, formatWeekRange, ordinal } from "./teamModel";

/** Less rest than this between two shifts reads as a short turnaround. */
export const SHORT_REST_HOURS = 10;

export interface DayDetail {
  date: string;
  shifts: Array<{ name: string; jobName: string | null; time: string | null }>;
  area: string | null;
  /** A whole-day absence, or the one beside a shift. */
  absence: string | null;
  isDraft: boolean;
  /** Hours since the shift the day before ended; null with no shift that day. */
  restBefore: number | null;
  /** What ended the day before and what started this one, for a short rest: "Evening Shift ends 11:30 PM". */
  restWords: { ended: string; started: string } | null;
}

interface Span {
  start: number;
  end: number;
  firstName: string;
  lastName: string;
}

/** When a day's work starts and ends, in minutes from its midnight; a shift past midnight ends after 1440. */
function daySpan(entry: ShiftMap[string] | undefined, lookups: ShiftRecordLookups): Span | null {
  if (!entry || entry.isDelete || entry.assignmentIds.length === 0) return null;
  const assignments = entry.assignmentIds
    .map((id) => lookups.assignmentById.get(id))
    .filter((item) => item != null);
  if (assignments.length === 0) return null;
  const shiftOf = (index: number) => {
    const assignment = assignments[index];
    return assignment.shiftId != null ? lookups.shiftById.get(assignment.shiftId) : undefined;
  };
  const first = shiftOf(0);
  const last = shiftOf(assignments.length - 1);
  const startText =
    entry.customStartTime ?? first?.startTime ?? assignments[0].defaultStartTime ?? null;
  const endText =
    entry.customEndTime ?? last?.endTime ?? assignments[assignments.length - 1].defaultEndTime;
  const start = startText ? getMinutesSinceMidnight(startText) : null;
  const rawEnd = endText ? getMinutesSinceMidnight(endText) : null;
  if (start == null || rawEnd == null) return null;
  return {
    start,
    end: rawEnd <= start ? rawEnd + 1440 : rawEnd,
    firstName: first?.name ?? assignments[0].name,
    lastName: last?.name ?? assignments[assignments.length - 1].name,
  };
}

function clock(minutes: number): string {
  const inDay = ((minutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(inDay / 60)).padStart(2, "0");
  const mm = String(inDay % 60).padStart(2, "0");
  return formatScheduleTimeValue(`${hh}:${mm}`);
}

/** Each day's shifts, area, absence and rest for one person, by date. */
export function buildDayDetails(
  empId: string,
  shifts: ShiftMap,
  dates: readonly string[],
  lookups: ShiftRecordLookups,
  timeZone: string | null,
): Map<string, DayDetail> {
  const details = new Map<string, DayDetail>();
  if (dates.length === 0) return details;
  const range = { startDate: dates[0], endDate: dates[dates.length - 1] };
  const records = new Map(
    buildShiftRecords(empId, shifts, range, lookups, { timeZone }).map((record) => [
      record.date,
      record,
    ]),
  );
  for (const date of dates) {
    const entry = shifts[`${empId}_${date}`];
    const record = records.get(date);
    const wholeDay =
      entry?.absenceTypeId != null ? (lookups.absenceById.get(entry.absenceTypeId) ?? null) : null;
    const span = daySpan(entry, lookups);
    const before = span ? daySpan(shifts[`${empId}_${addDaysToIsoDate(date, -1)}`], lookups) : null;
    const rest = span && before ? span.start + 1440 - before.end : null;
    if (!record && !wholeDay) continue;
    details.set(date, {
      date,
      shifts: record?.shifts ?? [],
      area: record?.focusArea ?? null,
      absence: record?.absenceName ?? wholeDay?.name ?? wholeDay?.label ?? null,
      isDraft: record ? record.state === "draft" : Boolean(entry?.isDraft),
      restBefore: rest != null ? Math.round((rest / 60) * 10) / 10 : null,
      restWords:
        span && before && rest != null
          ? {
              ended: `${before.lastName} ends ${clock(before.end)}`,
              started: `${span.firstName} starts ${clock(span.start)}`,
            }
          : null,
    });
  }
  return details;
}

export function isShortRest(detail: DayDetail | undefined): boolean {
  return detail?.restBefore != null && detail.restBefore < SHORT_REST_HOURS;
}

/** "Fri, Dec 18". */
export function formatDayName(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Why a red day is red, as a sentence that counts what it costs. */
export function describeDayLimit(day: DayHours, week: WeekHours): string | null {
  switch (day.limit) {
    case "extra-day":
      return `A ${ordinal(day.dayOfWork)} day this week.`;
    case "passes-hours":
      return `Passes ${WEEKLY_OVERTIME_HOURS} hours: the week reaches ${formatShortHours(day.soFar)}, ${formatShortHours(day.soFar - WEEKLY_OVERTIME_HOURS)} of it overtime.`;
    case "past-hours":
      return `Past ${WEEKLY_OVERTIME_HOURS} hours: all ${formatShortHours(day.hours ?? 0)} is overtime, ${formatShortHours(Math.max(0, week.hours - WEEKLY_OVERTIME_HOURS))} this week.`;
    default:
      return null;
  }
}

export interface HoursFinding {
  empId: string;
  /** The day to open: where the limit broke, or the day after too little rest. */
  date: string;
  kind: "limit" | "short-rest";
  headline: string;
  detail: string;
}

/**
 * What needs a manager's look in the period, worst first: each week past 40
 * hours or 5 days, and each shift that starts under 10 hours after the last
 * one ended.
 */
export function findHoursIssues(
  rows: readonly PersonHours[],
  detailsOf: (empId: string) => ReadonlyMap<string, DayDetail>,
): HoursFinding[] {
  const findings: Array<HoursFinding & { weight: number }> = [];
  for (const row of rows) {
    const details = detailsOf(row.empId);
    for (const week of row.weeks) {
      const broke = week.daily.find((day) => day.limit != null);
      if (week.pastLimit && broke) {
        const overtime = Math.max(0, week.hours - WEEKLY_OVERTIME_HOURS);
        const shift = details.get(broke.date)?.shifts[0];
        findings.push({
          empId: row.empId,
          date: broke.date,
          kind: "limit",
          headline: `${formatShortHours(week.hours)} over ${week.days} ${week.days === 1 ? "day" : "days"}, ${formatWeekRange(week.weekStart)}`,
          detail: [
            overtime > 0 ? `${formatShortHours(overtime)} overtime` : null,
            [
              `${limitVerb(broke)} on ${formatDayName(broke.date)}`,
              shift ? [shift.name, shift.time].filter(Boolean).join(" ") : null,
            ]
              .filter(Boolean)
              .join(", "),
          ]
            .filter(Boolean)
            .join(" · "),
          weight: overtime + (week.days > MAX_DAYS_IN_A_WEEK ? 8 : 0),
        });
      }
      for (const day of week.daily) {
        const detail = details.get(day.date);
        if (!isShortRest(detail) || !detail?.restWords) continue;
        findings.push({
          empId: row.empId,
          date: day.date,
          kind: "short-rest",
          headline: `${formatShortHours(detail.restBefore ?? 0)} between shifts before ${formatDayName(day.date)}`,
          detail: `${detail.restWords.ended}, ${detail.restWords.started}`,
          weight: SHORT_REST_HOURS - (detail.restBefore ?? 0),
        });
      }
    }
  }
  return findings
    .sort((a, b) => b.weight - a.weight || a.date.localeCompare(b.date))
    .map(({ weight: _weight, ...finding }) => finding);
}

function limitVerb(day: DayHours): string {
  return day.limit === "extra-day"
    ? `A ${ordinal(day.dayOfWork)} day`
    : `Passes ${WEEKLY_OVERTIME_HOURS} hours`;
}
