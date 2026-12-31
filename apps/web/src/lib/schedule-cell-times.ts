import type { AssignmentDefinition, ScheduleCellInput, ShiftCategory } from "@/types";
import type { TimeRange } from "@/lib/schedule-logic";

/** An assignment's usual hours: its own, else its shift's; null with none set. */
export function assignmentTimeRange(
  assignment: AssignmentDefinition,
  shiftCategories: ShiftCategory[],
): TimeRange | null {
  if (assignment.defaultStartTime && assignment.defaultEndTime) {
    return { start: assignment.defaultStartTime, end: assignment.defaultEndTime };
  }
  const shiftId = assignment.shiftId ?? assignment.categoryId ?? null;
  const shift =
    shiftId == null ? null : shiftCategories.find((candidate) => candidate.id === shiftId);
  return shift?.startTime && shift.endTime ? { start: shift.startTime, end: shift.endTime } : null;
}

export interface CellWork {
  kind: ScheduleCellInput["kind"];
  segments: ReadonlyArray<{ shiftId: number | null; jobId: number }>;
  customStartTime?: string | null;
  customEndTime?: string | null;
}

/** Reads the hours of each shift in a cell, custom times first; a shift with none is left out. */
export function buildCellTimeRanges(
  assignments: AssignmentDefinition[],
  shiftCategories: ShiftCategory[],
): (work: CellWork) => TimeRange[] {
  const pairKey = (shiftId: number | null, jobId: number | null) => `${shiftId}:${jobId}`;
  const byPair = new Map(
    assignments.map((assignment) => [
      pairKey(assignment.shiftId ?? assignment.categoryId ?? null, assignment.jobId ?? null),
      assignmentTimeRange(assignment, shiftCategories),
    ]),
  );
  return (work) => {
    if (work.kind !== "worked") return [];
    const starts = work.customStartTime?.split("|") ?? [];
    const ends = work.customEndTime?.split("|") ?? [];
    return work.segments.flatMap(({ shiftId, jobId }, index) => {
      if (starts[index] && ends[index]) return [{ start: starts[index], end: ends[index] }];
      const usual = byPair.get(pairKey(shiftId, jobId));
      return usual ? [usual] : [];
    });
  };
}
