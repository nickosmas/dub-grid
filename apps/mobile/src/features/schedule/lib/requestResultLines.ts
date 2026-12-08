import type { MobileDepartedShift, MobileScheduleEntry } from "@dubgrid/contracts";
import {
  describeDepartedShift,
  describeShiftRequestResult,
  type ShiftRequestResultLines,
} from "@dubgrid/domain";

export interface RequestResultLine {
  /** The shift the result belongs to. */
  key: string;
  lines: ShiftRequestResultLines;
}

/** How each shift on this day came to its person, for the shifts it still holds. */
export function requestResultLinesForEntry(
  entry: Pick<MobileScheduleEntry, "presentation" | "requestResults">,
  timeZone?: string,
): RequestResultLine[] {
  const segments = entry.presentation?.segments ?? [];
  const lines: RequestResultLine[] = [];
  for (const result of entry.requestResults ?? []) {
    if (!segments.some((segment) => segment.shiftKey === result.shiftKey)) continue;
    lines.push({ key: result.shiftKey, lines: describeShiftRequestResult(result, timeZone) });
  }
  return lines;
}

export interface DepartedShiftLine {
  key: string;
  display: MobileDepartedShift["display"];
  lines: ShiftRequestResultLines;
}

/** The shifts this day lost through a request, given away or called off, unless it holds them again. */
export function departedShiftLinesForEntry(
  entry: Pick<MobileScheduleEntry, "presentation" | "departedShifts">,
  timeZone?: string,
): DepartedShiftLine[] {
  const held = new Set((entry.presentation?.segments ?? []).map((segment) => segment.shiftKey));
  return (entry.departedShifts ?? [])
    .filter((departed) => !held.has(departed.shiftKey))
    .map((departed) => ({
      key: departed.shiftKey,
      display: departed.display,
      lines: describeDepartedShift(departed, timeZone),
    }));
}
