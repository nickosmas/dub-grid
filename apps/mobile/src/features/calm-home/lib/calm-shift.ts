import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  getFeaturedMeScheduleSegment,
  isDeletedScheduleHistory,
  type FeaturedMeScheduleSegment,
} from "@dubgrid/schedule-core";

/** The shift to show for a day: the one on now or next, or that day's first. */
export function calmShiftOn(
  entries: readonly MobileScheduleEntry[],
  date: string,
  todayDate: string,
  currentTime: string,
): FeaturedMeScheduleSegment["item"] {
  return getFeaturedMeScheduleSegment({
    entries: entries.filter((entry) => entry.date === date && !isDeletedScheduleHistory(entry)),
    // Read as a week of its own, a day ahead leads with its first shift.
    rangeStartDate: date > todayDate ? date : undefined,
    selectedDate: date,
    todayDate,
    currentTime,
  }).item;
}
