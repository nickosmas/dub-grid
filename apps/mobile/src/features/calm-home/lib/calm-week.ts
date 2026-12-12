import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { holidaysOn, type Holiday, type HolidayId } from "@dubgrid/domain";
import {
  addDaysToIsoDate,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryTitle,
  getScheduleRangeForDate,
  isDeletedScheduleHistory,
} from "@dubgrid/schedule-core";
import { isHappyReading, normalizeAbsenceName, readAbsenceName } from "./absence-name";
import type { AbsenceReading } from "./absence-name";
import type { Headline } from "./headline";
import { sceneFor, type CalmScene } from "./scene";

/** A week with none of your work in it: nothing at all, or only absences. */
export type CalmWeekKind =
  | { kind: "free" }
  | {
      kind: "absent";
      /** Each absence's name, the one on the most days first. */
      names: string[];
      calledOff: boolean;
    };

export type WeekTense = "past" | "current" | "ahead";

/**
 * What a week holds when none of it is work, or null when any day has a
 * shift. A day with nothing scheduled sits beside absences without changing
 * what the week is.
 */
export function classifyCalmWeek(entries: readonly MobileScheduleEntry[]): CalmWeekKind | null {
  const shown = entries.filter((entry) => !isDeletedScheduleHistory(entry));
  if (shown.some((entry) => getScheduleEntryAbsenceTypeId(entry) == null)) return null;
  if (shown.length === 0) return { kind: "free" };
  const days = new Map<string, number>();
  for (const entry of [...shown].sort((a, b) => a.date.localeCompare(b.date))) {
    const name = getScheduleEntryTitle(entry);
    days.set(name, (days.get(name) ?? 0) + 1);
  }
  const names = [...days.keys()].sort((a, b) => days.get(b)! - days.get(a)!);
  const calledOff = shown.some((entry) =>
    (entry.departedShifts ?? []).some((shift) => shift.role === "called_off"),
  );
  return { kind: "absent", names, calledOff };
}

export function weekTense(range: { startDate: string; endDate: string }, todayDate: string) {
  return range.endDate < todayDate ? "past" : range.startDate > todayDate ? "ahead" : "current";
}

/** "this week", "next week", "last week", or "that week" further off. */
function whichWeek(startDate: string, todayDate: string): string {
  const thisWeek = getScheduleRangeForDate(todayDate).startDate;
  if (startDate === thisWeek) return "this week";
  if (startDate === addDaysToIsoDate(thisWeek, 7)) return "next week";
  if (startDate === addDaysToIsoDate(thisWeek, -7)) return "last week";
  return "that week";
}

const IN_SERVICE = /training|orientation|inservice|in service/;
const isLight = (reading: AbsenceReading) => isHappyReading(reading) || reading === "plain";

// Days that give way to a bigger one in the same week: Christmas over the
// first day of winter, and over its own eve.
const LESSER: ReadonlySet<HolidayId> = new Set([
  "leap_day",
  "spring",
  "summer",
  "fall",
  "winter",
  "christmas_eve",
]);

/** The holiday a week still to come is worth a word for, from today on. */
export function weekHoliday(
  range: { startDate: string; endDate: string },
  todayDate: string,
  timeZone?: string | null,
): Holiday | null {
  if (range.endDate < todayDate) return null;
  const holidays: Holiday[] = [];
  for (
    let date = range.startDate < todayDate ? todayDate : range.startDate;
    date <= range.endDate;
    date = addDaysToIsoDate(date, 1)
  ) {
    holidays.push(...holidaysOn(date, timeZone));
  }
  return holidays.find((holiday) => !LESSER.has(holiday.id)) ?? holidays[0] ?? null;
}

/**
 * The calm sentence for a week with none of your work in it, in the tense the
 * week is in. Only a week still to come says "Enjoy", and only when every
 * absence in it is a happy one.
 */
export function calmWeekHeadline({
  week,
  tense,
  startDate,
  todayDate,
  holiday = null,
}: {
  week: CalmWeekKind;
  tense: WeekTense;
  startDate: string;
  todayDate: string;
  holiday?: Pick<Holiday, "enjoy" | "gentle"> | null;
}): Headline & { scene: CalmScene } {
  const when = whichWeek(startDate, todayDate);
  const past = tense === "past";
  if (week.kind === "free") {
    const headline =
      !past && holiday ? holiday.enjoy : past ? `You were free ${when}` : `You're free ${when}`;
    return { headline, line: null, reading: "none", scene: "other" };
  }
  const { names, calledOff } = week;
  const name = names[0]!;
  const reading = readAbsenceName(name);
  const readings = names.map(readAbsenceName);
  const light = !calledOff && readings.every(isLight);
  const noShifts = `No shifts ${when}`;
  const inService = IN_SERVICE.test(normalizeAbsenceName(name));

  const ahead: Record<AbsenceReading, string> = {
    none: noShifts,
    unknown: noShifts,
    bereavement: "Take the time you need",
    leave: `You're on leave ${when}`,
    sick: holiday?.gentle ? `Take care ${holiday.gentle}` : "Take care",
    jury: `You have jury duty ${when}`,
    training: inService ? `You're in training ${when}` : noShifts,
    plain: light ? `You're off ${when}` : noShifts,
    vacation: light ? (holiday?.enjoy ?? "Enjoy your vacation!") : noShifts,
    holiday: light ? (holiday?.enjoy ?? "Enjoy your holiday!") : noShifts,
    off: light ? (holiday?.enjoy ?? "Enjoy your days off!") : noShifts,
  };
  const before: Record<AbsenceReading, string> = {
    none: noShifts,
    unknown: noShifts,
    bereavement: "You took the time you needed",
    leave: `You were on leave ${when}`,
    sick: `You were out sick ${when}`,
    jury: `You had jury duty ${when}`,
    training: inService ? `You were in training ${when}` : noShifts,
    plain: light ? `You were off ${when}` : noShifts,
    vacation: light ? `You were on vacation ${when}` : noShifts,
    holiday: light ? `You were off for the holiday ${when}` : noShifts,
    off: light ? `You had ${when} off` : noShifts,
  };
  const headline = calledOff ? noShifts : (past ? before : ahead)[reading];
  // The picture is the week's kind of time off, whichever tense it's told in.
  const scene = sceneFor({
    headline: light && isHappyReading(reading) ? "Enjoy" : ahead[reading],
    reading,
  });
  const said = normalizeAbsenceName(headline);
  const unsaid = names.filter((each) => {
    const normal = normalizeAbsenceName(each);
    // "Enjoy your days off!" says a day off absence by any of its names.
    const saysOff = each === name && reading === "off" && headline.startsWith("Enjoy");
    return !saysOff && normal !== "" && !said.includes(normal);
  });
  const line = [unsaid.join(", "), calledOff && !past ? "Your call-off was approved." : null]
    .filter(Boolean)
    .join(". ");
  return { headline, line: line || null, reading, scene };
}
