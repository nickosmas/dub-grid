import type { ResolvedSchedulePresentation } from "@dubgrid/contracts";
import { formatScheduleDayLabel, getIsoDateInTimeZone } from "../../schedule/lib/schedule";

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
