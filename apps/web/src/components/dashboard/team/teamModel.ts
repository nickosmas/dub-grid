import {
  MAX_DAYS_IN_A_WEEK,
  WEEKLY_OVERTIME_HOURS,
  addDaysToIsoDate,
  getScheduleWeekStartDate,
} from "@dubgrid/schedule-core";
import type { EmployeeHours, OpenShift, SectionCoverage } from "@/lib/dashboard-stats";
import type { ShiftRequestType } from "@/types";

/**
 * "Short these 2 weeks", "Hours next 2 weeks", "Short Dec 27 - Jan 9": each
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

/** How many staff each day is short, from the period's short shifts. */
export function shortByDay(openShifts: readonly OpenShift[], dateKeyOf: (date: Date) => string) {
  const byDay = new Map<string, number>();
  for (const shift of openShifts) {
    const key = dateKeyOf(shift.date);
    byDay.set(key, (byDay.get(key) ?? 0) + shift.needed);
  }
  return byDay;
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

export interface WeekHours {
  weekStart: string;
  hours: number;
  days: number;
  pastLimit: boolean;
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

/** Each person's hours and days worked in each week of the period, busiest first. */
export function hoursByWeek(
  entries: readonly EmployeeHours[],
  dateKeys: readonly string[],
): PersonHours[] {
  const weeks = periodWeekStarts(dateKeys);
  const rows = entries.map((entry) => {
    const byWeek = weeks.map((weekStart) => {
      let hours = 0;
      let days = 0;
      for (const key of dateKeys) {
        if (getScheduleWeekStartDate(key) !== weekStart) continue;
        const value = entry.dailyHours[key] ?? 0;
        hours += value;
        if (value > 0) days += 1;
      }
      const rounded = Math.round(hours * 10) / 10;
      return { weekStart, hours: rounded, days, pastLimit: isPastWeekLimit(rounded, days) };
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

/** "48h", "37.5h". */
export function formatShortHours(hours: number): string {
  return `${Math.round(hours * 10) / 10}h`;
}

/** "Week of Dec 13". */
export function formatWeekOf(weekStart: string): string {
  const [year, month, day] = weekStart.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return `Week of ${date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}

const REQUEST_WORD: Record<ShiftRequestType, string> = {
  pickup: "Pickup",
  swap: "Swap",
  calloff: "Call-off",
};

/** "Swap · Aisha Patel and Dana Brooks", "Call-off · Marcus Lee": the kind, then who. */
export function describeRequestTitle(request: {
  type: ShiftRequestType;
  requesterName: string;
  targetName: string | null;
}): string {
  const people =
    request.type === "swap" && request.targetName
      ? `${request.requesterName} and ${request.targetName}`
      : request.requesterName;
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

/** "Fri, Dec 18 · Night Shift · Memory Care": the day first, then the shift and its area. */
export function describeRequestMeta(dateKey: string, shift: string, area: string | null): string {
  return [formatDayDate(dateKey), shift.trim(), area?.trim()].filter(Boolean).join(" · ");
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
