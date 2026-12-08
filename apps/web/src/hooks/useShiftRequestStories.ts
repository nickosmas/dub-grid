"use client";

import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  describeDepartedShift,
  describeShiftRequestResult,
  type ShiftRequestResultLines,
} from "@dubgrid/domain";
import { fetchShiftRequestStories } from "@/features/schedule/client";
import type { DepartedShiftEntry } from "@/lib/departed-shifts";
import { queryKeys } from "@/lib/query-keys";

const NO_DEPARTED_SHIFTS: DepartedShiftEntry[] = [];

/**
 * How each shift in a range came to its person through an approved request,
 * and which shifts left someone, worded for the organization's time zone.
 * Under shifts.all, so an approval's realtime invalidation refreshes it.
 */
export function useShiftRequestStories(
  orgId: string | null | undefined,
  range: { startDate: string; endDate: string },
  timeZone: string | null | undefined,
) {
  const query = useQuery({
    queryKey: [
      ...queryKeys.shifts.all(orgId ?? ""),
      "request-results",
      range.startDate,
      range.endDate,
    ],
    queryFn: () => fetchShiftRequestStories(orgId!, range),
    enabled: Boolean(orgId && range.startDate && range.endDate),
  });
  const resultsByShift = useMemo(() => {
    const lines = new Map<string, ShiftRequestResultLines>();
    for (const result of query.data?.results ?? []) {
      lines.set(
        `${result.employeeId}_${result.shiftKey}`,
        describeShiftRequestResult(result, timeZone),
      );
    }
    return lines;
  }, [query.data, timeZone]);
  const departedByCell = useMemo(() => {
    const byCell = new Map<string, DepartedShiftEntry[]>();
    for (const departed of query.data?.departed ?? []) {
      const key = `${departed.employeeId}_${departed.date}`;
      byCell.set(key, [
        ...(byCell.get(key) ?? []),
        {
          shiftKey: departed.shiftKey,
          shift: departed.shift,
          lines: describeDepartedShift(departed, timeZone),
        },
      ]);
    }
    return byCell;
  }, [query.data, timeZone]);
  const requestResultForShift = useCallback(
    (empId: string, shiftKey: string | null | undefined): ShiftRequestResultLines | null =>
      shiftKey ? (resultsByShift.get(`${empId}_${shiftKey}`) ?? null) : null,
    [resultsByShift],
  );
  const departedShiftsFor = useCallback(
    (empId: string, dateKey: string): DepartedShiftEntry[] =>
      departedByCell.get(`${empId}_${dateKey}`) ?? NO_DEPARTED_SHIFTS,
    [departedByCell],
  );
  return { requestResultForShift, departedShiftsFor, loaded: query.isSuccess };
}
