import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  formatHomeCoverageCaption as formatCoverageCaption,
  formatHomeDateLine as formatDateLine,
  formatHomeWeekCaption as formatWeekCaption,
} from "@dubgrid/domain";
import { getScheduleEntryAbsenceTypeId, isDeletedScheduleHistory } from "@dubgrid/schedule-core";

export { pickHomeGreeting, splitHoursFigure } from "@dubgrid/domain";

// The wording is shared with web; the phone sets it in sentence case (owner, 2026-12-13).

/** Today as the line above the greeting: "Monday, Nov 30". */
export function formatHomeDateLine(isoDate: string): string {
  return formatDateLine(isoDate);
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
 * The line under the hours: "4 shifts · Nov 29 - Dec 5". An empty week shows
 * only its dates; the empty card below already says nothing is scheduled.
 */
export function formatHomeWeekCaption(shiftCount: number, dates: string): string {
  return formatWeekCaption(shiftCount, dates);
}

/** The Team view's line under coverage: "4 staff needed · Nov 29 - Dec 5". */
export function formatHomeCoverageCaption(openGaps: number, dates: string): string {
  return formatCoverageCaption(openGaps, dates);
}
