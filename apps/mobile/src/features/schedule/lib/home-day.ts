import type { MobileOpenShift, MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import { compareBySoonestShift, isRequestNeedingYou } from "@dubgrid/domain";
import {
  buildAvailableOpenShiftFeed,
  buildUpcomingMeScheduleItems,
  getScheduleEntryAbsenceTypeId,
  hasShiftRequestStarted,
  isDeletedScheduleHistory,
  type AvailableShiftFeedItem,
  type MeScheduleSegmentItem,
  type OpenShiftFeedVisibilityMode,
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

/** Everyone working any day of the week but the viewer, counted once each. */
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

export type HomeNeedsInput = {
  requests: readonly MobileShiftRequest[];
  /** Open shifts with `canVolunteer` worked out for the viewer. */
  openShifts: readonly MobileOpenShift[];
  /** The viewer's own shifts, so an open shift that clashes with one is left out. */
  entries: readonly MobileScheduleEntry[];
  viewerId: string | null;
  canApprove: boolean;
  now: Date;
  timeZone: string | null | undefined;
  openShiftVisibility?: {
    coverageGap: OpenShiftFeedVisibilityMode;
    calloff: OpenShiftFeedVisibilityMode;
  };
};

/**
 * What Home's pane on an open iPhone Duo offers for a day or a week, by the
 * Requests tab's own rules: what waits on your answer (an approver's
 * approvals included), what you asked that still waits, and the shifts you
 * could take. A request belongs to a day when either of its shifts falls on
 * it; one whose shift has started is past acting on.
 */
export type HomeNeeds = {
  needsYou: MobileShiftRequest[];
  yours: MobileShiftRequest[];
  openShifts: AvailableShiftFeedItem[];
};

export function homeNeeds(input: HomeNeedsInput, from: string, to: string): HomeNeeds {
  const inRange = (date: string | null) => date != null && date >= from && date <= to;
  const viewer = { employeeId: input.viewerId, canApprove: input.canApprove };
  const live = input.requests.filter(
    (request) =>
      (request.status === "open" || request.status === "pending_approval") &&
      (inRange(request.requesterShiftDate) || inRange(request.targetShiftDate)) &&
      !hasShiftRequestStarted(request, input.now, input.timeZone),
  );
  const needsYou = live.filter((request) => isRequestNeedingYou(request, viewer));
  const placed = new Set(needsYou.map((request) => request.id));
  const yours = live.filter(
    (request) => !placed.has(request.id) && request.requesterEmpId === input.viewerId,
  );
  for (const request of yours) placed.add(request.id);
  const feed = buildAvailableOpenShiftFeed({
    linkedEmployeeId: input.viewerId,
    scheduleEntries: input.entries,
    openShifts: input.openShifts,
    requests: input.requests,
    now: input.now,
    timeZone: input.timeZone,
    coverageGapVisibility: input.openShiftVisibility?.coverageGap,
    calloffVisibility: input.openShiftVisibility?.calloff,
  });
  const openShifts = feed.groups
    .filter((group) => inRange(group.date))
    .flatMap((group) => group.items)
    .filter((item) => item.kind === "open_shift" || !placed.has(item.request.id));
  return {
    needsYou: needsYou.sort(compareBySoonestShift),
    yours: yours.sort(compareBySoonestShift),
    openShifts,
  };
}

export function hasHomeNeeds(needs: HomeNeeds): boolean {
  return needs.needsYou.length + needs.yours.length + needs.openShifts.length > 0;
}

/** Any shift of the viewer's own that week, a removed one aside. */
export function hasOwnWeekShift(entries: readonly MobileScheduleEntry[]): boolean {
  return entries.some((entry) => !isDeletedScheduleHistory(entry));
}

/**
 * No shift of yours all week and nothing needing you in it: Home shows one
 * empty state across the page, with no pane beside it, whoever else works.
 */
export function isHomeWeekEmpty({
  entries,
  weekNeeds,
}: {
  entries: readonly MobileScheduleEntry[];
  weekNeeds: HomeNeeds;
}): boolean {
  return !hasOwnWeekShift(entries) && !hasHomeNeeds(weekNeeds);
}
