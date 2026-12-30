import type { SeriesFrequency, SeriesScope } from "@/types";
import { MAX_SERIES_OCCURRENCES } from "@/lib/constants";
import { iterateDateRange } from "@/lib/utils";

/** How far a series with no end date runs, as the server's `7 months` does. */
const OPEN_ENDED_SERIES_MONTHS = 7;

/** Generate recurring occurrence dates with UTC day arithmetic so DST cannot skip a day. */
export function generateSeriesDates(
  frequency: SeriesFrequency,
  daysOfWeek: number[] | null,
  startDate: string,
  endDate: string | null,
  maxOccurrences: number | null,
): string[] {
  const dates: string[] = [];
  const start = new Date(`${startDate}T00:00:00`);
  const cap = maxOccurrences ?? MAX_SERIES_OCCURRENCES;
  const maxEnd = endDate
    ? new Date(`${endDate}T00:00:00`)
    : new Date(start.getFullYear(), start.getMonth() + OPEN_ENDED_SERIES_MONTHS, start.getDate());
  const startDayOfWeek = new Date(
    Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()),
  ).getUTCDay();

  for (const { dateKey, dayOfWeek, dayIndex } of iterateDateRange(start, maxEnd)) {
    if (dates.length >= cap) break;

    const dayMatch =
      daysOfWeek === null || daysOfWeek.length === 0
        ? dayOfWeek === startDayOfWeek
        : daysOfWeek.includes(dayOfWeek);
    const include =
      frequency === "daily" ||
      (frequency === "weekly" && dayMatch) ||
      (frequency === "biweekly" && Math.floor(dayIndex / 7) % 2 === 0 && dayMatch);

    if (include) dates.push(dateKey);
  }

  return dates;
}

/** Why a series holds fewer days than was asked for, or null when it holds them all. */
export function describeSeriesCut({
  total,
  endDate,
  maxOccurrences,
  noun,
}: {
  total: number;
  endDate: string | null;
  maxOccurrences: number | null;
  noun: "shift" | "absence";
}): string | null {
  if (maxOccurrences != null && total >= maxOccurrences) return null;
  if (total >= MAX_SERIES_OCCURRENCES) {
    return `A series can hold ${MAX_SERIES_OCCURRENCES} ${noun}s, so this one stops there.`;
  }
  if (endDate == null && maxOccurrences != null) {
    return `A series with no end date runs ${OPEN_ENDED_SERIES_MONTHS} months, so this one stops there.`;
  }
  return null;
}

/**
 * The inclusive date range a series-wide scope reaches from the occurrence on
 * `date`; an omitted end is open. "this" is a single-cell write, not a series
 * write, so it has no range. Days before `today` are corrected, not drafted,
 * so no range starts before it; the server keeps the same bound (118).
 */
export function seriesScopeRange(
  scope: Exclude<SeriesScope, "this">,
  date: string,
  today: string,
): { fromDate: string; toDate?: string } {
  if (scope === "previous") return { fromDate: today, toDate: date };
  if (scope === "following") return { fromDate: date > today ? date : today };
  return { fromDate: today };
}
