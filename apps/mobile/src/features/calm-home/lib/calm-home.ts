import type { MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import { holidaysOn, isHolidaySeason, type Holiday, type HolidayArt } from "@dubgrid/domain";
import {
  addDaysToIsoDate,
  findNextShiftStart,
  formatCompactScheduleDate,
  formatScheduleSpan,
  formatScheduleTimeValue,
  getFeaturedMeScheduleSegment,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryEndTime,
  getScheduleEntrySegments,
  getScheduleEntryStartTime,
  getScheduleEntryTitle,
  getScheduleRangeForDate,
  isDeletedScheduleHistory,
  type NextShiftStart,
} from "@dubgrid/schedule-core";
import { absenceDay, absenceRun } from "./calm-day";
import { calmWeekHeadline, classifyCalmWeek, weekHoliday, weekTense } from "./calm-week";
import { readAbsenceName, type AbsenceReading } from "./absence-name";
import { absenceHeadline, leftEarlyHeadline, workDoneHeadline, type Headline } from "./headline";
import { NEXT_SHIFT_LABEL } from "./pill-words";
import type { CalmScene } from "./scene";
import { sceneFor } from "./scene";

/** Home on a phone for a day with no work in it. */
export type CalmHome = {
  /** The plainest of `headlines`. */
  headline: string;
  /** Every sentence that may be dealt, one each time Home opens, like the picture. */
  headlines?: readonly string[];
  line: string | null;
  /** The quiet line under each of `headlines`. */
  lines?: ReadonlyArray<string | null>;
  scene: CalmScene;
  /** The pill at the foot of the page, which opens the week holding that shift. */
  next: { label: string; when: string; date: string } | null;
  /** Nothing scheduled all week, so there is no week to list. */
  isWeekEmpty: boolean;
  /** The sentence is about the week on screen, not today, so the page names that week. */
  isWeek?: boolean;
  /** The holiday's touch on the picture: beside a sentence that enjoys it, or the holidays' on a happy late-December day. */
  accent?: HolidayArt | null;
  /** The day whose season the picture shows, when it isn't today's. */
  seasonDate?: string;
  /** A week not published yet: Team has nothing to show either, so no My schedule | Team. */
  isUnpublished?: boolean;
};

export type CalmHomeInput = {
  /** "YYYY-MM-DD" and "HH:MM" in the organization's time zone. */
  todayDate: string;
  currentTime: string;
  linkedEmployeeId: string;
  /** The viewer's own days in the week on screen, which holds today. */
  weekEntries: readonly MobileScheduleEntry[];
  /** The viewer's own days from today on, as far ahead as was read. */
  aheadEntries: readonly MobileScheduleEntry[];
  /** The last day of `aheadEntries`: an absence reaching it may go on. */
  aheadEndDate: string;
  requests: readonly MobileShiftRequest[];
  /** Set while the viewer is Away, with their return date when it's known. */
  away: { returnDate: string | null } | null;
  /** The organization's, for the days the seasons turn. */
  timeZone?: string | null;
};

const UNTIMED = "99:99";
const EVENING_HOUR = 17;
const NIGHT_END_HOUR = 4;

const nonBreaking = (text: string) => text.replace(/ /g, " ");

function weekdayOf(isoDate: string, weekday: "long" | "short" = "long"): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday,
    timeZone: "UTC",
  });
}

function shortDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

const isWithinAWeek = (isoDate: string, todayDate: string) =>
  isoDate <= addDaysToIsoDate(todayDate, 6);

/** "Today, 11:00 AM", "Tomorrow, 7:00 AM", "Monday, 7:00 AM", "Tue, Dec 29, 7:00 AM". */
export function formatShiftWhen(shift: NextShiftStart, todayDate: string): string {
  const day =
    shift.date === todayDate
      ? "Today"
      : shift.date === addDaysToIsoDate(todayDate, 1)
        ? "Tomorrow"
        : isWithinAWeek(shift.date, todayDate)
          ? weekdayOf(shift.date)
          : formatCompactScheduleDate(shift.date);
  return shift.time === UNTIMED ? day : `${day}, ${formatScheduleTimeValue(shift.time)}`;
}

const absenceNameOf = (entry: MobileScheduleEntry | undefined): string | null =>
  entry && getScheduleEntryAbsenceTypeId(entry) != null ? getScheduleEntryTitle(entry) : null;

// The days a late-December calm page wears the holidays: free, off or away
// for something happy. Sickness, grief and leave stay as they are.
const SEASON_READINGS = new Set<AbsenceReading>(["none", "off", "plain", "vacation", "holiday"]);

/**
 * The touch a calm day's picture carries: a holiday's own beside the sentence
 * that enjoys it, otherwise the holidays' from Dec 20 to 30, as Home's top
 * wears them (owner, 2026-12-20).
 */
function accentFor(
  holiday: Holiday | null,
  said: Pick<Headline, "headline" | "reading">,
  todayDate: string,
  calledOff = false,
): HolidayArt | undefined {
  if (holiday && said.headline === holiday.enjoy) return holiday.id;
  if (!calledOff && isHolidaySeason(todayDate) && SEASON_READINGS.has(said.reading)) {
    return "holidays";
  }
  return undefined;
}

function dayHeadline(
  byDate: ReadonlyMap<string, MobileScheduleEntry>,
  { todayDate, aheadEndDate }: CalmHomeInput,
  calledOff: boolean,
  holiday: Holiday | null,
): Headline {
  const names: string[] = [];
  for (let date = todayDate; ; date = addDaysToIsoDate(date, 1)) {
    const name = absenceNameOf(byDate.get(date));
    if (name == null) break;
    names.push(name);
  }
  const lastDate = addDaysToIsoDate(todayDate, Math.max(names.length - 1, 0));
  // Past what was read the run's end isn't known, so no end is claimed.
  const isRun = names.length > 1 && lastDate < aheadEndDate;
  if (!isRun) {
    return absenceHeadline({
      names: names.length > 1 ? names : [names[0] ?? ""],
      until: null,
      dates: null,
      calledOff,
      holiday,
    });
  }
  const other = names.findIndex((name) => name !== names[0]);
  const ownDays = other === -1 ? names.length : other;
  return absenceHeadline({
    names,
    until: isWithinAWeek(lastDate, todayDate)
      ? weekdayOf(lastDate)
      : nonBreaking(shortDate(lastDate)),
    dates:
      ownDays === 1
        ? null
        : formatScheduleSpan(todayDate, addDaysToIsoDate(todayDate, ownDays - 1), todayDate),
    calledOff,
    holiday,
  });
}

const MINUTES_IN_DAY = 24 * 60;

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
}

/** Minutes from the midnight before `start`; a time before `start` falls after the next one. */
function minutesFrom(start: string, time: string): number {
  const minutes = minutesOf(time);
  return minutes < minutesOf(start) ? minutes + MINUTES_IN_DAY : minutes;
}

type Missing = {
  kind: "starts_later" | "left";
  name: string;
  /** When they start, or when they left: "HH:MM", in minutes from the shift's own midnight. */
  time: string;
  minutes: number;
  shiftDate: string;
};

/** The part of a shift an absence covers, while it's being missed. */
function missingNow(entry: MobileScheduleEntry | undefined, now: number): Missing | null {
  const beside = entry?.presentation?.restOfDayAbsence;
  if (!entry || !beside?.startTime || !beside.endTime) return null;
  const from = beside.startTime.slice(0, 5);
  const to = beside.endTime.slice(0, 5);
  const shared = { name: beside.name || beside.label, shiftDate: entry.date };
  if (beside.arrivedLate) {
    const until = minutesFrom(from, to);
    return now < until ? { ...shared, kind: "starts_later", time: to, minutes: until } : null;
  }
  const left = minutesFrom(getScheduleEntryStartTime(entry) ?? from, from);
  return now >= left ? { ...shared, kind: "left", time: from, minutes: left } : null;
}

const isWorked = (entry: MobileScheduleEntry | undefined): entry is MobileScheduleEntry =>
  entry != null && getScheduleEntryAbsenceTypeId(entry) == null;

/**
 * When the last of a day's shifts ends, "HH:MM", once every one of them has
 * set hours that end that same day; null while any runs past midnight or has
 * no set end, since those keep the day's work going.
 */
export function lastShiftEnd(entry: MobileScheduleEntry): string | null {
  const segments = getScheduleEntrySegments(entry);
  if (segments.length === 0) return null;
  let last: string | null = null;
  for (const segment of segments) {
    const start = (segment.startTime ?? getScheduleEntryStartTime(entry))?.slice(0, 5);
    const end = (segment.endTime ?? getScheduleEntryEndTime(entry))?.slice(0, 5);
    if (!start || !end || end <= start) return null;
    if (last == null || end > last) last = end;
  }
  return last;
}

/**
 * The calm Home for right now, or null when there's work today, or a shift
 * from last night still running, and Home shows as usual.
 */
export function buildCalmHome(input: CalmHomeInput): CalmHome | null {
  const { todayDate, linkedEmployeeId } = input;
  const currentTime = input.currentTime.slice(0, 5);
  const byDate = new Map<string, MobileScheduleEntry>();
  for (const entry of [...input.aheadEntries, ...input.weekEntries]) {
    if (!isDeletedScheduleHistory(entry)) byDate.set(entry.date, entry);
  }
  const entries = [...byDate.values()];
  const today = byDate.get(todayDate);
  const now = minutesOf(currentTime);
  const yesterday = byDate.get(addDaysToIsoDate(todayDate, -1));
  const missingLastNight = isWorked(yesterday) ? missingNow(yesterday, now + MINUTES_IN_DAY) : null;
  if (isWorked(yesterday) && missingLastNight?.kind !== "left") {
    const lastNight = getFeaturedMeScheduleSegment({
      entries: [yesterday],
      selectedDate: todayDate,
      todayDate,
      currentTime,
    });
    if (lastNight.status === "active") return null;
  }
  const missingToday = isWorked(today) ? missingNow(today, now) : null;
  const missing = isWorked(today) ? missingToday : missingLastNight;

  if (missing?.kind === "starts_later") {
    const days = Math.floor(missing.minutes / MINUTES_IN_DAY);
    const date = addDaysToIsoDate(missing.shiftDate, days);
    return {
      headline: `You start at ${nonBreaking(formatScheduleTimeValue(missing.time))}`,
      line: `${missing.name} until then`,
      scene: "other",
      next: {
        label: "Your shift",
        when: formatShiftWhen({ date, time: missing.time }, todayDate),
        date: missing.shiftDate,
      },
      isWeekEmpty: false,
    };
  }
  // Once today's last shift has ended, the rest of the day is free (owner, 2026-12-16).
  const workEnd = isWorked(today) && !missing ? lastShiftEnd(today) : null;
  const workDone = workEnd != null && currentTime >= workEnd;
  if (isWorked(today) && !missing && !workDone) return null;

  // Someone who left early takes no more work that day.
  const nextStart = findNextShiftStart(
    entries.filter((entry) => entry.date > todayDate),
    todayDate,
    currentTime,
  );
  const next = nextStart
    ? { label: NEXT_SHIFT_LABEL, when: formatShiftWhen(nextStart, todayDate), date: nextStart.date }
    : null;
  const isWeekEmpty = !input.weekEntries.some((entry) => !isDeletedScheduleHistory(entry));

  // Leaving last night's shift is past by morning; today speaks for itself.
  if (missing?.kind === "left" && (missing === missingToday || isNight(currentTime))) {
    const said = leftEarlyHeadline(missing.name, formatScheduleTimeValue(missing.time));
    return { ...calm(said, currentTime), next, isWeekEmpty };
  }
  if (workDone) {
    const ahead = nextAbsenceAhead(entries, input);
    if (ahead) return { ...ahead, next, isWeekEmpty };
    const holiday = holidaysOn(todayDate, input.timeZone)[0] ?? null;
    const said = workDoneHeadline({
      endedAt: formatScheduleTimeValue(workEnd),
      shifts: getScheduleEntrySegments(today!).length,
      holiday,
    });
    const accent = accentFor(holiday, said, todayDate);
    return { ...calm(said, currentTime), next, isWeekEmpty, accent };
  }
  if (input.away) {
    const { returnDate } = input.away;
    return {
      headline: "You're away",
      line: returnDate ? `Back ${formatCompactScheduleDate(returnDate)}` : null,
      scene: "leave",
      next,
      isWeekEmpty,
    };
  }

  const calledOff =
    (today?.departedShifts ?? []).some((shift) => shift.role === "called_off") ||
    input.requests.some(
      (request) =>
        request.type === "calloff" &&
        request.status === "approved" &&
        request.requesterEmpId === linkedEmployeeId &&
        request.requesterShiftDate === todayDate,
    );
  if (isWeekEmpty && !today && !calledOff) {
    const week = getScheduleRangeForDate(todayDate);
    const free = freeWeek(week, todayDate, next, input.timeZone);
    const named = weekHoliday(week, todayDate, input.timeZone);
    return {
      ...free,
      next,
      isWeekEmpty,
      accent: accentFor(named, { headline: free.headline, reading: "none" }, todayDate),
    };
  }
  const holiday = holidaysOn(todayDate, input.timeZone)[0] ?? null;
  const said = dayHeadline(byDate, input, calledOff, holiday);
  const accent = accentFor(holiday, said, todayDate, calledOff);
  return { ...calm(said, currentTime), next, isWeekEmpty, accent };
}

/**
 * When the next thing on the schedule after today is an absence, the page
 * looks ahead to it in its own kind's voice (owner, 2026-12-16): "Your day
 * off is tomorrow", "Vacation starts Friday". The quiet line names it with
 * its days; null when the next thing is a shift or nothing.
 */
function nextAbsenceAhead(
  entries: readonly MobileScheduleEntry[],
  { todayDate, aheadEndDate, timeZone }: CalmHomeInput,
): Pick<CalmHome, "headline" | "headlines" | "line" | "lines" | "scene" | "accent"> | null {
  const following = entries
    .filter((entry) => entry.date > todayDate)
    .sort((left, right) => left.date.localeCompare(right.date))[0];
  const name = absenceNameOf(following);
  if (!following || name == null) return null;
  const run = absenceRun(entries, following.date, { startDate: todayDate, endDate: aheadEndDate });
  const holiday = holidaysOn(following.date, timeZone)[0] ?? null;
  const said = absenceDay({
    name,
    date: following.date,
    todayDate,
    run,
    calledOff: false,
    holiday,
  });
  const line = run ? said.line : `${name} · ${formatCompactScheduleDate(following.date)}`;
  return {
    headline: said.headline,
    headlines: said.headlines,
    line,
    lines: said.headlines.map(() => line),
    scene: said.scene,
    accent: accentFor(
      holiday,
      { headline: said.headline, reading: readAbsenceName(name) },
      todayDate,
    ),
  };
}

type Week = { startDate: string; endDate: string };
type Next = CalmHome["next"];

/** A week nobody has published yet: honest that it may fill, with a smile. */
const UNPUBLISHED_WEEK = [
  "No shifts yet",
  "Your schedule is still cooking",
  "This schedule is still in the oven",
  "Shifts are still simmering",
  "The schedule is still brewing",
];

/** A week with nothing of yours in it; one still to come may not be published yet. */
function freeWeek(
  week: Week,
  todayDate: string,
  next: Next,
  timeZone: string | null | undefined,
): Pick<CalmHome, "headline" | "headlines" | "line" | "lines" | "scene" | "isUnpublished"> {
  const tense = weekTense(week, todayDate);
  // A shift after the week says its schedule is already out.
  const mayBeUnpublished = tense !== "past" && !(next && next.date > week.endDate);
  if (mayBeUnpublished) {
    // An empty week nobody has published promises nothing: it may yet fill.
    return {
      headline: UNPUBLISHED_WEEK[0]!,
      headlines: UNPUBLISHED_WEEK,
      line: "Your shifts show here once they're published.",
      scene: "other",
      isUnpublished: true,
    };
  }
  const said = calmWeekHeadline({
    week: { kind: "free" },
    tense,
    startDate: week.startDate,
    todayDate,
    holiday: weekHoliday(week, todayDate, timeZone),
  });
  return {
    headline: said.headline,
    headlines: said.headlines,
    line: said.line,
    lines: said.lines,
    scene: said.scene,
  };
}

export type CalmWeekInput = {
  todayDate: string;
  currentTime: string;
  /** A week that doesn't hold today: today's is the day's own calm page. */
  week: Week;
  /** The viewer's own days in that week. */
  weekEntries: readonly MobileScheduleEntry[];
  /** The viewer's own days from today on, for the next shift. */
  aheadEntries: readonly MobileScheduleEntry[];
  timeZone?: string | null;
};

/**
 * The calm Home for another week on screen with none of your work in it,
 * nothing at all or only absences, or null when it holds a shift.
 */
export function buildCalmWeek(input: CalmWeekInput): CalmHome | null {
  const { todayDate, week, timeZone } = input;
  if (week.startDate <= todayDate && todayDate <= week.endDate) return null;
  const kind = classifyCalmWeek(input.weekEntries);
  if (!kind) return null;
  const nextStart = findNextShiftStart(
    input.aheadEntries.filter(
      (entry) => entry.date > todayDate && !isDeletedScheduleHistory(entry),
    ),
    todayDate,
    input.currentTime.slice(0, 5),
  );
  const next = nextStart
    ? { label: NEXT_SHIFT_LABEL, when: formatShiftWhen(nextStart, todayDate), date: nextStart.date }
    : null;
  const isWeekEmpty = kind.kind === "free";
  // The picture is that week's season: a week in October never shows snow.
  const seasonDate = addDaysToIsoDate(week.startDate, 3);
  if (isWeekEmpty) {
    return {
      ...freeWeek(week, todayDate, next, timeZone),
      next,
      isWeekEmpty,
      isWeek: true,
      seasonDate,
    };
  }
  const said = calmWeekHeadline({
    week: kind,
    tense: weekTense(week, todayDate),
    startDate: week.startDate,
    todayDate,
    holiday: weekHoliday(week, todayDate, timeZone),
  });
  return {
    headline: said.headline,
    headlines: said.headlines,
    line: said.line,
    lines: said.lines,
    scene: said.scene,
    next,
    isWeekEmpty,
    isWeek: true,
    seasonDate,
  };
}

const isNight = (time: string) => Number(time.slice(0, 2)) < NIGHT_END_HOUR;

function calm(
  said: Headline,
  currentTime: string,
): Pick<CalmHome, "headline" | "headlines" | "line" | "lines" | "scene"> {
  const isEvening = Number(currentTime.slice(0, 2)) >= EVENING_HOUR || isNight(currentTime);
  // Court and classes are daytime things, so "tonight" never fits them.
  const isDaytime = said.reading === "jury" || said.reading === "training";
  const atHour = (headline: string) =>
    isEvening && !isDaytime ? headline.replace(/today$/, "tonight") : headline;
  return {
    headline: atHour(said.headline),
    headlines: said.headlines?.map(atHour),
    line: said.line,
    lines: said.lines,
    scene: sceneFor(said),
  };
}
