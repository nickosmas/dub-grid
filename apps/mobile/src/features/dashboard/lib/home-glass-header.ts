import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { getScheduleEntryAbsenceTypeId, isDeletedScheduleHistory } from "@dubgrid/schedule-core";
import { formatHoursValue } from "../../schedule/lib/scheduleScreenHelpers";

/** The greeting's first line for the hour of the day (0 to 23), in the organization's time zone. */
export function getHomeGreeting(hour: number): string {
  if (hour < 12) return "Good morning,";
  if (hour < 18) return "Good afternoon,";
  return "Good evening,";
}

/** Today as the line above the greeting: "MONDAY, NOV 30". */
export function formatHomeDateLine(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  const monthName = date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  return `${weekday}, ${monthName} ${day}`.toUpperCase();
}

/**
 * The week's hours split for the big figure: the whole hours at full
 * strength, the decimal and "h" fainter ("32" and ".5h").
 */
export function splitHoursFigure(hours: number): { whole: string; rest: string } {
  const [whole, decimal] = formatHoursValue(Math.max(hours, 0)).split(".");
  return { whole, rest: decimal ? `.${decimal}h` : "h" };
}

/**
 * The shifts in a week, counted as the week's hours count them: a published
 * day that wasn't deleted and isn't an absence.
 */
export function countScheduledShifts(entries: ReadonlyArray<MobileScheduleEntry>): number {
  return entries.filter(
    (entry) => !isDeletedScheduleHistory(entry) && getScheduleEntryAbsenceTypeId(entry) == null,
  ).length;
}

/**
 * The line under the hours: "4 SHIFTS · NOV 29 - DEC 5". An empty week shows
 * only its dates; the empty card below already says nothing is scheduled.
 */
export function formatHomeWeekCaption(shiftCount: number, dates: string): string {
  if (shiftCount === 0) return dates.toUpperCase();
  return `${shiftCount} ${shiftCount === 1 ? "shift" : "shifts"} · ${dates}`.toUpperCase();
}

/** The Team view's line under coverage: "3 OPEN GAPS · NOV 29 - DEC 5". */
export function formatHomeCoverageCaption(openGaps: number, dates: string): string {
  return `${openGaps} ${openGaps === 1 ? "open gap" : "open gaps"} · ${dates}`.toUpperCase();
}
