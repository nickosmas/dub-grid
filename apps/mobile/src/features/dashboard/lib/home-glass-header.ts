import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  formatHomeCoverageCaption as formatCoverageCaption,
  formatHomeDateLine as formatDateLine,
  formatHomeWeekCaption as formatWeekCaption,
} from "@dubgrid/domain";
import { getScheduleEntryAbsenceTypeId, isDeletedScheduleHistory } from "@dubgrid/schedule-core";

export { pickHomeGreeting, splitHoursFigure } from "@dubgrid/domain";

// The phone's header sets these lines as uppercase eyebrows; the wording is shared with web.

/** Today as the line above the greeting: "MONDAY, NOV 30". */
export function formatHomeDateLine(isoDate: string): string {
  return formatDateLine(isoDate).toUpperCase();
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
  return formatWeekCaption(shiftCount, dates).toUpperCase();
}

/** The Team view's line under coverage: "3 OPEN GAPS · NOV 29 - DEC 5". */
export function formatHomeCoverageCaption(openGaps: number, dates: string): string {
  return formatCoverageCaption(openGaps, dates).toUpperCase();
}
