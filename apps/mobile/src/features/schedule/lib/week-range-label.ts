import type { MobileScheduleRange } from "@dubgrid/contracts";
import { formatScheduleSpan, getScheduleRangeForDate } from "@dubgrid/schedule-core";
import type { AppIconName } from "../../../shared/components/app-icons";
import { getScheduleMonthStartDate } from "./schedule";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type WeekHeading = {
  /** Where the week lies: This week, Next week, Last week, In 2 weeks, 3 weeks ago. */
  title: string;
  /** The week's dates, under the title; the rows below keep their weekdays. */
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
export function getWeekHeading(range: MobileScheduleRange, todayDate: string): WeekHeading {
  const dates = formatScheduleSpan(range.startDate, range.endDate, todayDate);
  const thisWeekStart = getScheduleRangeForDate(todayDate).startDate;
  const offset = Math.round((Date.parse(range.startDate) - Date.parse(thisWeekStart)) / WEEK_MS);
  return { title: relativeWeekTitle(offset), dates, isThisWeek: offset === 0 };
}

/** "Who's working next week", "Who worked last week": the row under a week with none of your shifts. */
export function whoIsWorkingTitle(range: MobileScheduleRange, todayDate: string): string {
  const { title } = getWeekHeading(range, todayDate);
  const week = `${title.charAt(0).toLowerCase()}${title.slice(1)}`;
  return `${range.endDate < todayDate ? "Who worked" : "Who's working"} ${week}`;
}

/** Which way today lies from the day, week or month on screen, named by its first date. */
export function todayLies(shownDate: string, todayDate: string): "ahead" | "behind" {
  return shownDate < todayDate ? "ahead" : "behind";
}

/** The same for a month with a day chosen in it: this month goes by the chosen day. */
export function todayLiesFromMonth(monthStart: string, selectedDate: string, todayDate: string) {
  const isThisMonth = monthStart === getScheduleMonthStartDate(todayDate);
  return todayLies(isThisMonth ? selectedDate : monthStart, todayDate);
}

/** The Today button's arrow, which turns the way today lies. */
export const TODAY_ICON: Record<ReturnType<typeof todayLies>, AppIconName> = {
  ahead: "aheadToToday",
  behind: "backToToday",
};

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
