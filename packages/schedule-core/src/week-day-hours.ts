import { MAX_DAYS_IN_A_WEEK, WEEKLY_OVERTIME_HOURS } from "./hours-assembly";

/** Why a day of a week reads red: the day a limit breaks, and every one after it. */
export type DayLimit = "extra-day" | "passes-hours" | "past-hours";

/**
 * Each day of a Sunday-to-Saturday week marked from the day a limit breaks:
 * the sixth day worked, the day that carries the week past 40 hours, and any
 * day worked after that. A day off, or a day outside the period (null), is
 * never marked.
 */
export function weekDayLimits(hoursByDay: readonly (number | null)[]): (DayLimit | null)[] {
  let soFar = 0;
  let worked = 0;
  return hoursByDay.map((hours) => {
    if (hours == null || hours <= 0) return null;
    const before = soFar;
    soFar = Math.round((soFar + hours) * 10) / 10;
    worked += 1;
    if (worked > MAX_DAYS_IN_A_WEEK) return "extra-day";
    if (before >= WEEKLY_OVERTIME_HOURS) return "past-hours";
    if (soFar > WEEKLY_OVERTIME_HOURS) return "passes-hours";
    return null;
  });
}

/** How dark a worked day's square is: up to 4 hours, 8, 10, then longer. */
export type HoursShade = 1 | 2 | 3 | 4;

export function hoursShade(hours: number): HoursShade {
  if (hours <= 4) return 1;
  if (hours <= 8) return 2;
  if (hours <= 10) return 3;
  return 4;
}
