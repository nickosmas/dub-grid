import {
  MAX_DAYS_IN_A_ROW,
  MAX_DAYS_IN_A_WEEK,
  WEEKLY_OVERTIME_HOURS,
  addDaysToIsoDate,
  formatScheduleTimeValue,
  getMinutesSinceMidnight,
  getScheduleWeekStartDate,
} from "@dubgrid/schedule-core";
import { buildShiftRecords, type ShiftRecordLookups } from "@/lib/shift-records";
import type { ShiftMap } from "@/types";
import type { DayHours, PersonHours, WeekHours } from "./teamModel";
import { formatWeekRange, ordinal } from "./teamModel";

/** Less time off than this between two days' shifts reads as a short rest. */
export const SHORT_REST_HOURS = 10;
/** Shifts that meet with no break read as one stretch past this many hours. */
export const LONG_STRETCH_HOURS = 12;

/** Time off since the last shift of the day before. */
export interface RestBefore {
  hours: number;
  fromDate: string;
  fromName: string;
  /** When the shift before ended and this one starts: "12:00 AM", "7:00 AM". */
  off: string;
  until: string;
  name: string;
}

/** Shifts with no break between them, ending on this day. */
export interface Stretch {
  hours: number;
  parts: Array<{ date: string; name: string }>;
  start: string;
  end: string;
}

/** A day past five in a row, where the run crosses weeks (a run inside one week is that week's limit). */
export interface RowLimit {
  position: number;
  days: number;
  start: string;
  end: string;
}

export interface DayDetail {
  date: string;
  shifts: Array<{ name: string; jobName: string | null; time: string | null }>;
  area: string | null;
  /** A whole-day absence, or the one beside a shift. */
  absence: string | null;
  isDraft: boolean;
  rest: RestBefore | null;
  /** Set only past LONG_STRETCH_HOURS. */
  stretch: Stretch | null;
  rowLimit: RowLimit | null;
}

interface Segment {
  date: string;
  name: string;
  /** Minutes from the midnight that starts the first day looked at. */
  start: number;
  end: number;
}

function isRemoved(entry: ShiftMap[string] | undefined): boolean {
  return !entry || Boolean(entry.isDelete) || entry.draftKind === "deleted";
}

function isWorked(entry: ShiftMap[string] | undefined): boolean {
  return !isRemoved(entry) && (entry?.assignmentIds.length ?? 0) > 0;
}

/** Each shift of a day, in minutes from its midnight; a shift past midnight ends after 1440. */
function daySegments(
  entry: ShiftMap[string] | undefined,
  lookups: ShiftRecordLookups,
): Array<{ name: string; start: number; end: number }> {
  if (!entry || !isWorked(entry)) return [];
  const assignments = entry.assignmentIds
    .map((id) => lookups.assignmentById.get(id))
    .filter((item) => item != null);
  const last = assignments.length - 1;
  return assignments
    .map((assignment, index) => {
      const shift =
        assignment.shiftId != null ? lookups.shiftById.get(assignment.shiftId) : undefined;
      const startText =
        (index === 0 ? entry.customStartTime : null) ??
        shift?.startTime ??
        assignment.defaultStartTime ??
        null;
      const endText =
        (index === last ? entry.customEndTime : null) ??
        shift?.endTime ??
        assignment.defaultEndTime ??
        null;
      const start = startText ? getMinutesSinceMidnight(startText) : null;
      const end = endText ? getMinutesSinceMidnight(endText) : null;
      if (start == null || end == null) return null;
      return {
        name: shift?.name ?? assignment.name,
        start,
        end: end <= start ? end + 1440 : end,
      };
    })
    .filter((segment) => segment != null)
    .sort((a, b) => a.start - b.start);
}

function clock(minutes: number): string {
  const inDay = ((minutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(inDay / 60)).padStart(2, "0");
  const mm = String(inDay % 60).padStart(2, "0");
  return formatScheduleTimeValue(`${hh}:${mm}`);
}

function toHours(minutes: number): number {
  return Math.round((minutes / 60) * 10) / 10;
}

/** Shifts that touch or overlap, in order; each chain's latest end is its end. */
function chainSegments(segments: Segment[]): Array<{ parts: Segment[]; end: number }> {
  const chains: Array<{ parts: Segment[]; end: number }> = [];
  for (const segment of [...segments].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const last = chains[chains.length - 1];
    if (last && segment.start <= last.end) {
      last.parts.push(segment);
      last.end = Math.max(last.end, segment.end);
    } else {
      chains.push({ parts: [segment], end: segment.end });
    }
  }
  return chains;
}

/** Bounded so a run search always ends. */
const RUN_REACH_DAYS = 31;

function runOf(worked: (date: string) => boolean, date: string) {
  let start = date;
  let end = date;
  for (let i = 0; i < RUN_REACH_DAYS && worked(addDaysToIsoDate(start, -1)); i += 1) {
    start = addDaysToIsoDate(start, -1);
  }
  for (let i = 0; i < RUN_REACH_DAYS && worked(addDaysToIsoDate(end, 1)); i += 1) {
    end = addDaysToIsoDate(end, 1);
  }
  return { start, end };
}

function daysFrom(start: string, date: string): number {
  let days = 0;
  for (let at = start; at < date; at = addDaysToIsoDate(at, 1)) days += 1;
  return days;
}

/** Each day's shifts, area, absence, rest, stretch and days in a row for one person, by date. */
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
  const entryOf = (date: string) => shifts[`${empId}_${date}`];
  const worked = (date: string) => isWorked(entryOf(date));

  const days = [addDaysToIsoDate(dates[0], -1), ...dates];
  const chains = chainSegments(
    days.flatMap((date, index) =>
      daySegments(entryOf(date), lookups).map((segment) => ({
        date,
        name: segment.name,
        start: index * 1440 + segment.start,
        end: index * 1440 + segment.end,
      })),
    ),
  );
  const restByDate = new Map<string, RestBefore>();
  const stretchByDate = new Map<string, Stretch>();
  chains.forEach((chain, index) => {
    const first = chain.parts[0];
    const last = chain.parts.reduce((latest, part) => (part.end > latest.end ? part : latest));
    const previous = chains[index - 1];
    const before = previous?.parts.reduce((latest, part) =>
      part.end > latest.end ? part : latest,
    );
    if (before && before.date === addDaysToIsoDate(first.date, -1)) {
      restByDate.set(first.date, {
        hours: toHours(first.start - previous.end),
        fromDate: before.date,
        fromName: before.name,
        off: clock(previous.end),
        until: clock(first.start),
        name: first.name,
      });
    }
    const length = chain.end - first.start;
    if (chain.parts.length > 1 && length > LONG_STRETCH_HOURS * 60) {
      stretchByDate.set(last.date, {
        hours: toHours(length),
        parts: chain.parts.map((part) => ({ date: part.date, name: part.name })),
        start: clock(first.start),
        end: clock(chain.end),
      });
    }
  });

  for (const date of dates) {
    const entry = entryOf(date);
    const record = records.get(date);
    const wholeDay =
      entry?.absenceTypeId != null ? (lookups.absenceById.get(entry.absenceTypeId) ?? null) : null;
    if (!record && !wholeDay) continue;
    let rowLimit: RowLimit | null = null;
    if (worked(date)) {
      const run = runOf(worked, date);
      const position = daysFrom(run.start, date) + 1;
      const crossesWeeks =
        getScheduleWeekStartDate(run.start) !== getScheduleWeekStartDate(run.end);
      if (position > MAX_DAYS_IN_A_ROW && crossesWeeks) {
        rowLimit = { position, days: daysFrom(run.start, run.end) + 1, ...run };
      }
    }
    details.set(date, {
      date,
      shifts: record?.shifts ?? [],
      area: record?.focusArea ?? null,
      absence: record?.absenceName ?? wholeDay?.name ?? wholeDay?.label ?? null,
      isDraft: record ? record.state === "draft" : Boolean(entry?.isDraft),
      rest: restByDate.get(date) ?? null,
      stretch: stretchByDate.get(date) ?? null,
      rowLimit,
    });
  }
  return details;
}

export function isShortRest(detail: DayDetail | undefined): boolean {
  return detail?.rest != null && detail.rest.hours < SHORT_REST_HOURS;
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

/** "Fri". */
export function formatWeekday(date: string): string {
  return formatDayName(date).split(",")[0];
}

function round(hours: number): number {
  return Math.round(hours * 10) / 10;
}

/** "1 hour", "16.5 hours". */
export function formatHours(hours: number): string {
  const value = round(hours);
  return `${value} ${value === 1 ? "hour" : "hours"}`;
}

/** "Sun, Dec 20 Evening Shift, then Mon Night Shift": a weekday wherever the day changes. */
export function describeStretchParts(parts: Stretch["parts"]): string {
  const named = parts.map((part, index) => {
    if (index === 0) return `${formatDayName(part.date)} ${part.name}`;
    return part.date === parts[index - 1].date
      ? part.name
      : `${formatWeekday(part.date)} ${part.name}`;
  });
  if (named.length < 2) return named.join("");
  return `${named.slice(0, -1).join(", ")}, then ${named[named.length - 1]}`;
}

/** Why a red day is red, for the day card. */
export function describeDayLimit(day: DayHours): string | null {
  switch (day.limit) {
    case "extra-day":
      return `${ordinal(day.dayOfWork)} day this week`;
    case "passes-hours":
      return `Overtime from here: ${formatHours(day.soFar)} so far this week, ${round(day.soFar - WEEKLY_OVERTIME_HOURS)} of them overtime`;
    case "past-hours":
      return `All ${formatHours(day.hours ?? 0)} overtime, ${round(day.soFar)} so far this week`;
    default:
      return null;
  }
}

/** "6th day in a row", for a day past five in a row across weeks. */
export function describeRowLimit(detail: DayDetail | undefined): string | null {
  return detail?.rowLimit ? `${ordinal(detail.rowLimit.position)} day in a row` : null;
}

/** "Straight on from Sun Evening Shift: 16.5 hours, no break". */
export function describeStretchLine(detail: DayDetail | undefined): string | null {
  const stretch = detail?.stretch;
  if (!stretch) return null;
  const first = stretch.parts[0];
  const from =
    first.date === detail.date ? first.name : `${formatWeekday(first.date)} ${first.name}`;
  return `Straight on from ${from}: ${formatHours(stretch.hours)}, no break`;
}

/** "7 hours off since Mon Evening Shift, under 10". */
export function describeRestLine(detail: DayDetail | undefined): string | null {
  const rest = detail?.rest;
  if (!rest) return null;
  const under = rest.hours < SHORT_REST_HOURS ? `, under ${SHORT_REST_HOURS}` : "";
  return `${formatHours(rest.hours)} off since ${formatWeekday(rest.fromDate)} ${rest.fromName}${under}`;
}

export type HoursFindingKind = "week" | "row" | "stretch" | "short-rest";

export interface HoursFinding {
  empId: string;
  /** The day to open, today or later. */
  date: string;
  kind: HoursFindingKind;
  headline: string;
  detail: string;
}

const KIND_ORDER: Record<HoursFindingKind, number> = {
  week: 0,
  row: 1,
  stretch: 2,
  "short-rest": 3,
};

function weekFinding(
  empId: string,
  week: WeekHours,
  details: ReadonlyMap<string, DayDetail>,
  todayKey: string,
): HoursFinding | null {
  const open = week.daily.find((day) => day.limit != null && day.date >= todayKey);
  if (!week.pastLimit || !open) return null;
  const overHours = week.hours > WEEKLY_OVERTIME_HOURS;
  const overDays = week.days > MAX_DAYS_IN_A_WEEK;
  const overtimeDay = week.daily.find(
    (day) => day.limit === "passes-hours" || day.limit === "past-hours",
  );
  const extraDay = week.daily.find((day) => day.limit === "extra-day");
  const parts = [formatWeekRange(week.weekStart)];
  if (overHours && overtimeDay) {
    parts.push(
      `${formatHours(week.hours - WEEKLY_OVERTIME_HOURS)} overtime, from ${formatDayName(overtimeDay.date)}`,
    );
  }
  if (overDays && extraDay) {
    const shift = overHours ? null : details.get(extraDay.date)?.shifts[0]?.name;
    parts.push(
      [`${ordinal(extraDay.dayOfWork)} day: ${formatDayName(extraDay.date)}`, shift]
        .filter(Boolean)
        .join(", "),
    );
  }
  return {
    empId,
    date: open.date,
    kind: "week",
    headline:
      overHours && overDays
        ? `${formatHours(week.hours)} over ${week.days} days`
        : overHours
          ? `${formatHours(week.hours)} in a week`
          : `${week.days} days in a week`,
    detail: parts.join(" · "),
  };
}

function dayFindings(empId: string, detail: DayDetail): HoursFinding[] {
  const findings: HoursFinding[] = [];
  const { stretch, rest } = detail;
  if (stretch) {
    findings.push({
      empId,
      date: detail.date,
      kind: "stretch",
      headline: `${formatHours(stretch.hours)} straight`,
      detail: `${describeStretchParts(stretch.parts)} · ${stretch.start} - ${stretch.end}, no break`,
    });
  }
  if (rest && rest.hours < SHORT_REST_HOURS) {
    findings.push({
      empId,
      date: detail.date,
      kind: "short-rest",
      headline: `${formatHours(rest.hours)} off between shifts`,
      detail: `${formatDayName(rest.fromDate)} ${rest.fromName}, then ${formatWeekday(detail.date)} ${rest.name} · Off ${rest.off} - ${rest.until}`,
    });
  }
  return findings;
}

/**
 * What needs a manager's look from today on, soonest first: each week past 40
 * hours or 5 days, each run past 5 days in a row across weeks, shifts that
 * run past 12 hours with no break, and under 10 hours off between days. A day
 * that has passed can't change, so it never shows.
 */
export function findHoursIssues(
  rows: readonly PersonHours[],
  detailsOf: (empId: string) => ReadonlyMap<string, DayDetail>,
  todayKey: string,
): HoursFinding[] {
  const findings: HoursFinding[] = [];
  for (const row of rows) {
    const details = detailsOf(row.empId);
    const runsSeen = new Set<string>();
    for (const week of row.weeks) {
      const limit = weekFinding(row.empId, week, details, todayKey);
      if (limit) findings.push(limit);
      for (const day of week.daily) {
        const detail = details.get(day.date);
        if (!detail || day.date < todayKey) continue;
        const run = detail.rowLimit;
        if (run && !runsSeen.has(run.start)) {
          runsSeen.add(run.start);
          const sixth = addDaysToIsoDate(run.start, MAX_DAYS_IN_A_ROW);
          const shift = details.get(sixth)?.shifts[0]?.name;
          findings.push({
            empId: row.empId,
            date: day.date,
            kind: "row",
            headline: `${run.days} days in a row`,
            detail: `${formatDayName(run.start)} - ${formatDayName(run.end)} · ${[
              `${ordinal(MAX_DAYS_IN_A_ROW + 1)} day: ${formatDayName(sixth)}`,
              shift,
            ]
              .filter(Boolean)
              .join(", ")}`,
          });
        }
        findings.push(...dayFindings(row.empId, detail));
      }
    }
  }
  return findings.sort(
    (a, b) => a.date.localeCompare(b.date) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind],
  );
}
