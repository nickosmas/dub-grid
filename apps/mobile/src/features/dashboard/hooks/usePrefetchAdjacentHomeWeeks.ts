import { useEffect, useRef } from "react";
import type { MobileScheduleRange } from "@dubgrid/contracts";
import { addDaysToIsoDate } from "@dubgrid/schedule-core";
import { prefetchWeek, type HomeWeekReads } from "../lib/prefetch-week";

/**
 * How long after Home's first week lands before its neighbours are fetched.
 * Fetching them alongside it tripled Home's first load on the server, which
 * is what the person is waiting on (2026-11-13). Later weeks warm their
 * neighbours as soon as they land, so stepping on keeps finding them in cache.
 */
export const ADJACENT_WEEKS_PREFETCH_DELAY_MS = 1_500;

function shiftWeek(range: MobileScheduleRange, days: number): MobileScheduleRange {
  return {
    startDate: addDaysToIsoDate(range.startDate, days),
    endDate: addDaysToIsoDate(range.endDate, days),
  };
}

/**
 * Warms every read the shown Home week is drawn from for the weeks either
 * side, so the week stepper lands on a whole week from cache: nothing of the
 * old week left behind and nothing filling in piece by piece. It waits for
 * the shown week and runs once per week shown: a pull or a realtime nudge
 * refreshes only the week on screen, and a neighbour that went stale is
 * fetched when stepped to.
 */
export function usePrefetchAdjacentHomeWeeks(input: {
  accessToken: string | null;
  range: MobileScheduleRange;
  reads: HomeWeekReads;
  /** Bootstrap has landed: "today", and so the shown week, depends on it. */
  ready: boolean;
  /** Every read of the shown week has its own data. */
  currentLoaded: boolean;
}) {
  const { accessToken, range, reads, ready, currentLoaded } = input;
  const { startDate, endDate } = range;
  const { dashboard, mySchedule, teamSchedule, requests } = reads;
  const warmedOnce = useRef(false);

  useEffect(() => {
    if (!accessToken || !ready || !currentLoaded) return;
    const delay = warmedOnce.current ? 0 : ADJACENT_WEEKS_PREFETCH_DELAY_MS;
    const timer = setTimeout(() => {
      warmedOnce.current = true;
      for (const days of [-7, 7]) {
        prefetchWeek(accessToken, shiftWeek({ startDate, endDate }, days), {
          dashboard,
          mySchedule,
          teamSchedule,
          requests,
        });
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [
    accessToken,
    currentLoaded,
    dashboard,
    endDate,
    mySchedule,
    ready,
    requests,
    startDate,
    teamSchedule,
  ]);
}
