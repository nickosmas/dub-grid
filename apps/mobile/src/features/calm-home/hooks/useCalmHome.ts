import { MAX_MOBILE_SCHEDULE_RANGE_DAYS } from "@dubgrid/contracts";
import type { MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import { addDaysToIsoDate, getScheduleRangeForDate } from "@dubgrid/schedule-core";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef } from "react";
import { getShiftRequests } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { useMyScheduleQuery } from "../../dashboard/hooks/useMyScheduleQuery";
import { useMyDaysAheadState } from "../../schedule/lib/useMyNextShift";
import { buildCalmHome, buildCalmWeek, type CalmHome } from "../lib/calm-home";
import { useMyAwayState } from "./useMyAway";

const NO_ENTRIES: readonly MobileScheduleEntry[] = [];
const NO_REQUESTS: readonly MobileShiftRequest[] = [];

/**
 * Whether Home shows the calm page: `calm` is the page, or null for the usual
 * Home. `deciding` holds until everything the choice reads has landed (the
 * week on screen, your days ahead, today's week, its requests, an Away return
 * date), so a screen draws its loading state rather than the usual Home and
 * then swaps it for the calm page. Once decided, a later read (another week)
 * holds the last answer until it lands.
 */
export type CalmHomeDecision = { calm: CalmHome | null; deciding: boolean };

/**
 * The one place that decides the calm Home for right now. It reads today's
 * week itself, so it holds while Home steps to another one.
 */
export function useCalmHome({
  enabled,
  todayDate,
  currentTime,
  shownWeek = null,
}: {
  /** Home on a phone, showing today's week or the calm page's own weeks. */
  enabled: boolean;
  todayDate: string;
  currentTime: string;
  /**
   * The week on a phone's Home: with none of your work in it, the calm page
   * speaks of that week. Null where Home can't be calm (Team, a split view).
   */
  shownWeek?: {
    range: { startDate: string; endDate: string };
    entries: readonly MobileScheduleEntry[];
    loading: boolean;
  } | null;
}): CalmHomeDecision {
  const accessToken = useAccessToken();
  const bootstrapQuery = useBootstrap(accessToken);
  const bootstrap = bootstrapQuery.data;
  const linkedEmployee = bootstrap?.linkedEmployee ?? null;
  const timeZone = bootstrap?.currentOrg.timezone ?? null;
  const ahead = useMyDaysAheadState({ enabled: enabled || shownWeek != null });
  const aheadEntries = ahead.entries;
  const awayState = useMyAwayState({ enabled });
  const away = awayState.away;
  const week = useMemo(() => getScheduleRangeForDate(todayDate), [todayDate]);
  // The week on screen is today's: read it from there, so both agree.
  const shownIsToday =
    shownWeek != null && !shownWeek.loading && shownWeek.range.startDate === week.startDate;
  const canRead = enabled && Boolean(linkedEmployee);
  const weekQuery = useMyScheduleQuery(accessToken, {
    enabled: canRead && !shownIsToday,
    range: week,
  });
  const weekEntries = shownIsToday ? shownWeek.entries : (weekQuery.data?.entries ?? NO_ENTRIES);
  const canReadRequests = canRead && Boolean(accessToken);
  const requestsQuery = useQuery({
    queryKey: mobileQueryKeys.shiftRequests(accessToken, week),
    queryFn: ({ signal }) => getShiftRequests(accessToken!, week, signal),
    enabled: canReadRequests,
  });
  const requests = requestsQuery.data?.requests ?? NO_REQUESTS;

  const isOn = enabled || shownWeek != null;
  const waiting = (on: boolean, query: { data: unknown; error: unknown }) =>
    on && query.data === undefined && !query.error;
  const pending =
    isOn &&
    (waiting(true, bootstrapQuery) ||
      Boolean(shownWeek?.loading) ||
      (Boolean(linkedEmployee) &&
        (ahead.pending ||
          awayState.pending ||
          waiting(canRead && !shownIsToday, weekQuery) ||
          waiting(canReadRequests, requestsQuery))));

  const weekCalm = useMemo(() => {
    if (!shownWeek || shownWeek.loading || !linkedEmployee) return null;
    return buildCalmWeek({
      todayDate,
      currentTime,
      week: shownWeek.range,
      weekEntries: shownWeek.entries,
      // Read only once nothing is pending, so missing means the read failed:
      // the week stays calm and says nothing of the next shift.
      aheadEntries: aheadEntries ?? NO_ENTRIES,
      timeZone,
    });
  }, [aheadEntries, currentTime, linkedEmployee, shownWeek, timeZone, todayDate]);
  const dayCalm = useMemo(() => {
    if (!enabled || !linkedEmployee) return null;
    return buildCalmHome({
      todayDate,
      currentTime,
      linkedEmployeeId: linkedEmployee.id,
      weekEntries,
      aheadEntries: aheadEntries ?? [],
      // If they couldn't be read, nothing is said about days past today.
      aheadEndDate: aheadEntries
        ? addDaysToIsoDate(todayDate, MAX_MOBILE_SCHEDULE_RANGE_DAYS - 2)
        : todayDate,
      requests,
      away,
      timeZone,
    });
  }, [
    aheadEntries,
    away,
    currentTime,
    enabled,
    linkedEmployee,
    requests,
    timeZone,
    todayDate,
    weekEntries,
  ]);

  // While a read is on its way, the last answer holds: stepping from a calm
  // page, it stays until the next week is read, rather than flashing the
  // usual Home between two calm weeks. Before any answer, Home is deciding.
  const decided = useRef<{ calm: CalmHome | null } | null>(null);
  if (!pending) decided.current = { calm: weekCalm ?? dayCalm };
  if (decided.current) return { calm: decided.current.calm, deciding: false };
  return { calm: null, deciding: pending };
}
