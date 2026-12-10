import { scheduleCellStateSchema, type ScheduleCellState } from "@dubgrid/contracts";
import {
  cellStateToChangeDay,
  describeShiftChange,
  type ShiftChange,
  type ShiftChangeDayInput,
  type ShiftChangeResolvers,
} from "@dubgrid/schedule-core";
import type { AuditShiftCell } from "./day-changes";

interface ShiftAuditRow {
  orgId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: Record<string, unknown>;
}

function readState(value: unknown): ScheduleCellState | null | undefined {
  if (value == null) return null;
  const parsed = scheduleCellStateSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** The cell's date, the part of `emp:date` after the employee id. */
function cellDate(resourceId: string | null): string | null {
  const date = resourceId?.split(":").at(-1) ?? null;
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

function cellEmpId(resourceId: string | null): string | null {
  const parts = resourceId?.split(":") ?? [];
  return parts.length >= 2 ? parts.slice(0, -1).join(":") : null;
}

/**
 * The Before and After a schedule edit recorded (item 46h). A move shows the
 * day it landed on. Null for rows saved before the edit recorded its earlier
 * state, and for anything that is not a single-cell edit.
 */
export function shiftChangeForAuditRow(
  row: ShiftAuditRow,
  resolvers: ShiftChangeResolvers,
): ShiftChange | null {
  if (row.resourceType !== "shift" || !("before" in row.details)) return null;
  const moved = row.action === "shift.moved";
  const date = moved
    ? cellDate(`:${String(row.details.targetDate ?? "")}`)
    : cellDate(row.resourceId);
  const before = readState(moved ? row.details.targetBefore : row.details.before);
  const after = row.action === "shift.deleted" ? null : readState(row.details.input);
  if (!date || before === undefined || after === undefined) return null;
  return describeShiftChange(
    cellStateToChangeDay(before, resolvers),
    cellStateToChangeDay(after, resolvers),
    { date },
  );
}

/**
 * Every cell a schedule edit touched, each version resolved to names, so a
 * run of edits can be read back as days (see `mergeShiftCells`). A move
 * empties its source and fills its target; a copy only fills the target.
 */
export function shiftCellsForAuditRow(
  row: ShiftAuditRow,
  resolvers: ShiftChangeResolvers,
): AuditShiftCell[] {
  if (row.resourceType !== "shift" || !("before" in row.details)) return [];
  const empId = cellEmpId(row.resourceId);
  const date = cellDate(row.resourceId);
  const before = readState(row.details.before);
  if (!empId || !date || before === undefined) return [];
  const day = (state: ScheduleCellState | null): ShiftChangeDayInput =>
    cellStateToChangeDay(state, resolvers);

  if (row.action === "shift.moved") {
    const targetDate = cellDate(`:${String(row.details.targetDate ?? "")}`);
    const targetEmpId =
      typeof row.details.targetEmpId === "string" ? row.details.targetEmpId : empId;
    const targetBefore = readState(row.details.targetBefore);
    const input = readState(row.details.input);
    if (!targetDate || targetBefore === undefined || input === undefined) return [];
    const target = {
      empId: targetEmpId,
      date: targetDate,
      before: day(targetBefore),
      after: day(input),
    };
    return row.details.dragMode === "copy"
      ? [target]
      : [{ empId, date, before: day(before), after: day(null) }, target];
  }

  const after = row.action === "shift.deleted" ? null : readState(row.details.input);
  if (after === undefined) return [];
  return [{ empId, date, before: day(before), after: day(after) }];
}

type NoteLabel = { note: string | null; shift: string | null };

function idOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** A schedule note's type name and the name of the shift it sits on. */
export function noteLabelForAuditRow(
  row: ShiftAuditRow,
  resolvers: ShiftChangeResolvers,
  noteNames: ReadonlyMap<number, string>,
): NoteLabel {
  const typeId = idOf(row.details.indicatorTypeId);
  const shift = row.details.shift;
  const shiftRecord =
    shift && typeof shift === "object" ? (shift as Record<string, unknown>) : null;
  const shiftId = idOf(shiftRecord?.shiftId);
  const jobId = idOf(shiftRecord?.jobId);
  let shiftName: string | null = null;
  if (shiftRecord && jobId !== null) {
    const definition = resolvers.segment(shiftId, jobId);
    shiftName = definition?.shiftName ?? definition?.jobName ?? null;
  }
  return { note: typeId === null ? null : (noteNames.get(typeId) ?? null), shift: shiftName };
}

/**
 * Adds each schedule edit's Before and After, and each schedule note's names,
 * loading each organization's names once.
 */
export async function withShiftChanges<TEntry extends ShiftAuditRow>(
  entries: TEntry[],
  loadResolvers: (orgId: string) => Promise<ShiftChangeResolvers>,
  loadNoteNames?: (orgId: string) => Promise<ReadonlyMap<number, string>>,
): Promise<
  Array<
    TEntry & {
      shiftChange?: ShiftChange | null;
      shiftCells?: AuditShiftCell[];
      noteLabel?: NoteLabel | null;
    }
  >
> {
  const byOrg = new Map<string, Promise<ShiftChangeResolvers>>();
  const notesByOrg = new Map<string, Promise<ReadonlyMap<number, string>>>();
  const resolversFor = (orgId: string) => {
    if (!byOrg.has(orgId)) byOrg.set(orgId, loadResolvers(orgId));
    return byOrg.get(orgId)!;
  };
  return Promise.all(
    entries.map(async (entry) => {
      if (entry.orgId && entry.resourceType === "schedule_note" && loadNoteNames) {
        const orgId = entry.orgId;
        if (!notesByOrg.has(orgId)) notesByOrg.set(orgId, loadNoteNames(orgId));
        const [resolvers, noteNames] = await Promise.all([
          resolversFor(orgId),
          notesByOrg.get(orgId)!,
        ]);
        return { ...entry, noteLabel: noteLabelForAuditRow(entry, resolvers, noteNames) };
      }
      if (!entry.orgId || entry.resourceType !== "shift" || !("before" in entry.details)) {
        return entry;
      }
      const resolvers = await resolversFor(entry.orgId);
      return {
        ...entry,
        shiftChange: shiftChangeForAuditRow(entry, resolvers),
        shiftCells: shiftCellsForAuditRow(entry, resolvers),
      };
    }),
  );
}
