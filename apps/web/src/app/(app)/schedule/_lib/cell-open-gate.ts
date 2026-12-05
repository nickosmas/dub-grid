type CellCheck = (empId: string, date: Date) => boolean;

/**
 * Which schedule cells open for this person; undefined means every cell does.
 * A note needs a shift, so someone who edits notes but not shifts opens only a
 * cell with a shift, plus the cells of their own anyone can open. The grid
 * draws every other cell plain.
 */
export function cellOpenGate({
  canEditShifts,
  canEditNotes,
  hasNoteShift,
  canViewerOpenCell,
}: {
  canEditShifts: boolean;
  canEditNotes: boolean;
  hasNoteShift: CellCheck;
  canViewerOpenCell: CellCheck;
}): CellCheck | undefined {
  if (canEditShifts) return undefined;
  if (!canEditNotes) return canViewerOpenCell;
  return (empId, date) => hasNoteShift(empId, date) || canViewerOpenCell(empId, date);
}
