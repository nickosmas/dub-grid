import type { DepartedShift } from "@dubgrid/contracts";
import type { ShiftRequestResultLines } from "@dubgrid/domain";
import type { ShiftChangeResolvers } from "@dubgrid/schedule-core";
import { fmt12h } from "@/lib/utils";

/** A shift that left its person, with the two lines that say how. */
export interface DepartedShiftEntry {
  shiftKey: string;
  shift: DepartedShift["shift"];
  lines: ShiftRequestResultLines;
}

/** A departed shift named the way the shift it was would be. */
export interface DepartedShiftView {
  shiftKey: string;
  label: string;
  jobName: string | null;
  focusAreaName: string | null;
  timeLabel: string | null;
  lines: ShiftRequestResultLines;
}

/** The departed shifts a cell still shows: none the cell holds again. */
export function departedShiftsToShow(
  entries: readonly DepartedShiftEntry[],
  heldShiftKeys: readonly (string | null | undefined)[],
): DepartedShiftEntry[] {
  const held = new Set(heldShiftKeys.filter(Boolean));
  return entries.filter((entry) => !held.has(entry.shiftKey));
}

/** How a departed shift is named: its shift, job, focus area and time. */
export function departedShiftDisplay(
  shift: DepartedShift["shift"],
  resolvers: Pick<ShiftChangeResolvers, "segment" | "focusArea">,
): Omit<DepartedShiftView, "shiftKey" | "lines"> {
  const { shiftId, jobId, start, end } = shift;
  const definition = jobId != null ? resolvers.segment(shiftId, jobId) : null;
  const from = start ?? definition?.defaultStart ?? null;
  const to = end ?? definition?.defaultEnd ?? null;
  return {
    label: definition?.shiftName ?? definition?.jobName ?? "Shift",
    jobName: definition?.shiftName ? definition.jobName : null,
    focusAreaName:
      definition?.focusAreaId != null ? resolvers.focusArea(definition.focusAreaId) : null,
    timeLabel: from && to ? `${fmt12h(from)} - ${fmt12h(to)}` : null,
  };
}

export function describeDepartedShiftView(
  entry: DepartedShiftEntry,
  resolvers: Pick<ShiftChangeResolvers, "segment" | "focusArea">,
): DepartedShiftView {
  return {
    shiftKey: entry.shiftKey,
    ...departedShiftDisplay(entry.shift, resolvers),
    lines: entry.lines,
  };
}
