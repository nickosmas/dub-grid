import { getIsoDateInTimeZone, hasShiftStartedAtTimeRanges } from "@dubgrid/schedule-core";
import type { TimeRange } from "@dubgrid/schedule-core";

/**
 * Names the organization's day and which of its shifts have started by `now`.
 * Two moments with the same key answer every "has it started" question about
 * whole days the same way, so the coverage check need only recompute when the
 * key changes, a few times a day, not on every clock tick (F-136).
 */
export function startedShiftsKey(input: {
  now: number;
  timeZone: string | null;
  rangesByShift: ReadonlyArray<readonly [number, ReadonlyArray<Pick<TimeRange, "start">>]>;
}): string {
  const now = new Date(input.now);
  const today = getIsoDateInTimeZone(now, input.timeZone);
  const started = input.rangesByShift
    .filter(([, timeRanges]) =>
      hasShiftStartedAtTimeRanges({ shiftDate: today, timeRanges, now, timeZone: input.timeZone }),
    )
    .map(([id]) => id)
    .sort((a, b) => a - b);
  return `${today}|${started.join(",")}`;
}
