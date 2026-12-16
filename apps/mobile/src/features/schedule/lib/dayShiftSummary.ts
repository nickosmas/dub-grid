import type { MobileScheduleEntrySegment } from "@dubgrid/contracts";
import { formatHoursLabel, formatScheduleTimeValue, toHoursValue } from "@dubgrid/schedule-core";
import { getSegmentEndTime, getSegmentStartTime } from "./scheduleScreenHelpers";

const DAY_MINUTES = 24 * 60;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function minutesOf(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function toClock(minutes: number): string {
  const inDay = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return `${String(Math.floor(inDay / 60)).padStart(2, "0")}:${String(inDay % 60).padStart(2, "0")}`;
}

function weekdayOf(dateKey: string, addDays = 0): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + addDays);
  return WEEKDAYS[date.getUTCDay()];
}

/**
 * A day of more than one shift in one line: from the first shift's start to
 * the last one's end, and the hours the shifts add up to, as
 * "7:00 AM - 8:00 PM · 12h" or, past midnight, "Sat 7:00 AM - Sun 12:00 AM · 17h".
 */
export function formatDayShiftSummary(
  dateKey: string,
  segments: ReadonlyArray<MobileScheduleEntrySegment>,
): string | null {
  const spans: Array<{ start: number; end: number }> = [];
  for (const segment of segments) {
    const start = getSegmentStartTime(segment);
    const end = getSegmentEndTime(segment);
    if (!start || !end) return null;
    const from = minutesOf(start);
    let to = minutesOf(end);
    if (to <= from) to += DAY_MINUTES;
    spans.push({ start: from, end: to });
  }
  if (spans.length === 0) return null;

  const firstStart = Math.min(...spans.map((span) => span.start));
  const lastEnd = Math.max(...spans.map((span) => span.end));
  const total = spans.reduce((sum, span) => sum + span.end - span.start, 0);
  const startLabel = formatScheduleTimeValue(toClock(firstStart));
  const endLabel = formatScheduleTimeValue(toClock(lastEnd));
  const range =
    lastEnd >= DAY_MINUTES
      ? `${weekdayOf(dateKey)} ${startLabel} - ${weekdayOf(dateKey, 1)} ${endLabel}`
      : `${startLabel} - ${endLabel}`;
  return `${range} · ${formatHoursLabel(toHoursValue(total))}h`;
}

/** One shift's length beside its time, as "8.5h", counted as the day's summary counts it. */
export function formatShiftHours(start: string | null, end: string | null): string | null {
  if (!start || !end) return null;
  const from = minutesOf(start);
  let to = minutesOf(end);
  if (to <= from) to += DAY_MINUTES;
  return `${formatHoursLabel(toHoursValue(to - from))}h`;
}
