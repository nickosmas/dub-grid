import type { MobileScheduleRange } from "@dubgrid/contracts";
import { formatScheduleRange, getScheduleRangeForDate } from "@dubgrid/schedule-core";

/** "Nov 15 - Nov 21" as "Nov 15 - 21": a week inside one month needs its name once. */
export function compactSameMonthRange(label: string): string {
  return label.replace(/^(\S+) (\d+) - \1 (\d+)$/, "$1 $2 - $3");
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type WeekHeading = {
  /** Where the week lies: This week, Next week, Last week, In 2 weeks, 3 weeks ago. */
  title: string;
  /** The week's dates, under the title. */
  dates: string;
  isThisWeek: boolean;
};

/** "This week", "Next week", "In 3 weeks", "2 weeks ago": short at any distance. */
export function relativeWeekTitle(offset: number): string {
  if (offset === 0) return "This week";
  if (offset === 1) return "Next week";
  if (offset === -1) return "Last week";
  return offset > 0 ? `In ${offset} weeks` : `${-offset} weeks ago`;
}

/**
 * Home's title for the week on screen: always named by where it lies, so the
 * title stays short beside the header's controls, with its dates under it.
 */
export function getWeekHeading(
  range: MobileScheduleRange,
  todayDate: string,
  timeZone?: string | null,
): WeekHeading {
  const dates = compactSameMonthRange(formatScheduleRange(range, timeZone));
  const thisWeekStart = getScheduleRangeForDate(todayDate).startDate;
  const offset = Math.round((Date.parse(range.startDate) - Date.parse(thisWeekStart)) / WEEK_MS);
  return { title: relativeWeekTitle(offset), dates, isThisWeek: offset === 0 };
}

/** The day beside Home's week: "Today", or "Wednesday 25"; the week above names the month. */
export function formatSplitDayTitle(date: string, todayDate: string): string {
  if (date === todayDate) return "Today";
  const [year, month, day] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
  return `${weekday} ${day}`;
}

/**
 * "Sunday, 22": the day the Schedule split shows beside its month, which
 * already names the month.
 */
export function formatWeekdayDayTitle(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const weekday = new Date(year, month - 1, day).toLocaleDateString("en-US", { weekday: "long" });
  return `${weekday}, ${day}`;
}
