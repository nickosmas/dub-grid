import { isNextShift, type NextShiftStart } from "@dubgrid/schedule-core";

/**
 * A shift card's state: live today, ahead, done, or an absence. An absence
 * is never "Away": Away is only the staff status (owner, 2026-12-16).
 */
export type HeroStatus = "active" | "upcoming" | "scheduled" | "absence";

/** The states that carry a status line. */
export type ShownHeroStatus = "active" | "upcoming";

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
  if (isAbsence) return "absence";
  const ahead =
    nextShift === undefined || isNextShift(nextShift, date, start) ? "upcoming" : "scheduled";
  if (date > todayDate) return ahead;
  if (date < todayDate) return "scheduled";
  if (start && now < start) return ahead;
  // A shift that ends at or before its start crosses midnight: live until tomorrow.
  if (start && end && (end <= start || now < end)) return "active";
  return "scheduled";
}

/**
 * The shift card's heading while a request waits above it; with nothing to
 * answer the card leads Home alone and needs none.
 */
export function getMeHeroHeading(
  status: HeroStatus | "empty",
  hasRequestsAbove: boolean,
): string | null {
  if (!hasRequestsAbove || status === "empty") return null;
  if (status === "active") return "On now";
  if (status === "upcoming") return "Up next";
  return "Your schedule";
}

/** The words on the status line. */
export function heroStatusLabel(status: ShownHeroStatus): string {
  return status === "active" ? "On duty" : "Upcoming";
}

/**
 * Whether a card shows its status line: only Upcoming (your next shift) and
 * On duty (owner, 2026-12-05). Any other shift, ahead or done, has no status;
 * its day and time already say when it is. An absence names itself and has
 * none: it is not Away (owner, 2026-12-16).
 */
export function showsHeroStatus(status: HeroStatus | "empty"): status is ShownHeroStatus {
  return status === "active" || status === "upcoming";
}

/**
 * Each shift's own status on a day with more than one, so the card can say
 * which one is on duty. A break between them reads as neither on duty, and
 * only one reads Upcoming: when the next shift isn't known, the first that
 * hasn't started.
 */
export function getSegmentHeroStatuses({
  segments,
  date,
  todayDate,
  now,
  nextShift,
}: {
  segments: ReadonlyArray<{ start: string | null; end: string | null }>;
  date: string;
  todayDate: string;
  now: string;
  nextShift?: NextShiftStart | null;
}): HeroStatus[] {
  let upcomingTaken = false;
  return segments.map(({ start, end }) => {
    const status = getHeroStatus({ isAbsence: false, date, start, end, todayDate, now, nextShift });
    if (status !== "upcoming") return status;
    if (upcomingTaken) return "scheduled";
    upcomingTaken = true;
    return status;
  });
}
