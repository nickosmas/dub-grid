import { dateFormatter } from "./date-formatter";
import type { TimeRange, MobileScheduleRange } from "./types";

export function parseIsoDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Canonical local-calendar "YYYY-MM-DD" key <-> Date pair. Round-trips
 * exactly regardless of server timezone because both directions use LOCAL
 * getters/constructor args throughout — never mixed with `.toISOString()`
 * (UTC). That mixing is a real bug class: `new Date(key + "T00:00:00")`
 * (local midnight) formatted back via `.toISOString().slice(0, 10)` (UTC)
 * silently shifts the date back one day on any server whose local timezone
 * is ahead of UTC — it round-tripped "2026-08-23" to "2026-08-22" on a
 * UTC+3 host, which is exactly what caused mobile's coverage/gap totals to
 * drop the first day of a published week's requirements (see
 * `apps/web/src/features/mobile/server/data.ts`'s old `formatMobileIsoDate`
 * and `packages/mobile-api-core/src/dashboard.ts`'s old
 * `getDateKeysInRange`, both since migrated to this pair). Use these two
 * functions — not a local re-implementation — anywhere a Date needs to
 * round-trip through a calendar-day string key.
 */
export function parseLocalDateKey(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function rangesOverlap(a: TimeRange, b: TimeRange): boolean {
  if (a.start > a.end) {
    return (
      rangesOverlap({ start: a.start, end: "24:00" }, b) ||
      rangesOverlap({ start: "00:00", end: a.end }, b)
    );
  }
  if (b.start > b.end) {
    return (
      rangesOverlap(a, { start: b.start, end: "24:00" }) ||
      rangesOverlap(a, { start: "00:00", end: b.end })
    );
  }
  return a.start < b.end && b.start < a.end;
}

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + (minutes || 0);
}

/**
 * Whether two shifts that start on the same day overlap in real time: an
 * overnight shift runs past midnight rather than wrapping onto that morning,
 * so Early 5 AM - 1 PM and Night 11 PM - 7 AM are a valid double.
 */
export function sameDayRangesOverlap(a: TimeRange, b: TimeRange): boolean {
  const span = (range: TimeRange) => {
    const start = minutesOf(range.start);
    const end = minutesOf(range.end);
    return { start, end: end <= start ? end + 24 * 60 : end };
  };
  const first = span(a);
  const second = span(b);
  return first.start < second.end && second.start < first.end;
}

/** Whether any of one day's shifts overlaps any of another's on the same day, in real time. */
export function timesOverlap(a: TimeRange[], b: TimeRange[]): boolean {
  return a.some((r1) => b.some((r2) => sameDayRangesOverlap(r1, r2)));
}

/**
 * Whether shifts on one day overlap shifts the day before or after: a night
 * shift ends the next morning. As `works_overlapping_adjacent_day` checks it.
 */
export function overlapsAdjacentDays(
  shifts: TimeRange[],
  adjacent: { before: TimeRange[]; after: TimeRange[] },
): boolean {
  const DAY = 24 * 60;
  const span = (range: TimeRange, dayOffset: number) => {
    const start = minutesOf(range.start) + dayOffset * DAY;
    const end = minutesOf(range.end) + dayOffset * DAY;
    return { start, end: end <= start ? end + DAY : end };
  };
  const held = [
    ...adjacent.before.map((range) => span(range, -1)),
    ...adjacent.after.map((range) => span(range, 1)),
  ];
  return shifts.some((shift) => {
    const taken = span(shift, 0);
    return held.some((other) => taken.start < other.end && other.start < taken.end);
  });
}

function formatIsoDateUtc(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function formatCompactScheduleDate(value: string): string {
  return dateFormatter({
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export function getCompactScheduleDateParts(value: string): {
  weekdayLabel: string;
  dayLabel: string;
} {
  const parts = dateFormatter({
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  }).formatToParts(new Date(`${value}T00:00:00.000Z`));

  return {
    weekdayLabel: (parts.find((part) => part.type === "weekday")?.value ?? "").toUpperCase(),
    dayLabel: parts.find((part) => part.type === "day")?.value ?? "",
  };
}

const SHORT_DATE_PARTS = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function shortDateParts(value: string) {
  const parts = SHORT_DATE_PARTS.formatToParts(new Date(`${value}T00:00:00.000Z`));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";
  return { weekday: part("weekday"), month: part("month"), day: part("day"), year: part("year") };
}

/** Whether a day falls in today's Sunday-to-Saturday week, where a weekday alone names it. */
export function isInScheduleWeekOf(value: string, todayDate: string): boolean {
  return getScheduleWeekStartDate(value) === getScheduleWeekStartDate(todayDate);
}

/**
 * Whether a day is more than 6 months from today. Inside that 12-month window
 * a month and day name one date, so only a day outside it needs its year.
 */
export function isScheduleDateFar(value: string, todayDate: string): boolean {
  return value < addMonthsToIsoDate(todayDate, -6) || value > addMonthsToIsoDate(todayDate, 6);
}

export interface ScheduleDateTileParts {
  /** "SAT" inside this week, "SEP" outside it. */
  topLabel: string;
  dayLabel: string;
  /** "2025", only for a day more than 6 months away. */
  yearLabel: string | null;
  /** The tile names the month, so whatever reads beside it names the weekday. */
  namesMonth: boolean;
  /** "Sat, Sep 26", with ", 2025" past 6 months. */
  accessibilityLabel: string;
}

/**
 * A date tile's lines. Weekday over day while the weekday names the date: in
 * this week, or where the surface already names the month (a week strip, a
 * list under month headings). Elsewhere, month over day, and a third line
 * with the year more than 6 months away. With no known today, weekday over day.
 */
export function getScheduleDateTileParts(
  value: string,
  todayDate: string | null | undefined,
  options: { monthShown?: boolean } = {},
): ScheduleDateTileParts {
  const parts = shortDateParts(value);
  const namesMonth =
    todayDate != null && options.monthShown !== true && !isInScheduleWeekOf(value, todayDate);
  const far = namesMonth && todayDate != null && isScheduleDateFar(value, todayDate);
  return {
    topLabel: (namesMonth ? parts.month : parts.weekday).toUpperCase(),
    dayLabel: parts.day,
    yearLabel: far ? parts.year : null,
    namesMonth,
    accessibilityLabel: formatScheduleDateLabel(value, todayDate),
  };
}

/**
 * A run of days as a header names it: "Dec 13 - 19", "Nov 29 - Dec 5", and
 * with the year once any day is outside today's year: "Dec 27 - Jan 2, 2027",
 * "Dec 21 - 27, 2025". Stepping into another year says so; the rows under it
 * keep their weekdays.
 */
export function formatScheduleSpan(
  startDate: string,
  endDate: string,
  todayDate: string | null | undefined,
): string {
  const start = shortDateParts(startDate);
  const end = shortDateParts(endDate);
  const thisYear = todayDate?.slice(0, 4);
  const namesYear = thisYear != null && (start.year !== thisYear || end.year !== thisYear);
  if (namesYear && start.year !== end.year && start.year !== thisYear) {
    return `${start.month} ${start.day}, ${start.year} - ${end.month} ${end.day}, ${end.year}`;
  }
  const endLabel = start.month === end.month ? end.day : `${end.month} ${end.day}`;
  const span = `${start.month} ${start.day} - ${endLabel}`;
  return namesYear ? `${span}, ${end.year}` : span;
}

/** "Sat, Sep 26"; "Fri, Nov 14, 2025" for a day more than 6 months from today. */
export function formatScheduleDateLabel(
  value: string,
  todayDate: string | null | undefined,
): string {
  const parts = shortDateParts(value);
  const label = `${parts.weekday}, ${parts.month} ${parts.day}`;
  return todayDate != null && isScheduleDateFar(value, todayDate)
    ? `${label}, ${parts.year}`
    : label;
}

/** A day named beside other text: "Sun" inside this week, "Sun, Jan 3" outside it. */
export function formatScheduleDayReference(
  value: string,
  todayDate: string | null | undefined,
): string {
  if (todayDate != null && isInScheduleWeekOf(value, todayDate)) {
    return shortDateParts(value).weekday;
  }
  return formatScheduleDateLabel(value, todayDate);
}

/** "Sat". */
export function formatScheduleWeekday(value: string): string {
  return shortDateParts(value).weekday;
}

/**
 * A time line beside a tile that names the month: "Sat 7:00 AM - 3:30 PM".
 * An overnight range that already names its days stays as it is.
 */
export function withScheduleWeekday(time: string, value: string): string {
  const weekday = shortDateParts(value).weekday;
  return time.startsWith(`${weekday} `) ? time : `${weekday} ${time}`;
}

/**
 * Month headings for a list in date order: "December" over each month's first
 * day ("January 2025" past 6 months), null elsewhere. None while every day is
 * in this week, where the weekday tiles name each day.
 */
export function getScheduleMonthHeadings(
  dates: readonly string[],
  todayDate: string | null | undefined,
): Array<string | null> {
  if (todayDate == null || dates.every((date) => isInScheduleWeekOf(date, todayDate))) {
    return dates.map(() => null);
  }
  return dates.map((date, index) => {
    if (index > 0 && dates[index - 1]?.slice(0, 7) === date.slice(0, 7)) return null;
    return dateFormatter({
      month: "long",
      ...(isScheduleDateFar(date, todayDate) ? { year: "numeric" as const } : {}),
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00.000Z`));
  });
}

export function getScheduleWeekStartDate(value: string): string {
  const date = parseIsoDate(value);
  return addDaysToIsoDate(value, -date.getUTCDay());
}

export function getScheduleMonthStartDate(value: string): string {
  const date = parseIsoDate(value);
  date.setUTCDate(1);
  return formatIsoDateUtc(date);
}

export function getScheduleMonthEndDate(value: string): string {
  const date = parseIsoDate(getScheduleMonthStartDate(value));
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return formatIsoDateUtc(date);
}

export function addMonthsToIsoDate(value: string, months: number): string {
  const date = parseIsoDate(value);
  const originalDay = date.getUTCDate();

  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);

  const daysInTargetMonth = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();

  date.setUTCDate(Math.min(originalDay, daysInTargetMonth));
  return formatIsoDateUtc(date);
}

export function getDaysBetweenIsoDates(startDate: string, endDate: string): number {
  const millisecondsPerDay = 24 * 60 * 60 * 1000;
  return Math.round(
    (parseIsoDate(endDate).getTime() - parseIsoDate(startDate).getTime()) / millisecondsPerDay,
  );
}

function getDatePartsInTimeZone(
  value: Date,
  timeZone?: string | null,
): { year: number; month: number; day: number } {
  const formatter = dateFormatter({
    timeZone: timeZone ?? "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(value);
  const year = Number(parts.find((part) => part.type === "year")?.value ?? "0");
  const month = Number(parts.find((part) => part.type === "month")?.value ?? "0");
  const day = Number(parts.find((part) => part.type === "day")?.value ?? "0");

  return {
    year,
    month,
    day,
  };
}

export function getIsoDateInTimeZone(value: Date, timeZone?: string | null): string {
  const parts = getDatePartsInTimeZone(value, timeZone);
  return `${parts.year}-${`${parts.month}`.padStart(2, "0")}-${`${parts.day}`.padStart(2, "0")}`;
}

export function getCurrentTimeValueInTimeZone(value: Date, timeZone?: string | null): string {
  const formatter = dateFormatter({
    timeZone: timeZone ?? "UTC",
    hour: "2-digit",
    minute: "2-digit",
    // Not `hour12: false`, which some engines render as "24:xx" at midnight
    // and which then sorts after every shift start.
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(value);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

export function addDaysToIsoDate(value: string, days: number): string {
  const key = `${value}|${days}`;
  const known = shiftedIsoDates.get(key);
  if (known != null) return known;
  if (shiftedIsoDates.size >= SHIFTED_CACHE_LIMIT) shiftedIsoDates.clear();
  const next = parseIsoDate(value);
  next.setUTCDate(next.getUTCDate() + days);
  const shifted = next.toISOString().slice(0, 10);
  shiftedIsoDates.set(key, shifted);
  return shifted;
}

// Work limits step day by day around every candidate, so the same few dates
// are shifted again and again; the answers are remembered (bounded).
const SHIFTED_CACHE_LIMIT = 20_000;
const shiftedIsoDates = new Map<string, string>();

// Creating a formatter costs far more than formatting with one, and Auto-build
// counts hours millions of times, so each zone keeps one.
const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

function offsetFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = offsetFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    offsetFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/**
 * Minutes to add to UTC to reach the zone's wall clock at this instant, so
 * New York in summer is -240 and Tokyo is 540. `hourCycle: "h23"` rather than
 * `hour12: false`: the latter renders midnight as "24" in some engines.
 */
export function getTimeZoneOffsetMinutes(value: Date, timeZone?: string | null): number {
  const parts = offsetFormatter(timeZone ?? "UTC").formatToParts(value);

  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value ?? "0");
  const wallClock = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );

  // The formatted parts carry no milliseconds, so compare against a truncated
  // instant or every offset comes back a fraction of a minute off.
  return (wallClock - Math.floor(value.getTime() / 1000) * 1000) / 60000;
}

/**
 * The UTC instant at which a calendar day begins in the given zone.
 *
 * Three passes rather than one because the offset that applies to a wall-clock
 * time is the offset at the instant it maps to, which is circular across a DST
 * boundary. When midnight does not exist at all (zones such as Santiago spring
 * forward at 00:00), the day starts at the first instant it actually reaches.
 */
export function getZonedMidnightUtc(isoDate: string, timeZone?: string | null): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  const wallClock = Date.UTC(year, month - 1, day);

  const firstOffset = getTimeZoneOffsetMinutes(new Date(wallClock), timeZone);
  let candidate = wallClock - firstOffset * 60000;

  const secondOffset = getTimeZoneOffsetMinutes(new Date(candidate), timeZone);
  if (secondOffset === firstOffset) {
    return new Date(candidate);
  }

  candidate -= (secondOffset - firstOffset) * 60000;
  const thirdOffset = getTimeZoneOffsetMinutes(new Date(candidate), timeZone);
  if (thirdOffset === secondOffset) {
    return new Date(candidate);
  }

  return new Date(wallClock - Math.min(secondOffset, thirdOffset) * 60000);
}

/**
 * The UTC instant a clock time ("HH:MM") on a calendar day names in the zone.
 *
 * Resolved the way calendar apps and Temporal's "compatible" option do: a time
 * inside a spring-forward gap moves forward by the gap (2:30 becomes 3:30),
 * and a time the fall-back hour repeats takes its first occurrence.
 */
export function getZonedInstant(isoDate: string, time: string, timeZone?: string | null): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  const wallClock = Date.UTC(year, month - 1, day, 0, minutesOf(time));
  const dayMs = 24 * 60 * 60000;

  // A day either side always straddles at most one transition, so the two
  // offsets are the only ones this clock time can carry.
  const offsetBefore = getTimeZoneOffsetMinutes(new Date(wallClock - dayMs), timeZone);
  const offsetAfter = getTimeZoneOffsetMinutes(new Date(wallClock + dayMs), timeZone);
  const valid = [offsetBefore, offsetAfter]
    .filter(
      (offset) =>
        getTimeZoneOffsetMinutes(new Date(wallClock - offset * 60000), timeZone) === offset,
    )
    .map((offset) => wallClock - offset * 60000);

  if (valid.length > 0) return new Date(Math.min(...valid));
  return new Date(wallClock - offsetBefore * 60000);
}

/**
 * Minutes actually elapsed between a shift's start on `isoDate` and its end,
 * which falls on the next day when it is not after the start. Across a DST
 * change this is the real time worked (7 or 9 hours for 11 PM - 7 AM), so use
 * it for any shift that has a date. With no zone it is plain clock arithmetic.
 */
export function getElapsedShiftMinutes(
  isoDate: string,
  start: string,
  end: string,
  timeZone?: string | null,
): number {
  const key = `${isoDate}|${start}|${end}|${timeZone ?? ""}`;
  const known = elapsedMinutes.get(key);
  if (known != null) return known;
  if (elapsedMinutes.size >= ELAPSED_CACHE_LIMIT) elapsedMinutes.clear();
  const minutes = computeElapsedShiftMinutes(isoDate, start, end, timeZone);
  elapsedMinutes.set(key, minutes);
  return minutes;
}

// A shift's length depends only on its date, times and zone, and the same few
// shifts are counted over and over, so lengths are remembered (bounded).
const ELAPSED_CACHE_LIMIT = 20_000;
const elapsedMinutes = new Map<string, number>();

function computeElapsedShiftMinutes(
  isoDate: string,
  start: string,
  end: string,
  timeZone?: string | null,
): number {
  const endDate = minutesOf(end) <= minutesOf(start) ? addDaysToIsoDate(isoDate, 1) : isoDate;
  const startAt = getZonedInstant(isoDate, start, timeZone).getTime();
  const endAt = getZonedInstant(endDate, end, timeZone).getTime();
  return Math.round((endAt - startAt) / 60000);
}

/**
 * UTC bounds covering whole calendar days in the org's zone, for a query whose
 * upper bound is inclusive. Consecutive ranges are contiguous to the
 * millisecond, so no event can fall between two of them.
 */
export function getZonedDayRangeUtc(
  startDate: string,
  endDate: string,
  timeZone?: string | null,
): { startAt: string; endAt: string } {
  const startAt = getZonedMidnightUtc(startDate, timeZone);
  const dayAfterEnd = getZonedMidnightUtc(addDaysToIsoDate(endDate, 1), timeZone);
  return {
    startAt: startAt.toISOString(),
    endAt: new Date(dayAfterEnd.getTime() - 1).toISOString(),
  };
}

/**
 * Formats a publish_history `publishedAt` timestamptz as "Aug 23, 2026, 2:30
 * PM" in the org's timezone — date AND time, not just date. Canonical so web
 * and mobile render publish info identically instead of each formatting it
 * separately (mobile's shiftDetailHelpers.ts used to have its own copy).
 */
export function formatPublishedAt(
  value: string | null | undefined,
  timeZone?: string | null,
): string | null {
  if (!value) {
    return null;
  }

  return dateFormatter({
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: timeZone ?? "UTC",
  }).format(new Date(value));
}

/** "Published <when> by <who>" — omits either half when its value is null. */
export function formatPublishedSummary(
  publishedByName: string | null | undefined,
  publishedAtLabel: string | null | undefined,
): string | null {
  if (publishedByName && publishedAtLabel) {
    return `Published ${publishedAtLabel} by ${publishedByName}`;
  }
  if (publishedAtLabel) {
    return `Published ${publishedAtLabel}`;
  }
  if (publishedByName) {
    return `Published by ${publishedByName}`;
  }
  return null;
}

export function formatDate(
  value: string,
  options: Intl.DateTimeFormatOptions,
  _timeZone?: string | null,
): string {
  return dateFormatter({ ...options, timeZone: options.timeZone ?? "UTC" }).format(
    parseIsoDate(value),
  );
}

export function getScheduleRange(
  offsetWeeks: number,
  timeZone?: string | null,
  baseDate = new Date(),
): MobileScheduleRange {
  const anchorDate = addDaysToIsoDate(getIsoDateInTimeZone(baseDate, timeZone), offsetWeeks * 7);
  const startDate = getScheduleWeekStartDate(anchorDate);

  return {
    startDate,
    endDate: addDaysToIsoDate(startDate, 6),
  };
}

export function getScheduleRangeForDate(date: string): MobileScheduleRange {
  const startDate = getScheduleWeekStartDate(date);

  return {
    startDate,
    endDate: addDaysToIsoDate(startDate, 6),
  };
}

export function formatScheduleRange(range: MobileScheduleRange, timeZone?: string | null): string {
  const start = formatDate(range.startDate, { month: "short", day: "numeric" }, timeZone);
  const end = formatDate(range.endDate, { month: "short", day: "numeric" }, timeZone);
  return `${start} - ${end}`;
}

export function formatScheduleDayLabel(
  date: string,
  today = new Date(),
  timeZone?: string | null,
): string {
  const isoToday = getIsoDateInTimeZone(today, timeZone);
  if (date === isoToday) {
    return `Today, ${formatDate(date, { month: "short", day: "numeric" }, timeZone)}`;
  }

  if (date === addDaysToIsoDate(isoToday, -1)) {
    return `Yesterday, ${formatDate(date, { month: "short", day: "numeric" }, timeZone)}`;
  }

  if (date === addDaysToIsoDate(isoToday, 1)) {
    return `Tomorrow, ${formatDate(date, { month: "short", day: "numeric" }, timeZone)}`;
  }

  return formatDate(date, { weekday: "short", month: "short", day: "numeric" }, timeZone);
}

export function formatScheduleSectionSubtitle(entryCount: number, scope: "mine" | "team"): string {
  if (scope === "team") {
    return `${entryCount} ${entryCount === 1 ? "assignment" : "assignments"}`;
  }
  return `${entryCount} ${entryCount === 1 ? "shift" : "shifts"}`;
}

const RANGE_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/**
 * "7:00 AM - 3:30 PM". Given the shift's day ("YYYY-MM-DD"), one that ends at
 * or past midnight names both days: "Sun 3:30 PM - Mon 12:00 AM".
 */
export function formatScheduleTimeRange(
  start: string | null,
  end: string | null,
  date?: string | null,
): string | null {
  if (!start || !end) return null;

  const from = formatScheduleTimeValue(start);
  const to = formatScheduleTimeValue(end);
  if (!date || end.slice(0, 5) > start.slice(0, 5)) return `${from} - ${to}`;
  const [year, month, day] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return `${RANGE_WEEKDAYS[weekday]} ${from} - ${RANGE_WEEKDAYS[(weekday + 1) % 7]} ${to}`;
}

export function formatScheduleTimeValue(value: string): string {
  const [rawHours, minutes] = value.split(":");
  const hours = Number(rawHours);
  const suffix = hours >= 12 ? "PM" : "AM";
  const normalizedHours = hours % 12 || 12;
  return `${normalizedHours}:${minutes} ${suffix}`;
}

/** Whether a YYYY-MM-DD day is before today, both in the organization's calendar. */
export function isPastDateKey(dateKey: string, todayKey: string): boolean {
  return dateKey < todayKey;
}
