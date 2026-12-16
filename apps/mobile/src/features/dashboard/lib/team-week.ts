import type { MobileDashboardResponse, MobileShiftRequest } from "@dubgrid/contracts";
import { hoursShade, weekDayLimits, type DayLimit, type HoursShade } from "@dubgrid/schedule-core";
import { formatUsTime } from "../../../shared/lib/dates";

type OpenShift = MobileDashboardResponse["openShifts"][number];
type TeamHours = MobileDashboardResponse["teamHours"][number];

/** The week's hours limit and days-in-a-week limit the schedule warns past. */
export const WEEK_HOURS_LIMIT = 40;
export const WEEK_DAYS_LIMIT = 5;
/** Only shifts that haven't started are listed, so the title says so rather than naming the week. */
export const UPCOMING_SHORT_TITLE = "Upcoming short shifts";

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function weekdayIndex(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * A section title that names the week on screen and no other: "Short this
 * week", "Hours next week", "Short 2 weeks ago".
 */
export function titleForWeek(prefix: string, weekTitle: string): string {
  return `${prefix} ${weekTitle.charAt(0).toLowerCase()}${weekTitle.slice(1)}`;
}

/** The week's short shifts by day, then by start time. */
export function sortShortShifts(openShifts: OpenShift[]): OpenShift[] {
  return openShifts
    .slice()
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.presentation.startTime ?? "").localeCompare(b.presentation.startTime ?? ""),
    );
}

/** "7:00 AM - 3:00 PM", or "Tue 11:00 PM - Wed 7:00 AM" for a shift that crosses midnight. */
export function formatShiftTimes(
  date: string,
  startTime: string | null,
  endTime: string | null,
): string | null {
  if (!startTime || !endTime) return null;
  const start = formatUsTime(startTime);
  const end = formatUsTime(endTime);
  if (endTime.slice(0, 5) > startTime.slice(0, 5)) return `${start} - ${end}`;
  const day = weekdayIndex(date);
  return `${WEEKDAY_SHORT[day]} ${start} - ${WEEKDAY_SHORT[(day + 1) % 7]} ${end}`;
}

/**
 * "Day Shift · Skilled Nurse": the shift and its job spelled out, never their
 * codes. A shift with no name is named by its job alone.
 */
export function describeShortShift(shift: OpenShift): string {
  return spellShift(shift.presentation) ?? "Open shift";
}

function spellShift(presentation: OpenShift["presentation"]): string | null {
  const segment = presentation.segments?.[0];
  const shiftName = segment?.shiftName?.trim() || presentation.shiftName?.trim() || null;
  const jobName = segment?.jobName?.trim() || null;
  return [shiftName, jobName].filter(Boolean).join(" · ") || null;
}

/** The line under a short shift: its times and its area. */
export function describeShortShiftMeta(shift: OpenShift): string {
  const times = formatShiftTimes(
    shift.date,
    shift.presentation.startTime,
    shift.presentation.endTime,
  );
  const area = shift.focusAreaName?.trim();
  return [times, area].filter(Boolean).join(" · ");
}

export function isPastWeekLimit(entry: Pick<TeamHours, "totalHours" | "daysWorked">): boolean {
  return entry.totalHours > WEEK_HOURS_LIMIT || entry.daysWorked > WEEK_DAYS_LIMIT;
}

/** The week's busiest people, busiest first: the Hours card's rows. */
export function busiestThisWeek(teamHours: TeamHours[], limit = 5): TeamHours[] {
  return teamHours.filter((entry) => entry.totalHours > 0).slice(0, limit);
}

/** "42 hours", "37.5 hours", "1 hour". */
export function formatHours(hours: number): string {
  const rounded = Math.round(hours * 10) / 10;
  return `${rounded} ${rounded === 1 ? "hour" : "hours"}`;
}

export function formatDaysWorked(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/** "57h", "37.5h": the Hours card's figure. */
export function formatShortHours(hours: number): string {
  return `${Math.round(hours * 10) / 10}h`;
}

/** "2 people went past 40 hours or 5 days this week.", or nothing when nobody did. */
export function describeHoursNote(
  rows: readonly Pick<TeamHours, "totalHours" | "daysWorked">[],
): string | null {
  const past = rows.filter(isPastWeekLimit).length;
  if (past === 0) return null;
  return `${past} ${past === 1 ? "person" : "people"} went past ${WEEK_HOURS_LIMIT} hours or ${WEEK_DAYS_LIMIT} days this week.`;
}

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;

/** The letter and date over each day's column, today marked. */
export function hoursWeekHeads(
  weekStart: string,
  todayDate: string,
): { date: string; letter: string; day: string; isToday: boolean }[] {
  return Array.from({ length: 7 }, (_, offset) => {
    const date = addDays(weekStart, offset);
    return {
      date,
      letter: DAY_LETTERS[weekdayIndex(date)],
      day: String(Number(date.slice(8))),
      isToday: date === todayDate,
    };
  });
}

export interface HoursSquare {
  date: string;
  hours: number;
  /** Worked that day, hours or not: a shiftless job is a day worked with none. */
  worked: boolean;
  /** Null on a day off; a day worked with no set hours takes the lightest. */
  shade: HoursShade | null;
  /** The limit the week broke by this day, from the day it broke on. */
  limit: DayLimit | null;
}

/** A person's week as a square a day, from the week's first; none from a server that sends no days. */
export function hoursSquares(
  row: Pick<TeamHours, "dailyHours"> & Partial<Pick<TeamHours, "dailyWorked">>,
  weekStart: string,
): HoursSquare[] {
  const hours = row.dailyHours.slice(0, 7);
  const worked = hours.map((dayHours, index) => row.dailyWorked?.[index] ?? dayHours > 0);
  const limits = weekDayLimits(hours, worked);
  return hours.map((dayHours, index) => ({
    date: addDays(weekStart, index),
    hours: dayHours,
    worked: worked[index],
    shade: dayHours > 0 ? hoursShade(dayHours) : worked[index] ? 1 : null,
    limit: limits[index],
  }));
}

const LIMIT_WORDS: Record<DayLimit, string> = {
  "extra-day": `past ${WEEK_DAYS_LIMIT} days`,
  "passes-hours": `passes ${WEEK_HOURS_LIMIT} hours`,
  "past-hours": `past ${WEEK_HOURS_LIMIT} hours`,
};

/** "Chris Hall, 46 hours, 6 days, past a limit, Sun 8 hours, ..., Fri 6 hours, 6th day". */
export function describeHoursRow(row: TeamHours, squares: readonly HoursSquare[]): string {
  const past = isPastWeekLimit(row) ? ", past a limit" : "";
  const days = squares
    .filter((square) => square.worked)
    .map((square) => {
      const amount = square.hours > 0 ? formatHours(square.hours) : "no set hours";
      const line = `${WEEKDAY_SHORT[weekdayIndex(square.date)]} ${amount}`;
      return square.limit ? `${line}, ${LIMIT_WORDS[square.limit]}` : line;
    });
  return [
    `${row.employeeName}, ${formatHours(row.totalHours)}, ${formatDaysWorked(row.daysWorked)}${past}`,
    ...days,
  ].join(", ");
}

/** "Tomorrow" for a short shift tomorrow; nothing for any other day. */
export function relativeDayWord(date: string, todayDate: string): string | null {
  return date === addDays(todayDate, 1) ? "Tomorrow" : null;
}

/**
 * "Published Fri, Dec 11 at 4:12 PM by Sam Lee": when the week on screen was
 * last published, in the organization's time zone. The name drops out where
 * the organization hides the publisher.
 */
export function formatLastPublished(
  lastPublished: MobileDashboardResponse["lastPublished"],
  timeZone: string | null,
): string | null {
  if (!lastPublished) return null;
  const at = new Date(lastPublished.publishedAt);
  if (Number.isNaN(at.getTime())) return null;
  const zone = timeZone ?? undefined;
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: zone,
  }).format(at);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  }).format(at);
  const by = lastPublished.publisherName ? ` by ${lastPublished.publisherName}` : "";
  return `Published ${day} at ${time}${by}`;
}

const REQUEST_WORD: Record<MobileShiftRequest["type"], string> = {
  pickup: "Pickup",
  swap: "Swap",
  calloff: "Call-off",
};

/** "Swap · Aisha Patel and Dana Brooks", "Call-off · Marcus Lee": the type, then who. */
export function describeRequestTitle(request: MobileShiftRequest): string {
  const people =
    request.type === "swap" && request.targetName
      ? `${request.requesterName} and ${request.targetName}`
      : request.requesterName;
  return `${REQUEST_WORD[request.type]} · ${people}`;
}

/** "Wed, Dec 16". */
export function formatDayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Fri, Dec 18 · Night Shift · 11:00 PM - Sat 7:00 AM": the day first, then the shift. */
export function describeRequestMeta(request: MobileShiftRequest): string {
  const presentation = request.requesterPresentation;
  const shift = spellShift(presentation);
  const area = presentation.focusAreaName?.trim();
  return [formatDayDate(request.requesterShiftDate), shift, area].filter(Boolean).join(" · ");
}

/** "6 changes not published", or null with nothing waiting. */
export function describeUnpublished(total: number | null | undefined): string | null {
  if (!total) return null;
  return `${total} ${total === 1 ? "change" : "changes"} not published`;
}
