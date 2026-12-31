import { formatPeopleRequestMoment } from "@dubgrid/domain";

export const weekdayOf = (value: string, timeZone: string | null) =>
  new Intl.DateTimeFormat("en-US", { weekday: "short", ...(timeZone ? { timeZone } : {}) }).format(
    new Date(value),
  );

/** "Dec 29" and "4:12 PM"; another year's day keeps its year. */
export function momentParts(
  value: string,
  timeZone: string | null,
): { date: string; time: string } {
  const moment = formatPeopleRequestMoment(value, timeZone);
  const cut = moment.lastIndexOf(", ");
  return { date: moment.slice(0, cut), time: moment.slice(cut + 2) };
}
