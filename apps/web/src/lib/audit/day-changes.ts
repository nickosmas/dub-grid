import {
  describeShiftChange,
  type ShiftChange,
  type ShiftChangeDayInput,
} from "@dubgrid/schedule-core";

/** One cell a schedule edit touched, both versions already resolved to names. */
export interface AuditShiftCell {
  empId: string;
  date: string;
  before: ShiftChangeDayInput;
  after: ShiftChangeDayInput;
}

export type DayChangeKind = "added" | "changed" | "removed";

/** What one person's day became across a run of edits. */
export interface ActivityDayChange {
  empId: string;
  date: string;
  kind: DayChangeKind;
  change: ShiftChange;
}

export function dayChangeKind(change: ShiftChange): DayChangeKind {
  if (change.before.items.length === 0) return "added";
  if (change.after.items.length === 0) return "removed";
  return "changed";
}

/**
 * Reads a run of schedule edits as days: each cell keeps the version it had
 * before the run's first edit and the one its last edit left, so a shift
 * removed and then replaced reads as one changed day, and a day the run put
 * back the way it was drops out. `members` is newest first, as the log lists
 * them; the result is in date order.
 */
export function mergeShiftCells(
  members: ReadonlyArray<{ shiftCells?: AuditShiftCell[] | null }>,
): ActivityDayChange[] {
  const cells = new Map<string, AuditShiftCell>();
  for (let index = members.length - 1; index >= 0; index -= 1) {
    for (const cell of members[index].shiftCells ?? []) {
      const key = `${cell.empId}:${cell.date}`;
      const earlier = cells.get(key);
      cells.set(key, earlier ? { ...earlier, after: cell.after } : cell);
    }
  }
  const days: ActivityDayChange[] = [];
  for (const cell of cells.values()) {
    const change = describeShiftChange(cell.before, cell.after, { date: cell.date });
    if (change.kind === "none") continue;
    days.push({ empId: cell.empId, date: cell.date, kind: dayChangeKind(change), change });
  }
  return days.sort((a, b) => a.date.localeCompare(b.date) || a.empId.localeCompare(b.empId));
}
