import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { describeShiftRequestResult } from "@dubgrid/domain";

export interface RequestResultLine {
  key: string;
  /** Named only when the day holds more than one shift. */
  shiftName: string | null;
  title: string;
  approvedLine: string;
}

/** How each shift on this day came to its person, for the shifts it still holds. */
export function requestResultLinesForEntry(
  entry: Pick<MobileScheduleEntry, "presentation" | "requestResults">,
  timeZone?: string,
): RequestResultLine[] {
  const segments = entry.presentation?.segments ?? [];
  const lines: RequestResultLine[] = [];
  for (const result of entry.requestResults ?? []) {
    const segment = segments.find((candidate) => candidate.shiftKey === result.shiftKey);
    if (!segment) continue;
    lines.push({
      key: result.shiftKey,
      shiftName: segments.length > 1 ? (segment.shiftName ?? null) : null,
      ...describeShiftRequestResult(result, timeZone),
    });
  }
  return lines;
}
