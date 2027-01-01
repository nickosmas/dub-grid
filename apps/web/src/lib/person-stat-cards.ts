// The three figures over a person's page: their next shift, this month's hours
// and this month's absences. Always about today, whatever period the tabs show.

import {
  addDaysToIsoDate,
  formatScheduleTimeRange,
  splitSegmentTimes,
} from "@dubgrid/schedule-core";
import { computeShiftDurationHours } from "@/lib/dashboard-stats";
import type { ShiftRecordLookups } from "@/lib/shift-records";
import { computePeriodHours } from "@/lib/staff-detail-stats";
import { buildTimeOff, type TimeOffPerson } from "@/lib/time-off";
import type { ShiftMap } from "@/types";

/** How far ahead a next shift is looked for. */
export const NEXT_SHIFT_DAYS = 90;
/** Shift names listed by color before the rest fold into Other. */
const MIX_ROWS = 4;

export interface NextShift {
  date: string;
  daysAway: number;
  shiftName: string;
  /** Null when the shift has no job, or the job only repeats the shift's name. */
  jobName: string | null;
  focusAreaName: string | null;
  time: string | null;
  hours: number;
  /** In the draft only, so they can't see it yet. */
  isDraft: boolean;
}

export interface PersonStatCards {
  nextShift: NextShift | null;
  month: {
    name: string;
    hours: number;
    shiftCount: number;
    averagePerWeek: number;
    /** Shifts worked by name, most first. `slot` picks the color; null is Other. */
    mix: Array<{ name: string; count: number; slot: number | null }>;
  };
  absences: Array<{ key: string; name: string; startDate: string; endDate: string }>;
}

interface PersonStatCardsInput {
  person: TimeOffPerson;
  shifts: ShiftMap;
  /** The organization's date now. */
  today: string;
  /** Minutes since midnight where the organization is. */
  nowMinutes: number;
  lookups: ShiftRecordLookups;
  dayOffAbsenceTypeId: number | null;
  timeZone: string | null;
}

export function currentMonthRange(today: string): { startDate: string; endDate: string } {
  const [year, month] = today.split("-").map(Number);
  return {
    startDate: `${today.slice(0, 7)}-01`,
    endDate: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
  };
}

/** The days the cards read: all of this month, and far enough ahead for a next shift. */
export function personStatCardsRange(today: string): { startDate: string; endDate: string } {
  const month = currentMonthRange(today);
  const ahead = addDaysToIsoDate(today, NEXT_SHIFT_DAYS);
  return { startDate: month.startDate, endDate: ahead > month.endDate ? ahead : month.endDate };
}

function daysApart(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function minutesOf(time: string | null): number | null {
  const match = time?.match(/^(\d{1,2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** The first shift that hasn't started. One with no set hours counts as started on its day. */
function findNextShift(input: PersonStatCardsInput): NextShift | null {
  const { person, shifts, today, nowMinutes, lookups, timeZone } = input;
  const last = addDaysToIsoDate(today, NEXT_SHIFT_DAYS);
  for (let date = today; date <= last; date = addDaysToIsoDate(date, 1)) {
    const entry = shifts[`${person.id}_${date}`];
    if (!entry || entry.isDelete || entry.draftKind === "deleted") continue;
    const starts = splitSegmentTimes(entry.customStartTime);
    const ends = splitSegmentTimes(entry.customEndTime);
    const upcoming = entry.assignmentIds
      .flatMap((id, index) => {
        const assignment = lookups.assignmentById.get(id);
        if (!assignment) return [];
        const shift =
          assignment.shiftId != null ? lookups.shiftById.get(assignment.shiftId) : undefined;
        return [
          {
            assignment,
            shift,
            customStart: starts[index] ?? null,
            customEnd: ends[index] ?? null,
            start: starts[index] ?? shift?.startTime ?? assignment.defaultStartTime ?? null,
            end: ends[index] ?? shift?.endTime ?? assignment.defaultEndTime ?? null,
          },
        ];
      })
      .filter((item) => date > today || (minutesOf(item.start) ?? -1) > nowMinutes)
      .sort((a, b) => (minutesOf(a.start) ?? 0) - (minutesOf(b.start) ?? 0));
    const next = upcoming[0];
    if (!next) continue;

    const shiftName = next.shift?.name ?? next.assignment.name;
    const jobName =
      next.assignment.jobId != null
        ? (lookups.jobById.get(next.assignment.jobId)?.name ?? null)
        : null;
    const focusAreaId = next.assignment.focusAreaId ?? next.shift?.focusAreaId ?? null;
    return {
      date,
      daysAway: daysApart(today, date),
      shiftName,
      jobName: jobName?.trim().toLowerCase() === shiftName.trim().toLowerCase() ? null : jobName,
      focusAreaName:
        focusAreaId != null ? (lookups.focusAreaById.get(focusAreaId)?.name ?? null) : null,
      time: formatScheduleTimeRange(next.start, next.end),
      hours:
        Math.round(
          computeShiftDurationHours(
            [next.assignment.id],
            lookups.assignmentById,
            next.customStart,
            next.customEnd,
            lookups.shiftById,
            { date, timeZone },
          ) * 10,
        ) / 10,
      isDraft: Boolean(entry.isDraft),
    };
  }
  return null;
}

/** Counts each day once by its first shift, as the hours beside it do. */
function mixByShift(
  { person, shifts, lookups }: PersonStatCardsInput,
  range: { startDate: string; endDate: string },
): PersonStatCards["month"]["mix"] {
  const counts = new Map<string, number>();
  for (let date = range.startDate; date <= range.endDate; date = addDaysToIsoDate(date, 1)) {
    const entry = shifts[`${person.id}_${date}`];
    if (!entry || entry.isDelete) continue;
    const assignment = entry.assignmentIds
      .map((id) => lookups.assignmentById.get(id))
      .find((item) => item !== undefined);
    if (!assignment) continue;
    const shift =
      assignment.shiftId != null ? lookups.shiftById.get(assignment.shiftId) : undefined;
    const name = shift?.name ?? assignment.name;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  // A shift keeps its color as the counts move, so colors follow the names.
  const slots = new Map([...counts.keys()].sort().map((name, index) => [name, index]));
  const ranked = [...counts]
    .map(([name, count]) => ({ name, count, slot: slots.get(name) ?? null }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  if (ranked.length <= MIX_ROWS) return ranked;
  const rest = ranked.slice(MIX_ROWS - 1);
  return [
    ...ranked.slice(0, MIX_ROWS - 1),
    { name: "Other", count: rest.reduce((sum, item) => sum + item.count, 0), slot: null },
  ];
}

export function buildPersonStatCards(input: PersonStatCardsInput): PersonStatCards {
  const { person, shifts, today, lookups, dayOffAbsenceTypeId, timeZone } = input;
  const range = currentMonthRange(today);
  const { hours, shiftCount, averagePerWeek } = computePeriodHours(
    person.id,
    shifts,
    lookups.assignmentById,
    range,
    lookups.shiftById,
    undefined,
    timeZone,
  );
  const absences = buildTimeOff(person, shifts, range, today, lookups.absenceById, {
    dayOffAbsenceTypeId,
  })
    .map((entry) => ({
      key: entry.key,
      name: entry.kind === "away" ? (entry.detail ?? entry.name) : entry.name,
      // Time away can run past the month this card is about.
      startDate: entry.startDate < range.startDate ? range.startDate : entry.startDate,
      endDate: entry.endDate > range.endDate ? range.endDate : entry.endDate,
    }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  return {
    nextShift: findNextShift(input),
    month: {
      name: new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(
        new Date(`${today}T00:00:00Z`),
      ),
      hours,
      shiftCount,
      averagePerWeek,
      mix: mixByShift(input, range),
    },
    absences,
  };
}

const DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const SHORT_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** "Fri, Dec 4", or "Dec 4 - 6" for days in a row inside one month. */
export function formatStatDates(startDate: string, endDate: string): string {
  const start = new Date(`${startDate}T00:00:00Z`);
  if (startDate === endDate) return DAY.format(start);
  return `${SHORT_DAY.format(start)} - ${Number(endDate.slice(8))}`;
}

export function describeDaysAway(days: number): string {
  if (days === 0) return "today";
  return days === 1 ? "tomorrow" : `in ${days} days`;
}
