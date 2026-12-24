import type { ResolvedSchedulePresentation, ScheduleCellState } from "@dubgrid/contracts";
import { requestPeriodOf } from "@dubgrid/domain";
import { formatScheduleDateLabel } from "@dubgrid/schedule-core";
import {
  formatScheduleDayLabel,
  formatScheduleTimeRange,
  getIsoDateInTimeZone,
} from "../../schedule/lib/schedule";

export function getPresentationShiftLabel(
  presentation: ResolvedSchedulePresentation | null,
): string {
  const primarySegment = presentation?.segments?.[0] ?? null;

  return primarySegment?.shiftName ?? presentation?.shiftName ?? presentation?.label ?? "Shift";
}

/** A row's day, with its year when that isn't this one. */
export function formatRequestRowDay(
  date: string,
  now: Date,
  timeZone: string | null | undefined,
): string {
  const label = formatScheduleDayLabel(date, now, timeZone);
  const year = date.slice(0, 4);
  return year === getIsoDateInTimeZone(now, timeZone).slice(0, 4) ? label : `${label}, ${year}`;
}

const NEAR_DAYS = new Map([
  ["today", "Today"],
  ["tomorrow", "Tomorrow"],
  ["yesterday", "Yesterday"],
]);

/**
 * The end of a row's title line: its date, Today and Tomorrow included
 * ("Tomorrow, Dec 22"; owner, 2026-12-23), or under a heading that already
 * says Today or Tomorrow, the clock time that tells its rows apart.
 */
export function formatRequestRowWhen(
  date: string,
  todayDate: string,
  /** The clock time, on a page grouped under headings; undefined off one. */
  timeUnderHeading?: string | null,
): string | null {
  const near = NEAR_DAYS.get(requestPeriodOf(date, todayDate).key);
  const label = formatScheduleDateLabel(date, todayDate);
  if (!near) return label;
  if (timeUnderHeading !== undefined) return timeUnderHeading;
  // "Tue, Dec 22" without its weekday, which the near day replaces.
  return `${near}, ${label.slice(label.indexOf(", ") + 2)}`;
}

/** When a past request was answered, as the day it falls on and its time. */
export function requestAnsweredAt(
  request: { resolvedAt: string | null; createdAt: string },
  timeZone: string | null | undefined,
): { date: string; time: string } {
  const at = new Date(request.resolvedAt ?? request.createdAt);
  return {
    date: getIsoDateInTimeZone(at, timeZone),
    // The space before AM is a narrow one on iOS; every other time uses a plain one.
    time: at
      .toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: timeZone ?? undefined,
      })
      .replace("\u202f", " "),
  };
}

/** The shift's hours; on its day, an overnight shift names both days. */
export function getPresentationTimeRange(
  presentation: ResolvedSchedulePresentation | null,
  state: ScheduleCellState | null,
  date: string | null,
): string | null {
  const segments = presentation?.segments ?? [];
  const firstSegmentWithTime = segments.find((segment) => segment.startTime && segment.endTime);
  const lastSegmentWithTime =
    [...segments].reverse().find((segment) => segment.startTime && segment.endTime) ?? null;

  if (firstSegmentWithTime && lastSegmentWithTime) {
    return formatScheduleTimeRange(
      firstSegmentWithTime.startTime,
      lastSegmentWithTime.endTime,
      date,
    );
  }

  if (presentation?.startTime && presentation.endTime) {
    return formatScheduleTimeRange(presentation.startTime, presentation.endTime, date);
  }

  return formatScheduleTimeRange(
    state?.customStartTime ?? null,
    state?.customEndTime ?? null,
    date,
  );
}

export function getPresentationFocusAreaName(
  presentation: ResolvedSchedulePresentation | null,
): string | null {
  return (
    presentation?.displayFocusAreaName ??
    presentation?.focusAreaName ??
    presentation?.segments?.[0]?.displayFocusAreaName ??
    null
  );
}
