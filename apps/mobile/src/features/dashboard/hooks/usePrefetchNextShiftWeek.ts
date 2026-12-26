import { getScheduleRangeForDate } from "@dubgrid/schedule-core";
import { useEffect } from "react";
import { prefetchWeek } from "../lib/prefetch-week";

/**
 * Warms the week the calm page's pill opens. The week grows out of the pill, so
 * it has to be whole when tapped, however far ahead the next shift is.
 */
export function usePrefetchNextShiftWeek({
  accessToken,
  nextShiftDate,
  teamSchedule,
}: {
  accessToken: string | null;
  /** Null when Home isn't calm, or nothing is scheduled ahead. */
  nextShiftDate: string | null;
  teamSchedule: boolean;
}) {
  const weekStart = nextShiftDate ? getScheduleRangeForDate(nextShiftDate).startDate : null;
  useEffect(() => {
    if (!accessToken || !weekStart) return;
    prefetchWeek(accessToken, getScheduleRangeForDate(weekStart), {
      mySchedule: true,
      teamSchedule,
      requests: true,
    });
  }, [accessToken, teamSchedule, weekStart]);
}
