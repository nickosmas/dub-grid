import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  addDaysToIsoDate,
  formatCompactScheduleDate,
  formatScheduleSpan,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryTitle,
  isDeletedScheduleHistory,
} from "@dubgrid/schedule-core";
import { isHappyReading, readAbsenceName } from "./absence-name";
import { sceneFor, type CalmScene } from "./scene";

/** One day with no work in it, opened from a week. */
export type CalmDay = { headline: string; line: string | null; scene: CalmScene };

/**
 * The days an absence runs, "Dec 2 - 4", or null for one day alone, or where
 * the run reaches the edge of the days read and may go on past it.
 */
export function absenceRunDates(
  entries: readonly MobileScheduleEntry[],
  date: string,
  read: { startDate: string; endDate: string },
  todayDate: string,
): string | null {
  const nameByDate = new Map<string, string>();
  for (const entry of entries) {
    if (isDeletedScheduleHistory(entry) || getScheduleEntryAbsenceTypeId(entry) == null) continue;
    nameByDate.set(entry.date, getScheduleEntryTitle(entry));
  }
  const name = nameByDate.get(date);
  if (name == null) return null;
  const reach = (step: 1 | -1) => {
    let day = date;
    while (nameByDate.get(addDaysToIsoDate(day, step)) === name) day = addDaysToIsoDate(day, step);
    return day;
  };
  const first = reach(-1);
  const last = reach(1);
  if (first === last || first <= read.startDate || last >= read.endDate) return null;
  return formatScheduleSpan(first, last, todayDate);
}

/** An absence's day, worded alike before, on and after it. */
export function absenceDay({
  name,
  dates,
  calledOff,
}: {
  name: string;
  dates: string | null;
  calledOff: boolean;
}): CalmDay {
  const reading = readAbsenceName(name);
  const isHappy = !calledOff && isHappyReading(reading);
  return {
    headline: name,
    line: calledOff ? "Your call-off was approved." : dates,
    scene: sceneFor({
      headline: isHappy ? "Enjoy" : !calledOff && reading === "plain" ? "You're off" : "",
      reading,
    }),
  };
}

/** A day with nothing of yours on it. */
export function freeDay({
  date,
  todayDate,
  isPublished,
  away,
}: {
  date: string;
  todayDate: string;
  /** Somebody's schedule shows that week, so an empty day really is free. */
  isPublished: boolean;
  away: { returnDate: string | null } | null;
}): CalmDay {
  if (away && date >= todayDate && (away.returnDate == null || date < away.returnDate)) {
    return {
      headline: "You're away",
      line: away.returnDate ? `Back ${formatCompactScheduleDate(away.returnDate)}` : null,
      scene: "leave",
    };
  }
  if (!isPublished && date >= todayDate) {
    return {
      headline: "No shift yet",
      line: "Your shifts show here once they're published.",
      scene: "other",
    };
  }
  return {
    headline:
      date < todayDate ? "You were free" : date === todayDate ? "You're free today" : "You're free",
    line: null,
    scene: "off",
  };
}
