import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { getScheduleRangeForDate } from "@dubgrid/schedule-core";
import { getOrgSchedule } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { buildWorkingShifts, type WorkingShift } from "../lib/day-roster";

export type RequestDay = { date: string; shifts: ReadonlySet<string> };
export type WorkingDay = { date: string; shifts: WorkingShift[] };

/**
 * Everyone else working on a request's days, read under the Schedule tab's own
 * keys. One day lists every shift; a swap across two lists only the shifts it
 * is about, since the rest of either day isn't what changes. `days` is null
 * while it loads; `hidden` for someone who can't see the team's schedule.
 */
export function useWorkingShifts(
  requestDays: readonly RequestDay[],
  withoutIds: ReadonlySet<string>,
): { days: WorkingDay[] | null; hidden: boolean } {
  const accessToken = useAccessToken();
  const canViewSchedule = Boolean(useBootstrap(accessToken).data?.permissions.canViewSchedule);
  // Two days in one week are one load.
  const ranges = useMemo(
    () => [
      ...new Map(
        requestDays.map(({ date }) => {
          const range = getScheduleRangeForDate(date);
          return [range.startDate, range] as const;
        }),
      ).values(),
    ],
    [requestDays],
  );
  const queries = useQueries({
    queries: ranges.map((range) => ({
      queryKey: mobileQueryKeys.schedule(accessToken, "team", range),
      queryFn: ({ signal }: { signal: AbortSignal }) => getOrgSchedule(accessToken!, range, signal),
      enabled: Boolean(accessToken && canViewSchedule),
    })),
  });
  const failed = queries.some((query) => query.isError && !query.data);
  // A request touches one week, or two when it swaps shifts across them.
  const first = queries[0]?.data;
  const second = queries[1]?.data;
  const days = useMemo(() => {
    const loaded = [first, second].slice(0, ranges.length);
    if (loaded.some((data) => data == null)) return null;
    const entries = loaded.flatMap((data) => data!.entries);
    return requestDays
      .map(({ date, shifts }) => ({
        date,
        shifts: buildWorkingShifts(entries, date, shifts, withoutIds).filter(
          (shift) => requestDays.length === 1 || shift.isRequested,
        ),
      }))
      .filter((day) => day.shifts.length > 0);
  }, [requestDays, ranges, withoutIds, first, second]);
  return { days, hidden: !canViewSchedule || failed || requestDays.length === 0 };
}
