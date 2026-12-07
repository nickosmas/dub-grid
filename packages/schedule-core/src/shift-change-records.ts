/** One side of a recorded change to a shift or absence (item 65b). */
export interface ShiftChangeItemState {
  shiftId?: number | null;
  jobId?: number | null;
  isMentored?: boolean;
  absenceTypeId?: number | null;
  scope?: "allDay" | "restOfDay";
  /** "HH:MM" set on this shift alone; null runs at the shift's own hours. */
  start: string | null;
  end: string | null;
}

/** The part a shift played in an approved request. */
export type ShiftChangeRequestRole = "given" | "taken" | "called_off";

/** What happened to one shift, or a day's absence, in a recorded change. */
export interface ShiftChangeRecord {
  item: "shift" | "absence";
  /** The shift's lasting key (item 65a); null for an absence. */
  shiftKey: string | null;
  kind: "added" | "removed" | "changed";
  from: ShiftChangeItemState | null;
  to: ShiftChangeItemState | null;
  requestRole?: ShiftChangeRequestRole | null;
}

/** A `schedule_shift_changes` row as the server reads it. */
export interface ShiftChangeRecordRow {
  item: string;
  shift_key: string | null;
  kind: string;
  from_item: ShiftChangeItemState | null;
  to_item: ShiftChangeItemState | null;
  request_role?: string | null;
}

const ROLES = new Set<string>(["given", "taken", "called_off"]);

export function shiftChangeRecordFromRow(row: ShiftChangeRecordRow): ShiftChangeRecord {
  return {
    item: row.item === "absence" ? "absence" : "shift",
    shiftKey: row.shift_key ?? null,
    kind: row.kind === "added" || row.kind === "removed" ? row.kind : "changed",
    from: row.from_item ?? null,
    to: row.to_item ?? null,
    requestRole:
      row.request_role && ROLES.has(row.request_role)
        ? (row.request_role as ShiftChangeRequestRole)
        : null,
  };
}

function sameItemState(
  left: ShiftChangeItemState | null,
  right: ShiftChangeItemState | null,
): boolean {
  if (!left || !right) return left === right;
  return (
    (left.shiftId ?? null) === (right.shiftId ?? null) &&
    (left.jobId ?? null) === (right.jobId ?? null) &&
    Boolean(left.isMentored) === Boolean(right.isMentored) &&
    (left.absenceTypeId ?? null) === (right.absenceTypeId ?? null) &&
    (left.scope ?? null) === (right.scope ?? null) &&
    (left.start ?? null) === (right.start ?? null) &&
    (left.end ?? null) === (right.end ?? null)
  );
}

/**
 * One day's records across several changes, oldest first, folded per shift:
 * each shift's earliest before and latest after, as staff are assumed to have
 * seen nothing in between. A shift that ends as it started drops out, and
 * the latest approval's part in it stays.
 */
export function foldShiftChangeRecords(
  changes: ReadonlyArray<readonly ShiftChangeRecord[]>,
): ShiftChangeRecord[] {
  const byKey = new Map<string, ShiftChangeRecord>();
  let unkeyed = 0;
  for (const records of changes) {
    for (const record of records) {
      const key =
        record.item === "absence" ? "absence" : (record.shiftKey ?? `unkeyed-${unkeyed++}`);
      const earlier = byKey.get(key);
      byKey.set(
        key,
        earlier
          ? {
              ...record,
              from: earlier.from,
              requestRole: record.requestRole ?? earlier.requestRole ?? null,
            }
          : { ...record },
      );
    }
  }
  const folded: ShiftChangeRecord[] = [];
  for (const record of byKey.values()) {
    if (sameItemState(record.from, record.to)) continue;
    folded.push({
      ...record,
      kind: record.from == null ? "added" : record.to == null ? "removed" : "changed",
    });
  }
  return folded;
}
