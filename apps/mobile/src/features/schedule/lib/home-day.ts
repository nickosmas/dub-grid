import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  buildUpcomingMeScheduleItems,
  getScheduleEntryAbsenceTypeId,
  isDeletedScheduleHistory,
  type MeScheduleSegmentItem,
} from "@dubgrid/schedule-core";
import { getScheduleEntrySegmentChange } from "./scheduleScreenChips";

/** What's yours that day, a removed shift left out. */
export function homeDayItems(
  entries: readonly MobileScheduleEntry[],
  date: string,
): MeScheduleSegmentItem[] {
  return buildUpcomingMeScheduleItems({ entries, featuredItem: null, selectedDate: date }).filter(
    (item) =>
      item.date === date &&
      !isDeletedScheduleHistory(item.entry) &&
      getScheduleEntrySegmentChange(item.entry, item.segment)?.kind !== "deleted",
  );
}

/**
 * Whether the one shift at the top of a week's page says anything the days
 * under it don't. Another week's picks no day of its own once it's past, and
 * has nothing but absences to lead with when it holds no shift ahead.
 */
export function showsWeekCard({
  range,
  todayDate,
  featured,
  hasItems,
}: {
  range: { startDate: string; endDate: string };
  todayDate: string;
  featured: MeScheduleSegmentItem | null;
  /** Without any, the card is the week's empty state. */
  hasItems: boolean;
}): boolean {
  if (!hasItems) return true;
  if (range.endDate < todayDate) return false;
  return (
    range.startDate <= todayDate ||
    featured == null ||
    getScheduleEntryAbsenceTypeId(featured.entry) == null
  );
}

/** Everyone working that day but the viewer, once each. */
export function workingThatDay(
  teamEntries: MobileScheduleEntry[],
  date: string,
  viewerId: string | undefined,
): MobileScheduleEntry[] {
  const seen = new Set<string>();
  return teamEntries.filter((entry) => {
    if (entry.date !== date || entry.employeeId === viewerId || seen.has(entry.employeeId)) {
      return false;
    }
    if (isDeletedScheduleHistory(entry) || getScheduleEntryAbsenceTypeId(entry) != null) {
      return false;
    }
    seen.add(entry.employeeId);
    return true;
  });
}

/** Everyone else working that week, once each, in the order they first work. */
export function workingThatWeek(
  teamEntries: readonly MobileScheduleEntry[],
  viewerId: string | null,
): MobileScheduleEntry[] {
  const people = new Map<string, MobileScheduleEntry>();
  for (const entry of teamEntries) {
    if (entry.employeeId === viewerId || isDeletedScheduleHistory(entry)) continue;
    if (getScheduleEntryAbsenceTypeId(entry) != null) continue;
    if (!people.has(entry.employeeId)) people.set(entry.employeeId, entry);
  }
  return [...people.values()];
}

/**
 * My schedule | Team offers the team's week only when someone works in it,
 * you included: a week with no shift for anyone hides it, past, current or
 * ahead, published or not (owner, 2026-12-13). Until both weeks are known,
 * or when the team's week can't be read, it stays.
 */
export function offersTeamView({
  entries,
  teamEntries,
  known,
}: {
  entries: readonly MobileScheduleEntry[];
  teamEntries: readonly MobileScheduleEntry[];
  known: boolean;
}): boolean {
  if (!known) return true;
  return workingThatWeek(entries, null).length > 0 || workingThatWeek(teamEntries, null).length > 0;
}

/**
 * Any shift of the viewer's own that week, a removed one aside. A whole-day
 * absence is not one: a week of only absences is a calm week (owner,
 * 2026-12-12), open on the iPhone Duo too.
 */
export function hasOwnWeekShift(entries: readonly MobileScheduleEntry[]): boolean {
  return entries.some(
    (entry) => !isDeletedScheduleHistory(entry) && getScheduleEntryAbsenceTypeId(entry) == null,
  );
}
