import { getIsoDateInTimeZone, hasShiftStartedAtTimeRanges } from "@dubgrid/schedule-core";
import type { TimeRange } from "@dubgrid/schedule-core";

interface StartedShiftsInput {
  now: number;
  timeZone: string | null;
  rangesByShift: ReadonlyArray<readonly [number, ReadonlyArray<Pick<TimeRange, "start">>]>;
}

function startedToday(input: StartedShiftsInput): { today: string; started: Set<number> } {
  const now = new Date(input.now);
  const today = getIsoDateInTimeZone(now, input.timeZone);
  const started = input.rangesByShift
    .filter(([, timeRanges]) =>
      hasShiftStartedAtTimeRanges({ shiftDate: today, timeRanges, now, timeZone: input.timeZone }),
    )
    .map(([id]) => id);
  return { today, started: new Set(started) };
}

/**
 * Names the organization's day and which of its shifts have started by `now`.
 * Two moments with the same key answer every "has it started" question about
 * whole days the same way, so the coverage check need only recompute when the
 * key changes, a few times a day, not on every clock tick (F-136).
 */
export function startedShiftsKey(input: StartedShiftsInput): string {
  const { today, started } = startedToday(input);
  return `${today}|${[...started].sort((a, b) => a - b).join(",")}`;
}

/** Whether a shift on a date had started by `now`, with the clock read once for many asks. */
export function startedShiftsAt(
  input: StartedShiftsInput,
): (dateKey: string, shiftId: number) => boolean {
  const { today, started } = startedToday(input);
  return (dateKey, shiftId) => dateKey < today || (dateKey === today && started.has(shiftId));
}
