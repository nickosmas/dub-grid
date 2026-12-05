import { isNextShift, type NextShiftStart } from "@dubgrid/schedule-core";

/** A shift card's status line: live today, ahead, done, or away for an absence. */
export type HeroStatus = "active" | "upcoming" | "scheduled" | "away";

/** The status Home's shift card and the shift's detail both show. Times are "HH:MM". */
export function getHeroStatus({
  isAbsence,
  date,
  start,
  end,
  todayDate,
  now,
  nextShift,
}: {
  isAbsence: boolean;
  date: string;
  start: string | null;
  end: string | null;
  todayDate: string;
  now: string;
  /** Upcoming is only the next shift; undefined while that isn't known yet. */
  nextShift?: NextShiftStart | null;
}): HeroStatus {
  if (isAbsence) return "away";
  const ahead =
    nextShift === undefined || isNextShift(nextShift, date, start) ? "upcoming" : "scheduled";
  if (date > todayDate) return ahead;
  if (date < todayDate) return "scheduled";
  if (start && now < start) return ahead;
  // A shift that ends at or before its start crosses midnight: live until tomorrow.
  if (start && end && (end <= start || now < end)) return "active";
  return "scheduled";
}

/** The words on the status line. */
export function heroStatusLabel(status: HeroStatus): string {
  return status === "active"
    ? "On duty"
    : status === "away"
      ? "Away"
      : status === "upcoming"
        ? "Upcoming"
        : "Scheduled";
}

/**
 * Whether a card shows its status line. A finished shift (a past day, or
 * today once it has ended) shows none, as on web Home: the day already says
 * it is past, and "Scheduled" there read as if it were still to come.
 */
export function showsHeroStatus(
  status: HeroStatus | "empty",
  date: string,
  todayDate: string,
): boolean {
  return !(status === "scheduled" && date <= todayDate);
}
