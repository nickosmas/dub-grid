import type { MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import {
  addDaysToIsoDate,
  findNextShiftStart,
  formatCompactScheduleDate,
  formatScheduleSpan,
  formatScheduleTimeValue,
  getFeaturedMeScheduleSegment,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryTitle,
  isDeletedScheduleHistory,
  type NextShiftStart,
} from "@dubgrid/schedule-core";
import { absenceHeadline, leftEarlyHeadline, type Headline } from "./headline";
import type { CalmScene } from "./scene";
import { sceneFor } from "./scene";

/** Home on a phone for a day with no work in it. */
export type CalmHome = {
  headline: string;
  line: string | null;
  scene: CalmScene;
  /** The pill under the headline, which opens that shift. */
  next: { label: string; when: string; date: string } | null;
  /** Nothing scheduled all week, so there is no week to list. */
  isWeekEmpty: boolean;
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

function dayHeadline(
  byDate: ReadonlyMap<string, MobileScheduleEntry>,
  { todayDate, aheadEndDate }: CalmHomeInput,
  calledOff: boolean,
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
        ? shortDate(todayDate)
        : formatScheduleSpan(todayDate, addDaysToIsoDate(todayDate, ownDays - 1), todayDate),
    calledOff,
  });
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
  const isWorkedToday = today != null && getScheduleEntryAbsenceTypeId(today) == null;
  const beside = isWorkedToday ? today.presentation?.restOfDayAbsence : null;
  const besideName = beside ? beside.name || beside.label : "";
  const isTimedToday = beside?.startTime && beside.endTime && beside.startTime < beside.endTime;
  const startsLater =
    isTimedToday && beside.arrivedLate === true && currentTime < beside.endTime!.slice(0, 5);
  const hasLeft =
    isTimedToday && beside.arrivedLate !== true && currentTime >= beside.startTime!.slice(0, 5);

  if (startsLater && beside?.endTime) {
    const time = beside.endTime.slice(0, 5);
    return {
      headline: `You start at ${nonBreaking(formatScheduleTimeValue(time))}`,
      line: `${besideName} until then`,
      scene: "hills",
      next: {
        label: "Your shift",
        when: formatShiftWhen({ date: todayDate, time }, todayDate),
        date: todayDate,
      },
      isWeekEmpty: false,
    };
  }
  if (isWorkedToday && !hasLeft) return null;
  if (!hasLeft) {
    const now = getFeaturedMeScheduleSegment({
      entries,
      selectedDate: todayDate,
      todayDate,
      currentTime,
    });
    if (now.status === "active") return null;
  }

  // Someone who left early takes no more work that day.
  const nextStart = findNextShiftStart(
    entries.filter((entry) => entry.date > todayDate),
    todayDate,
    currentTime,
  );
  const next = nextStart
    ? { label: "Next shift", when: formatShiftWhen(nextStart, todayDate), date: nextStart.date }
    : null;
  const isWeekEmpty = !input.weekEntries.some((entry) => !isDeletedScheduleHistory(entry));

  if (hasLeft && beside?.startTime) {
    const said = leftEarlyHeadline(
      besideName,
      formatScheduleTimeValue(beside.startTime.slice(0, 5)),
    );
    return { ...calm(said, currentTime), next, isWeekEmpty };
  }
  if (input.away) {
    const { returnDate } = input.away;
    return {
      headline: "You're away",
      line: returnDate ? `Back ${formatCompactScheduleDate(returnDate)}` : null,
      scene: "peaks",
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
    return {
      headline: "No shifts this week",
      line: next ? null : "Your shifts show here once they're published.",
      scene: "hills",
      next,
      isWeekEmpty,
    };
  }
  return { ...calm(dayHeadline(byDate, input, calledOff), currentTime), next, isWeekEmpty };
}

function calm(said: Headline, currentTime: string): Pick<CalmHome, "headline" | "line" | "scene"> {
  const hour = Number(currentTime.slice(0, 2));
  const isEvening = hour >= EVENING_HOUR || hour < NIGHT_END_HOUR;
  return {
    headline: isEvening ? said.headline.replace(/today$/, "tonight") : said.headline,
    line: said.line,
    scene: sceneFor(said),
  };
}
