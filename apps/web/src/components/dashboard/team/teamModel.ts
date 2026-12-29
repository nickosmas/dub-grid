import { shiftRequestAsker } from "@dubgrid/domain";
import { describeSwapShifts, requestShiftHours } from "@/lib/shift-request-rows";
import {
  MAX_DAYS_IN_A_WEEK,
  WEEKLY_OVERTIME_HOURS,
  addDaysToIsoDate,
  getScheduleWeekStartDate,
  weekDayLimits,
  type DayLimit,
} from "@dubgrid/schedule-core";
import type { EmployeeHours, OpenShift, SectionCoverage } from "@/lib/dashboard-stats";
import { joinAssignmentNames } from "@/lib/assignable-shifts";
import type { ShiftRequest, ShiftRequestType } from "@/types";

/**
 * "Hours these 2 weeks", "Hours next 2 weeks", "Hours Dec 27 - Jan 9": each
 * section names its own period, never another (owner, 2026-12-14).
 */
export function teamSectionTitle(base: string, periodName: string): string {
  const relative = /^(These|This|Next|Last) /.test(periodName);
  return `${base} ${relative ? periodName[0].toLowerCase() + periodName.slice(1) : periodName}`;
}

export interface CoverageCounts {
  scheduled: number;
  required: number;
  short: number;
  /** Whole percent of required staff scheduled; null when nothing is required. */
  pct: number | null;
}

/** Staff scheduled against staff needed, counted day by day so a full day never hides a short one. */
export function coverageCounts(sections: readonly SectionCoverage[]): CoverageCounts {
  let scheduled = 0;
  let required = 0;
  let short = 0;
  for (const section of sections) {
    for (const day of section.daily) {
      if (day.requiredCount <= 0) continue;
      required += day.requiredCount;
      scheduled += Math.min(day.filledCount, day.requiredCount);
      short += Math.max(0, day.requiredCount - day.filledCount);
    }
  }
  return {
    scheduled,
    required,
    short,
    pct: required > 0 ? Math.round((100 * scheduled) / required) : null,
  };
}

/** "338 of 344 staff scheduled". */
export function describeScheduledOfRequired(
  counts: Pick<CoverageCounts, "scheduled" | "required">,
) {
  return `${counts.scheduled} of ${counts.required} staff scheduled`;
}

/** "6 short", or "Every shift staffed". */
export function describeShort(short: number): string {
  return short > 0 ? `${short} short` : "Every shift staffed";
}

/** The areas that need the most staff first, then by name order as given. */
export function orderAreasWorstFirst(sections: readonly SectionCoverage[]): SectionCoverage[] {
  return sections
    .map((section, index) => ({ section, index, short: coverageCounts([section]).short }))
    .sort((a, b) => b.short - a.short || a.index - b.index)
    .map(({ section }) => section);
}

/** "6 a day" when every day needs the same; "Up to 6 a day" when it varies; null with no need. */
export function describeAreaNeed(section: SectionCoverage): string | null {
  const needs = section.daily.map((day) => day.requiredCount).filter((count) => count > 0);
  if (needs.length === 0) return null;
  const most = Math.max(...needs);
  return needs.every((count) => count === most) ? `${most} a day` : `Up to ${most} a day`;
}

export type CoverageCellState = "short" | "staffed" | "none";

/** A day's cell: "4/6" short, "6/6" staffed, or nothing needed. */
export function coverageCell(day: SectionCoverage["daily"][number]): {
  state: CoverageCellState;
  text: string | null;
  label: string;
} {
  if (day.requiredCount <= 0) {
    return { state: "none", text: null, label: "No staff needed" };
  }
  const scheduled = Math.min(day.filledCount, day.requiredCount);
  const short = day.requiredCount - scheduled;
  return {
    state: short > 0 ? "short" : "staffed",
    text: `${scheduled}/${day.requiredCount}`,
    label:
      short > 0
        ? `${scheduled} of ${day.requiredCount} scheduled, ${short} short`
        : `${scheduled} of ${day.requiredCount} scheduled`,
  };
}

/** Short shifts in day order, then by time. */
export function shortShiftsByDay(openShifts: readonly OpenShift[]): OpenShift[] {
  return [...openShifts].sort(
    (a, b) =>
      a.date.getTime() - b.date.getTime() ||
      a.timeRange.localeCompare(b.timeRange) ||
      a.focusAreaName.localeCompare(b.focusAreaName),
  );
}

/** "Tomorrow" for a short shift tomorrow; nothing for any other day. */
export function relativeDayWord(dateKey: string, todayKey: string): string | null {
  return dateKey === addDaysToIsoDate(todayKey, 1) ? "Tomorrow" : null;
}

/** "2 short" over "0 of 2 scheduled". */
export function describeShortShiftCounts(
  shift: Pick<OpenShift, "needed" | "scheduled" | "required">,
) {
  return {
    short: `${shift.needed} short`,
    counts: `${shift.scheduled} of ${shift.required} scheduled`,
  };
}

export interface DayHours {
  date: string;
  /** Null for a day of the week outside the period. */
  hours: number | null;
  /** Worked that day, hours or not: a shiftless job is a day worked with none. */
  worked: boolean;
  /** Hours worked in the week through this day. */
  soFar: number;
  /** Which worked day of the week this is, 1 for the first; 0 on a day off. */
  dayOfWork: number;
  limit: DayLimit | null;
}

export interface WeekHours {
  weekStart: string;
  hours: number;
  days: number;
  pastLimit: boolean;
  /** Sunday to Saturday. */
  daily: DayHours[];
}

export interface PersonHours {
  empId: string;
  total: number;
  weeks: WeekHours[];
  pastLimit: boolean;
}

/** The Sunday each period week starts on, in order. */
export function periodWeekStarts(dateKeys: readonly string[]): string[] {
  return [...new Set(dateKeys.map(getScheduleWeekStartDate))];
}

/** Past 40 hours or 5 days in a Sunday-to-Saturday week: the work limits' own counts (item 60). */
export function isPastWeekLimit(hours: number, days: number): boolean {
  return hours > WEEKLY_OVERTIME_HOURS || days > MAX_DAYS_IN_A_WEEK;
}

/** The week's seven days, each marked from the day a limit breaks on: a sixth day, or the day that passes 40 hours. */
export function weekDays(
  weekStart: string,
  dailyHours: Readonly<Record<string, number>>,
  inPeriod: ReadonlySet<string>,
  workedDates?: ReadonlySet<string>,
): DayHours[] {
  const dates = Array.from({ length: 7 }, (_, offset) => addDaysToIsoDate(weekStart, offset));
  const hours = dates.map((date) =>
    inPeriod.has(date) ? Math.max(0, Math.round((dailyHours[date] ?? 0) * 10) / 10) : null,
  );
  const worked = dates.map(
    (date, index) => hours[index] != null && (workedDates?.has(date) ?? (hours[index] ?? 0) > 0),
  );
  const limits = weekDayLimits(hours, worked);
  let soFar = 0;
  let workedSoFar = 0;
  return dates.map((date, index) => {
    const dayHours = hours[index];
    if (worked[index]) {
      soFar = Math.round((soFar + (dayHours ?? 0)) * 10) / 10;
      workedSoFar += 1;
      return {
        date,
        hours: dayHours,
        worked: true,
        soFar,
        dayOfWork: workedSoFar,
        limit: limits[index],
      };
    }
    return { date, hours: dayHours, worked: false, soFar, dayOfWork: 0, limit: null };
  });
}

/** Each person's hours and days worked in each week of the period, busiest first. */
export function hoursByWeek(
  entries: readonly EmployeeHours[],
  dateKeys: readonly string[],
): PersonHours[] {
  const weeks = periodWeekStarts(dateKeys);
  const inPeriod = new Set(dateKeys);
  const rows = entries.map((entry) => {
    const workedDates = entry.workedDates ? new Set(entry.workedDates) : undefined;
    const byWeek = weeks.map((weekStart) => {
      const daily = weekDays(weekStart, entry.dailyHours, inPeriod, workedDates);
      const hours = daily.reduce((sum, day) => sum + (day.hours ?? 0), 0);
      const days = daily.filter((day) => day.worked).length;
      const rounded = Math.round(hours * 10) / 10;
      return { weekStart, hours: rounded, days, pastLimit: isPastWeekLimit(rounded, days), daily };
    });
    const total = Math.round(byWeek.reduce((sum, week) => sum + week.hours, 0) * 10) / 10;
    return {
      empId: entry.empId,
      total,
      weeks: byWeek,
      pastLimit: byWeek.some((week) => week.pastLimit),
    };
  });
  return rows.filter((row) => row.total > 0).sort((a, b) => b.total - a.total);
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

const LIMIT_WORDS: Record<DayLimit, (day: DayHours) => string> = {
  "extra-day": (day) => `${ordinal(day.dayOfWork)} day`,
  "passes-hours": () => `passes ${WEEKLY_OVERTIME_HOURS} hours`,
  "past-hours": () => `past ${WEEKLY_OVERTIME_HOURS} hours`,
};

/**
 * A week's hover lines: "Dec 13 - 19 · 57 hours, 6 days", then each day worked
 * ("Fri 9h · passes 40 hours"), naming the limit a red day broke.
 */
export function describeWeekHours(week: WeekHours): string[] {
  const worked = week.daily.filter((day) => day.worked);
  const range = formatWeekRange(week.weekStart);
  if (worked.length === 0) return [range, "Unscheduled"];
  const head = `${range} · ${week.hours} ${week.hours === 1 ? "hour" : "hours"}, ${week.days} ${week.days === 1 ? "day" : "days"}`;
  return [
    head,
    ...worked.map((day) => {
      const name = parseDateKey(day.date).toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      });
      const amount = day.hours ? formatShortHours(day.hours) : "no set hours";
      const line = `${name} ${amount}`;
      return day.limit ? `${line} · ${LIMIT_WORDS[day.limit](day)}` : line;
    }),
  ];
}

/** Spells out a week's "48h" and "6d", and says when either is past its limit. */
export function describeWeekFigure(week: WeekHours): { hours: string; days: string } {
  const hours = `${week.hours} ${week.hours === 1 ? "hour" : "hours"} this week`;
  const days = `${week.days} ${week.days === 1 ? "day" : "days"} worked this week`;
  return {
    hours: week.hours > WEEKLY_OVERTIME_HOURS ? `${hours}, past ${WEEKLY_OVERTIME_HOURS}` : hours,
    days: week.days > MAX_DAYS_IN_A_WEEK ? `${days}, past ${MAX_DAYS_IN_A_WEEK}` : days,
  };
}

/** "48h", "37.5h". */
export function formatShortHours(hours: number): string {
  return `${Math.round(hours * 10) / 10}h`;
}

function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** "Dec 13 - 19", or "Dec 27 - Jan 2" across a month. */
export function formatWeekRange(weekStart: string): string {
  const start = parseDateKey(weekStart);
  const end = parseDateKey(addDaysToIsoDate(weekStart, 6));
  const monthDay = (date: Date) =>
    date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const sameMonth = start.getUTCMonth() === end.getUTCMonth();
  return `${monthDay(start)} - ${sameMonth ? end.getUTCDate() : monthDay(end)}`;
}

const REQUEST_WORD: Record<ShiftRequestType, string> = {
  pickup: "Pickup",
  swap: "Swap",
  calloff: "Call-off",
};

/** "Swap · Aisha Patel and Dana Brooks", "Call-off · Marcus Lee": the kind, then who. */
export function describeRequestTitle(
  request: Parameters<typeof shiftRequestAsker>[0] & { type: ShiftRequestType },
  viewerEmpId: string | null,
): string {
  const asker = shiftRequestAsker(request);
  const askerName = asker.employeeId === viewerEmpId ? "You" : asker.name;
  const people =
    request.type === "swap" && request.targetName
      ? `${askerName} and ${request.targetEmpId === viewerEmpId ? "you" : request.targetName}`
      : askerName;
  return `${REQUEST_WORD[request.type]} · ${people}`;
}

/** "Wed, Dec 16". */
export function formatDayDate(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Both shifts of a swap, each with its own day, then the area; null for anything else. */
export function describeSwapMeta(
  request: ShiftRequest,
  shiftNameOf: (party: "requester" | "target") => string,
  area: string | null,
  todayKey: string,
): string | null {
  if (request.type !== "swap" || !request.targetShiftDate) return null;
  const shifts = describeSwapShifts(
    {
      shift: shiftNameOf("requester"),
      time: requestShiftHours(request, "requester"),
      date: request.requesterShiftDate,
    },
    {
      shift: shiftNameOf("target"),
      time: requestShiftHours(request, "target"),
      date: request.targetShiftDate,
    },
    todayKey,
  );
  return [shifts, area?.trim()].filter(Boolean).join(" · ");
}

/** "Fri, Dec 18 · Night Shift · Memory Care": the day first, then the shift and its area. */
export function describeRequestMeta(dateKey: string, shift: string, area: string | null): string {
  return [formatDayDate(dateKey), shift.trim(), area?.trim()].filter(Boolean).join(" · ");
}

/**
 * The request's shift as its segments name it, each with its job unless the job
 * is the shift's own (as the request board names it), falling back to the
 * cell's label.
 */
export function requestShiftName(
  request: ShiftRequest,
  assignmentNameMap: Map<number, string>,
  shiftLabelById: ReadonlyMap<number, string>,
  party: "requester" | "target" = "requester",
): string {
  const asker = party === "requester";
  const presentation = asker ? request.requesterPresentation : request.targetPresentation;
  const spelledOut = [
    ...new Set(
      ((asker ? request.requesterSegments : request.targetSegments) ?? []).map((segment) => {
        const shift =
          (segment.shiftId != null ? shiftLabelById.get(segment.shiftId) : undefined) ??
          segment.shiftName?.trim();
        const job = segment.isShiftOnly ? null : segment.jobName?.trim();
        if (!shift) return job ?? "";
        return job ? `${shift} · ${job}` : shift;
      }),
    ),
  ].filter(Boolean);
  if (spelledOut.length > 0) return spelledOut.join(" + ");
  const names = [
    ...new Set(
      (presentation?.segments ?? [])
        .map(
          (segment) =>
            (segment.shiftId != null ? shiftLabelById.get(segment.shiftId) : undefined) ??
            segment.shiftName?.trim(),
        )
        .filter((name): name is string => Boolean(name)),
    ),
  ];
  if (names.length > 0) return names.join(" + ");
  return (
    presentation?.shiftName?.trim() ||
    presentation?.label?.trim() ||
    joinAssignmentNames(
      (asker ? request.requesterAssignmentDefinitionIds : request.targetAssignmentDefinitionIds) ??
        [],
      assignmentNameMap,
    ) ||
    (asker ? request.requesterShiftLabel : (request.targetShiftLabel ?? ""))
  );
}

/** "6 changes not published", or null with nothing waiting. */
export function describeUnpublished(total: number): string | null {
  if (total <= 0) return null;
  return `${total} ${total === 1 ? "change" : "changes"} not published`;
}

/**
 * "Published Fri, Dec 11 at 4:12 PM by Sam Lee": when the period on screen
 * was last published, in the organization's time zone. The name drops out
 * where the organization hides the publisher.
 */
export function formatLastPublished(
  publishedAt: string,
  publisherName: string | null,
  timeZone: string | null,
): string | null {
  const at = new Date(publishedAt);
  if (Number.isNaN(at.getTime())) return null;
  const zone = timeZone ?? undefined;
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: zone,
  }).format(at);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  }).format(at);
  return `Published ${day} at ${time}${publisherName ? ` by ${publisherName}` : ""}`;
}
