import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { holidaysOn, type Holiday, type HolidayId } from "@dubgrid/domain";
import {
  addDaysToIsoDate,
  formatScheduleSpan,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryTitle,
  getScheduleRangeForDate,
  isDeletedScheduleHistory,
} from "@dubgrid/schedule-core";
import { readAbsenceName } from "./absence-name";
import {
  absenceDetails,
  absenceKind,
  aheadOf,
  calmLines,
  isHappyKind,
  kindScene,
  type TimeFrame,
} from "./absence-words";
import type { Headline } from "./headline";
import type { CalmScene } from "./scene";

/** A week with none of your work in it: nothing at all, or only absences. */
export type CalmWeekKind =
  | { kind: "free" }
  | {
      kind: "absent";
      /** Each absence's name, the one on the most days first. */
      names: string[];
      /** The days each name covers, in order. */
      datesByName: Record<string, string[]>;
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
  const datesByName: Record<string, string[]> = {};
  for (const entry of [...shown].sort((a, b) => a.date.localeCompare(b.date))) {
    (datesByName[getScheduleEntryTitle(entry)] ??= []).push(entry.date);
  }
  const names = Object.keys(datesByName).sort(
    (a, b) => datesByName[b]!.length - datesByName[a]!.length,
  );
  const calledOff = shown.some((entry) =>
    (entry.departedShifts ?? []).some((shift) => shift.role === "called_off"),
  );
  return { kind: "absent", names, datesByName, calledOff };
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

const FRAMES: Record<WeekTense, TimeFrame> = { past: "past", current: "present", ahead: "future" };

/** "Thursday" for one day, "Dec 14 - 18" for several. */
function datesOf(dates: readonly string[], todayDate: string): string {
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  if (first === last) {
    return new Date(`${first}T00:00:00Z`).toLocaleDateString("en-US", {
      weekday: "long",
      timeZone: "UTC",
    });
  }
  return formatScheduleSpan(first, last, todayDate);
}

/**
 * The calm sentences for a week with none of your work in it, in the voice of
 * its time frame, plainest first, and the quiet line naming each absence and
 * its days. Only a week still to come is glad about it, and only when every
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
}): Headline & { headlines: readonly string[]; scene: CalmScene } {
  const when = whichWeek(startDate, todayDate);
  const frame = FRAMES[tense];
  if (week.kind === "free") {
    const headlines = calmLines({
      kind: "free",
      frame,
      span: { unit: "week", when, days: 0 },
      holiday,
    });
    const lines = absenceDetails({ names: [], sentences: headlines, calledOff: false });
    return {
      headline: headlines[0]!,
      headlines,
      line: lines[0] ?? null,
      lines,
      reading: "none",
      scene: "other",
    };
  }
  const { names, datesByName, calledOff } = week;
  const kind = absenceKind(names, calledOff);
  const allDates = names.flatMap((name) => datesByName[name] ?? []);
  const headlines = calmLines({
    kind,
    frame,
    span: { unit: "week", when, days: allDates.length },
    ahead: aheadOf(
      allDates,
      todayDate,
      !allDates.includes(startDate),
      isHappyKind(kind) || kind === "timeoff",
    ),
    holiday,
  });
  // An absence that fills the week needs no dates: the week's own range says them.
  const fillsWeek = (dates: readonly string[]) => dates.length >= 7;
  const lines = absenceDetails({
    names: names.map((name) => {
      const dates = datesByName[name] ?? [];
      return { name, dates: fillsWeek(dates) ? null : datesOf(dates, todayDate) };
    }),
    sentences: headlines,
    calledOff,
  });
  return {
    headline: headlines[0]!,
    headlines,
    line: lines[0] ?? null,
    lines,
    reading: readAbsenceName(names[0]!),
    scene: kindScene(kind),
  };
}
