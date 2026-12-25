import type { MobileScheduleEntry } from "@dubgrid/contracts";
import type { HolidayArt, SpokenHoliday } from "@dubgrid/domain";
import {
  addDaysToIsoDate,
  formatCompactScheduleDate,
  formatScheduleSpan,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryTitle,
  isDeletedScheduleHistory,
} from "@dubgrid/schedule-core";
import {
  absenceDetails,
  absenceKind,
  aheadOf,
  calmLines,
  isHappyKind,
  isLongWeekend,
  kindScene,
  timeFrame,
} from "./absence-words";
import type { CalmScene } from "./scene";

/** One day with no work in it, opened from a week. */
export type CalmDay = {
  /** The plainest of `headlines`. */
  headline: string;
  /** Every sentence that may be dealt, one each time the page opens. */
  headlines: readonly string[];
  line: string | null;
  /** The quiet line under each of `headlines`. */
  lines?: ReadonlyArray<string | null>;
  scene: CalmScene;
  /** The holiday whose scene the picture is, only beside the sentence that wishes it. */
  accent?: HolidayArt | null;
};

/**
 * The holiday a calm day's picture is of: a day's own, or the holidays' from
 * Dec 20 to 30, only beside the sentence that wishes it. Words beside a
 * holiday's picture always speak of the holiday (owner, 2026-12-20).
 */
export function accentFor(
  holiday: SpokenHoliday | null,
  said: { headline: string },
): HolidayArt | undefined {
  return holiday && said.headline === holiday.enjoy ? holiday.id : undefined;
}

type Run = { first: string; last: string };

/**
 * The days an absence runs, or null for one day alone, or where the run
 * reaches the edge of the days read and may go on past it.
 */
export function absenceRun(
  entries: readonly MobileScheduleEntry[],
  date: string,
  read: { startDate: string; endDate: string },
): Run | null {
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
  return { first, last };
}

/** Every day from `first` to `last`. */
function daysOf({ first, last }: Run): string[] {
  const days: string[] = [];
  for (let day = first; day <= last; day = addDaysToIsoDate(day, 1)) days.push(day);
  return days;
}

/**
 * An absence's day, in the voice of its time frame: looking back, in the
 * moment, or looking ahead. The quiet line under it names the absence as the
 * organization spells it, with the days it runs.
 */
export function absenceDay({
  name,
  date,
  todayDate,
  run,
  calledOff,
  holiday = null,
}: {
  name: string;
  date: string;
  todayDate: string;
  run: Run | null;
  calledOff: boolean;
  /** A day worth a word on this one, for a day still to come. */
  holiday?: SpokenHoliday | null;
}): CalmDay {
  const kind = absenceKind([name], calledOff);
  const frame = timeFrame({ startDate: date, endDate: date }, todayDate);
  const days = run ? daysOf(run) : [date];
  const ahead = aheadOf(
    [date],
    todayDate,
    days[0] === date,
    (isHappyKind(kind) || kind === "timeoff") && isLongWeekend(days),
  );
  const dayOf = days.indexOf(date) + 1;
  const headlines = calmLines({
    kind,
    frame,
    span: { unit: "day" },
    ahead: ahead && { ...ahead, dayOf: dayOf > 1 ? dayOf : null },
    holiday,
  });
  const lines = absenceDetails({
    names: [{ name, dates: run ? formatScheduleSpan(run.first, run.last, todayDate) : null }],
    sentences: headlines,
    calledOff,
  });
  return {
    headline: headlines[0]!,
    headlines,
    line: lines[0] ?? null,
    lines,
    scene: kindScene(kind),
    accent: accentFor(holiday, { headline: headlines[0]! }),
  };
}

/** A day with nothing of yours on it. */
export function freeDay({
  date,
  todayDate,
  isPublished,
  away,
  holiday = null,
}: {
  date: string;
  todayDate: string;
  /** Somebody's schedule shows that week, so an empty day really is free. */
  isPublished: boolean;
  away: { returnDate: string | null } | null;
  holiday?: SpokenHoliday | null;
}): CalmDay {
  if (away && date >= todayDate && (away.returnDate == null || date < away.returnDate)) {
    const headline = "You're away";
    return {
      headline,
      headlines: [headline],
      line: away.returnDate ? `Back ${formatCompactScheduleDate(away.returnDate)}` : null,
      scene: "leave",
    };
  }
  if (!isPublished && date >= todayDate) {
    return {
      headline: "No shift yet",
      headlines: [
        "No shift yet",
        "That day's schedule is still cooking",
        "This schedule is still in the oven",
        "Shifts are still simmering",
      ],
      line: "Your shifts show here once they're published.",
      scene: "other",
    };
  }
  const headlines = calmLines({
    kind: "free",
    frame: timeFrame({ startDate: date, endDate: date }, todayDate),
    span: { unit: "day" },
    ahead: aheadOf([date], todayDate, true, true),
    holiday,
  });
  const lines = absenceDetails({ names: [], sentences: headlines, calledOff: false });
  return {
    headline: headlines[0]!,
    headlines,
    line: lines[0] ?? null,
    lines,
    scene: "off",
    accent: accentFor(holiday, { headline: headlines[0]! }),
  };
}
