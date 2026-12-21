import type { ResolvedSchedulePresentation, ScheduleCellState } from "@dubgrid/contracts";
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
