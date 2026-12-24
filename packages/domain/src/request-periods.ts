import {
  countRequestsBy,
  soonestShiftDate,
  type SectionableRequest,
} from "./shift-request-sections";

/**
 * Long request lists read under a few big sections rather than a heading a
 * day, each row naming its own date (owner, 2026-12-21). What waits looks
 * ahead by its soonest shift; the past looks back by when it was answered, in
 * the Alerts list's words. Weeks run Sunday to Saturday; every date is the
 * organization's, `YYYY-MM-DD`.
 */
export interface RequestPeriod {
  key: string;
  title: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAY_MS = 86_400_000;

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
// Jan 1, 1970 was a Thursday: four days on, whole weeks start on Sundays.
const weekNumber = (day: number) => Math.floor((day + 4) / 7);

export function requestPeriodOf(date: string, today: string): RequestPeriod {
  const day = dayNumber(date);
  const now = dayNumber(today);
  // A one-day section names its date too (owner, 2026-12-23).
  const onDay = (name: string) =>
    `${name}, ${MONTHS[Number(date.slice(5, 7)) - 1]!.slice(0, 3)} ${Number(date.slice(8, 10))}`;
  if (day === now) return { key: "today", title: onDay("Today") };
  if (day === now + 1) return { key: "tomorrow", title: onDay("Tomorrow") };
  if (day === now - 1) return { key: "yesterday", title: onDay("Yesterday") };
  const weeks = weekNumber(day) - weekNumber(now);
  if (weeks === 0) {
    return day > now
      ? { key: "later-this-week", title: "Later this week" }
      : { key: "earlier-this-week", title: "Earlier this week" };
  }
  if (weeks === 1) return { key: "next-week", title: "Next week" };
  if (weeks === -1) return { key: "last-week", title: "Last week" };
  const month = MONTHS[Number(date.slice(5, 7)) - 1]!;
  const year = date.slice(0, 4);
  return { key: date.slice(0, 7), title: year === today.slice(0, 4) ? month : `${month} ${year}` };
}

export interface RequestPeriodGroup<T> extends RequestPeriod {
  /** How many it holds in all, loaded or not; null while that isn't known. */
  count: number | null;
  items: T[];
}

function groupByPeriod<T>(
  rows: readonly T[],
  today: string,
  dateOf: (row: T) => string,
): RequestPeriodGroup<T>[] {
  const groups = new Map<string, RequestPeriodGroup<T>>();
  for (const row of rows) {
    const period = requestPeriodOf(dateOf(row), today);
    const group = groups.get(period.key);
    if (group) group.items.push(row);
    else groups.set(period.key, { ...period, count: null, items: [row] });
  }
  return [...groups.values()];
}

/**
 * The shown requests under their soonest shift's section. `all` is the whole
 * filtered list, so a section says "46" while only 3 of them are shown.
 */
export function groupWaitingByPeriod<T extends SectionableRequest>(
  shown: readonly T[],
  all: readonly T[],
  today: string,
): RequestPeriodGroup<T>[] {
  const totals = countRequestsBy(all, (request) => [
    requestPeriodOf(soonestShiftDate(request), today).key,
  ]);
  return groupByPeriod(shown, today, soonestShiftDate).map((group) => ({
    ...group,
    count: totals.get(group.key) ?? group.items.length,
  }));
}

/**
 * Past requests, loaded in the order they were answered, under the section
 * that day falls in. A section still loading says no number, unless it is a
 * whole month `monthCounts` ("2026-11") already knows.
 */
export function groupPastByPeriod<T>(
  rows: readonly T[],
  {
    today,
    answeredOn,
    hasMore,
    monthCounts = {},
  }: {
    today: string;
    answeredOn: (row: T) => string;
    hasMore: boolean;
    monthCounts?: Readonly<Record<string, number>>;
  },
): RequestPeriodGroup<T>[] {
  const groups = groupByPeriod(rows, today, answeredOn);
  const lastWeekStart = (weekNumber(dayNumber(today)) - 1) * 7 - 4;
  const recentMonth = new Date(lastWeekStart * DAY_MS).toISOString().slice(0, 7);
  return groups.map((group, index) => {
    const known = !hasMore || index < groups.length - 1;
    // A month the recent sections share is only partly this group's.
    const whole = /^\d/.test(group.key) && group.key < recentMonth ? monthCounts[group.key] : null;
    return {
      ...group,
      count: known ? group.items.length : whole ? Math.max(whole, group.items.length) : null,
    };
  });
}
