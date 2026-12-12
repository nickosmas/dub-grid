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
import { useMyDaysAhead } from "../../schedule/lib/useMyNextShift";
import { buildCalmHome, buildCalmWeek, type CalmHome } from "../lib/calm-home";
import { useMyAway } from "./useMyAway";

const NO_ENTRIES: readonly MobileScheduleEntry[] = [];
const NO_REQUESTS: readonly MobileShiftRequest[] = [];

/**
 * The calm Home for right now, or null where Home shows as usual. It reads
 * today's week itself, so it holds while Home steps to another one.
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
   * Another week on screen on a phone's Home: with none of your work in it,
   * the calm page speaks of that week. While it loads, the week before's calm
   * page holds.
   */
  shownWeek?: {
    range: { startDate: string; endDate: string };
    entries: readonly MobileScheduleEntry[];
    loading: boolean;
  } | null;
}): CalmHome | null {
  const accessToken = useAccessToken();
  const bootstrap = useBootstrap(accessToken).data;
  const linkedEmployee = bootstrap?.linkedEmployee ?? null;
  const timeZone = bootstrap?.currentOrg.timezone ?? null;
  const aheadEntries = useMyDaysAhead({ enabled: enabled || shownWeek != null });
  const away = useMyAway({ enabled });
  const week = useMemo(() => getScheduleRangeForDate(todayDate), [todayDate]);
  const canRead = enabled && Boolean(linkedEmployee);
  const weekEntries =
    useMyScheduleQuery(accessToken, { enabled: canRead, range: week }).data?.entries ?? NO_ENTRIES;
  const requests =
    useQuery({
      queryKey: mobileQueryKeys.shiftRequests(accessToken, week),
      queryFn: ({ signal }) => getShiftRequests(accessToken!, week, signal),
      enabled: canRead && Boolean(accessToken),
    }).data?.requests ?? NO_REQUESTS;

  const weekCalm = useMemo(() => {
    if (!shownWeek || shownWeek.loading || !linkedEmployee || !aheadEntries) return null;
    return buildCalmWeek({
      todayDate,
      currentTime,
      week: shownWeek.range,
      weekEntries: shownWeek.entries,
      aheadEntries,
      timeZone,
    });
  }, [aheadEntries, currentTime, linkedEmployee, shownWeek, timeZone, todayDate]);
  const dayCalm = useMemo(() => {
    if (!enabled || !linkedEmployee) return null;
    // Saturday night's shift isn't in Sunday's week, so wait to hear of one.
    const isSunday = new Date(`${todayDate}T00:00:00Z`).getUTCDay() === 0;
    if (isSunday && !aheadEntries) return null;
    return buildCalmHome({
      todayDate,
      currentTime,
      linkedEmployeeId: linkedEmployee.id,
      weekEntries,
      aheadEntries: aheadEntries ?? [],
      // Until they load, nothing is said about days past today.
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

  const calm = weekCalm ?? dayCalm;
  // Stepping from a calm page, it holds until the next week is read, rather
  // than flashing the usual Home between two calm weeks.
  const shown = useRef<CalmHome | null>(null);
  if (!shownWeek?.loading) shown.current = calm;
  return shownWeek?.loading ? (shown.current ?? calm) : calm;
}
