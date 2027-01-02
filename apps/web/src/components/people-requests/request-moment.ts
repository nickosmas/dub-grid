import { formatPeopleRequestMoment } from "@dubgrid/domain";

export const weekdayOf = (value: string, timeZone: string | null) =>
  new Intl.DateTimeFormat("en-US", { weekday: "short", ...(timeZone ? { timeZone } : {}) }).format(
    new Date(value),
  );

// Under 11 months, a month and day can only be the last one.
const YEAR_NEEDED_AFTER_MS = 330 * 24 * 60 * 60 * 1000;

/** "Dec 29" and "4:12 PM" for a row's narrow column; a day long past keeps its year. */
export function momentParts(
  value: string,
  timeZone: string | null,
  now: Date = new Date(),
): { date: string; time: string } {
  const moment = formatPeopleRequestMoment(value, timeZone);
  const cut = moment.lastIndexOf(", ");
  const date = moment.slice(0, cut);
  const isRecent = Math.abs(now.getTime() - Date.parse(value)) < YEAR_NEEDED_AFTER_MS;
  return { date: isRecent ? date.replace(/, \d{4}$/, "") : date, time: moment.slice(cut + 2) };
}
