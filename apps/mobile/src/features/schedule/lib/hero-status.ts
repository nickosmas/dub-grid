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
}: {
  isAbsence: boolean;
  date: string;
  start: string | null;
  end: string | null;
  todayDate: string;
  now: string;
}): HeroStatus {
  if (isAbsence) return "away";
  if (date > todayDate) return "upcoming";
  if (date < todayDate) return "scheduled";
  if (start && now < start) return "upcoming";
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
