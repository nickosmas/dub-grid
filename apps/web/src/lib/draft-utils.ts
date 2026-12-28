import { alignSegmentsToBefore } from "@dubgrid/schedule-core";
import type { ShiftMap } from "@/types";
import { expandDelimitedTimeRanges } from "@/lib/shift-diff-badges";

/** One side of a published-cell comparison, in the shape both the draft map and publish history can supply. */
export interface CellChangeSide {
  segments: ReadonlyArray<{
    shiftId: number | null;
    jobId: number;
    isMentored?: boolean;
    shiftKey?: string | null;
  }>;
  absenceTypeId: number | null;
  customStartTime: string | null;
  customEndTime: string | null;
}

/**
 * How many shifts a change to an already-published cell added without
 * touching what was there. Adding a second shift beside a published one makes
 * a double shift, and the grid already rings that pill green as "new"; the
 * cell-level `draftKind` still says "modified", so the banner used to count it
 * as an edit. Returns 0 when anything published changed (replaced, removed,
 * retimed, or an absence swapped), so those stay edits. Published shifts are
 * matched the way the pills are, by shift and job rather than position: an
 * earlier shift added in front of a published one is still an addition.
 */
export function countShiftsAddedToPublishedCell(
  before: CellChangeSide,
  after: CellChangeSide,
): number {
  if (before.segments.length === 0 || after.segments.length <= before.segments.length) return 0;
  if ((before.absenceTypeId ?? null) !== (after.absenceTypeId ?? null)) return 0;

  const beforeTimes = expandDelimitedTimeRanges(
    before.customStartTime,
    before.customEndTime,
    before.segments.length,
  );
  const afterTimes = expandDelimitedTimeRanges(
    after.customStartTime,
    after.customEndTime,
    after.segments.length,
  );

  const alignment = alignSegmentsToBefore(
    before.segments,
    after.segments,
    (segment) => `${segment.shiftId ?? ""}:${segment.jobId}`,
    (segment) => segment.shiftKey ?? null,
  );

  const preserved = before.segments.every((segment, index) => {
    const afterIndex = alignment.indexOf(index);
    const other = after.segments[afterIndex];
    return (
      !!other &&
      (segment.shiftId ?? null) === (other.shiftId ?? null) &&
      segment.jobId === other.jobId &&
      (segment.isMentored ?? false) === (other.isMentored ?? false) &&
      beforeTimes[index]?.start === afterTimes[afterIndex]?.start &&
      beforeTimes[index]?.end === afterTimes[afterIndex]?.end
    );
  });

  return preserved ? after.segments.length - before.segments.length : 0;
}

/**
 * How many changes one draft cell contributes to a total: the added shifts
 * when that is all that changed, otherwise the cell itself. Keeps the headline
 * count, the per-editor rows, the out-of-window groups, and the server audit
 * summary agreeing with the chips.
 */
export function countDraftEntryChanges(entry: ShiftMap[string]): number {
  if (entry.draftKind == null) return 0;
  if (entry.draftKind !== "modified") return 1;
  return Math.max(1, countShiftsAddedToPublishedEntry(entry));
}

/** Splits a `modified` draft cell into the added-shift count the banner should report as new. */
export function countShiftsAddedToPublishedEntry(entry: ShiftMap[string]): number {
  const toSegments = (
    segments: ShiftMap[string]["segments"],
    assignmentIds: number[] | undefined,
  ) =>
    segments && segments.length > 0
      ? segments
      : (assignmentIds ?? []).map((id) => ({ shiftId: id, jobId: -1 }));
  return countShiftsAddedToPublishedCell(
    {
      segments: toSegments(entry.publishedSegments, entry.publishedAssignmentDefinitionIds),
      // Whichever absence the cell carries: a rest-of-day one changing (item 45)
      // keeps an added shift an edit.
      absenceTypeId: entry.publishedAbsenceTypeId ?? entry.publishedRestOfDayAbsenceTypeId ?? null,
      customStartTime: entry.publishedCustomStartTime ?? null,
      customEndTime: entry.publishedCustomEndTime ?? null,
    },
    {
      segments: toSegments(entry.segments, entry.assignmentIds),
      absenceTypeId: entry.absenceTypeId ?? entry.restOfDayAbsenceTypeId ?? null,
      customStartTime: entry.customStartTime ?? null,
      customEndTime: entry.customEndTime ?? null,
    },
  );
}

export interface DraftBreakdown {
  newShifts: number;
  /** New whole-day absences, such as a day off; counted apart so "New shifts" is only shifts. */
  newAbsences: number;
  modifiedShifts: number;
  deletedShifts: number;
  newNotes: number;
  deletedNotes: number;
  totalChanges: number;
}

export interface DateRangeFilter {
  /** Inclusive lower bound, formatted as YYYY-MM-DD (local). */
  startDateKey: string;
  /** Inclusive upper bound, formatted as YYYY-MM-DD (local). */
  endDateKey: string;
}

/**
 * The part of a publish window that a publish writes: from today on. Publish
 * discards the drafts on days before today (F-253), so whatever describes a
 * publish counts only these days (F-269). Empty (start after end) when the
 * whole window has passed.
 */
export function publishableDateRange(range: DateRangeFilter, todayKey: string): DateRangeFilter {
  return {
    startDateKey: range.startDateKey < todayKey ? todayKey : range.startDateKey,
    endDateKey: range.endDateKey,
  };
}

/**
 * Extracts the YYYY-MM-DD date suffix from a shift or note map key.
 * - Shift keys: `${empId}_${dateKey}`
 * - Note keys: `${empId}_${dateKey}` or `${empId}_${dateKey}_${focusAreaId}`
 * Returns null if the key doesn't contain a recognizable date segment.
 */
export function extractDateKeyFromCellKey(key: string): string | null {
  const parts = key.split("_");
  if (parts.length < 2) return null;
  const candidate = parts[1] ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(candidate) ? candidate : null;
}

function isInRange(dateKey: string, range?: DateRangeFilter): boolean {
  if (!range) return true;
  return dateKey >= range.startDateKey && dateKey <= range.endDateKey;
}

function countsDate(
  cellKey: string,
  range: DateRangeFilter | undefined,
  includeDate: ((dateKey: string) => boolean) | undefined,
): boolean {
  if (!range && !includeDate) return true;
  const dateKey = extractDateKeyFromCellKey(cellKey);
  if (!dateKey) return false;
  return (!range || isInRange(dateKey, range)) && (!includeDate || includeDate(dateKey));
}

export function computeDraftBreakdown(
  shifts: ShiftMap,
  notes: Record<
    string,
    { indicatorTypeId: number; status: "published" | "draft" | "draft_deleted" }[]
  >,
  range?: DateRangeFilter,
  /** Narrows the count to some days, as the banner counts only published ones. */
  includeDate?: (dateKey: string) => boolean,
): DraftBreakdown {
  let newShifts = 0;
  let newAbsences = 0;
  let modifiedShifts = 0;
  let deletedShifts = 0;
  let newNotes = 0;
  let deletedNotes = 0;

  for (const [key, entry] of Object.entries(shifts)) {
    if (entry.draftKind == null) continue;
    if (!countsDate(key, range, includeDate)) continue;
    switch (entry.draftKind) {
      case "new":
        if (isWholeDayAbsenceEntry(entry)) newAbsences++;
        else newShifts++;
        break;
      case "modified": {
        const added = countShiftsAddedToPublishedEntry(entry);
        if (added > 0) newShifts += added;
        else modifiedShifts++;
        break;
      }
      case "deleted":
        deletedShifts++;
        break;
    }
  }

  for (const [key, noteList] of Object.entries(notes)) {
    if (!countsDate(key, range, includeDate)) continue;
    for (const note of noteList) {
      if (note.status === "draft") newNotes++;
      if (note.status === "draft_deleted") deletedNotes++;
    }
  }

  return {
    newShifts,
    newAbsences,
    modifiedShifts,
    deletedShifts,
    newNotes,
    deletedNotes,
    totalChanges:
      newShifts + newAbsences + modifiedShifts + deletedShifts + newNotes + deletedNotes,
  };
}

/** Days holding a draft staff can't see yet: a shift, absence or note change. */
export function draftDateKeys(
  shifts: ShiftMap,
  notes: Record<string, { status: "published" | "draft" | "draft_deleted" }[]>,
): Set<string> {
  const keys = new Set<string>();
  for (const [key, entry] of Object.entries(shifts)) {
    if (entry.draftKind == null) continue;
    const dateKey = extractDateKeyFromCellKey(key);
    if (dateKey) keys.add(dateKey);
  }
  for (const [key, noteList] of Object.entries(notes)) {
    if (!noteList.some((note) => note.status !== "published")) continue;
    const dateKey = extractDateKeyFromCellKey(key);
    if (dateKey) keys.add(dateKey);
  }
  return keys;
}

/** A cell that is a whole-day absence (a day off, vacation), not worked time. */
export function isWholeDayAbsenceEntry(entry: { absenceTypeId?: number | null }): boolean {
  return entry.absenceTypeId != null;
}

export interface OutOfWindowDraftGroup {
  /** Sortable key — the YYYY-MM-DD start of the grouping period. */
  periodKey: string;
  /** Local Date for the period's first day, suitable for navigation. */
  periodStart: Date;
  /** Total draft count (shifts + notes) in this period. */
  count: number;
  /** Of those, the drafts a status change wrote (someone Away), by whose. */
  statusCount: number;
  /** Whose status changes they are, in the order first met. */
  statusEmpIds: string[];
}

/**
 * Groups draft-bearing dates that fall OUTSIDE the given window into period
 * buckets (defined by `getPeriodKey` / `parsePeriodKey` so callers can decide
 * whether buckets are weeks, pay periods, or months — matching the user's
 * current view granularity). Used to surface "you also have N drafts in
 * other weeks" so the user knows the banner publish won't touch them.
 */
export function computeOutOfWindowDraftGroups(
  shifts: ShiftMap,
  notes: Record<
    string,
    { indicatorTypeId: number; status: "published" | "draft" | "draft_deleted" }[]
  >,
  window: DateRangeFilter,
  getPeriodKey: (dateKey: string) => string,
  parsePeriodKey: (periodKey: string) => Date,
  /** Whether a day's draft is a status change's own: they're Away that day. */
  isStatusDay?: (empId: string, dateKey: string) => boolean,
): OutOfWindowDraftGroup[] {
  const counts = new Map<string, number>();
  const statusCounts = new Map<string, number>();
  const statusEmpIds = new Map<string, string[]>();

  const tally = (dateKey: string | null, count: number, empId?: string) => {
    if (!dateKey) return;
    if (isInRange(dateKey, window)) return;
    const periodKey = getPeriodKey(dateKey);
    counts.set(periodKey, (counts.get(periodKey) ?? 0) + count);
    if (!empId || !isStatusDay?.(empId, dateKey)) return;
    statusCounts.set(periodKey, (statusCounts.get(periodKey) ?? 0) + count);
    const ids = statusEmpIds.get(periodKey) ?? [];
    if (!ids.includes(empId)) statusEmpIds.set(periodKey, [...ids, empId]);
  };

  for (const [key, entry] of Object.entries(shifts)) {
    if (entry.draftKind == null) continue;
    tally(extractDateKeyFromCellKey(key), countDraftEntryChanges(entry), key.split("_")[0]);
  }

  for (const [key, noteList] of Object.entries(notes)) {
    const dateKey = extractDateKeyFromCellKey(key);
    if (!dateKey || isInRange(dateKey, window)) continue;
    const periodKey = getPeriodKey(dateKey);
    for (const note of noteList) {
      if (note.status === "draft" || note.status === "draft_deleted") {
        counts.set(periodKey, (counts.get(periodKey) ?? 0) + 1);
      }
    }
  }

  return [...counts.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([periodKey, count]) => ({
      periodKey,
      periodStart: parsePeriodKey(periodKey),
      count,
      statusCount: statusCounts.get(periodKey) ?? 0,
      statusEmpIds: statusEmpIds.get(periodKey) ?? [],
    }));
}

/** What went, when `after` is what is left of `before`. */
export function subtractDraftBreakdown(
  before: DraftBreakdown,
  after: DraftBreakdown,
): DraftBreakdown {
  const gone = { ...before };
  for (const key of Object.keys(gone) as (keyof DraftBreakdown)[]) {
    gone[key] = Math.max(0, before[key] - after[key]);
  }
  return gone;
}

export function draftBreakdownsEqual(left: DraftBreakdown, right: DraftBreakdown): boolean {
  return (
    left.newShifts === right.newShifts &&
    left.newAbsences === right.newAbsences &&
    left.modifiedShifts === right.modifiedShifts &&
    left.deletedShifts === right.deletedShifts &&
    left.newNotes === right.newNotes &&
    left.deletedNotes === right.deletedNotes &&
    left.totalChanges === right.totalChanges
  );
}

export function formatDraftBreakdownSummary(breakdown: DraftBreakdown): string {
  const parts: string[] = [];

  if (breakdown.newShifts > 0) {
    parts.push(`${breakdown.newShifts} new shift${breakdown.newShifts === 1 ? "" : "s"}`);
  }
  if (breakdown.newAbsences > 0) {
    parts.push(`${breakdown.newAbsences} new absence${breakdown.newAbsences === 1 ? "" : "s"}`);
  }
  if (breakdown.modifiedShifts > 0) {
    parts.push(
      `${breakdown.modifiedShifts} edited shift${breakdown.modifiedShifts === 1 ? "" : "s"}`,
    );
  }
  if (breakdown.deletedShifts > 0) {
    parts.push(
      `${breakdown.deletedShifts} deleted shift${breakdown.deletedShifts === 1 ? "" : "s"}`,
    );
  }
  if (breakdown.newNotes > 0) {
    parts.push(`${breakdown.newNotes} new note${breakdown.newNotes === 1 ? "" : "s"}`);
  }
  if (breakdown.deletedNotes > 0) {
    parts.push(`${breakdown.deletedNotes} removed note${breakdown.deletedNotes === 1 ? "" : "s"}`);
  }

  return parts.length > 0 ? parts.join(", ") : "No unpublished changes";
}

/** Whose status-change drafts fall in `window`, in the order first met. */
export function statusDraftEmpIds(
  shifts: ShiftMap,
  window: DateRangeFilter,
  isStatusDay: (empId: string, dateKey: string) => boolean,
): string[] {
  const ids: string[] = [];
  for (const [key, entry] of Object.entries(shifts)) {
    if (entry.draftKind == null) continue;
    const dateKey = extractDateKeyFromCellKey(key);
    const empId = key.split("_")[0];
    if (!dateKey || !isInRange(dateKey, window) || !empId) continue;
    if (isStatusDay(empId, dateKey) && !ids.includes(empId)) ids.push(empId);
  }
  return ids;
}

/** The discard confirmation's word on Away drafts it leaves (migration 143). */
export function describeKeptStatusDrafts(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  const subject =
    names.length === 1
      ? `${names[0]}'s Away changes`
      : `Away changes for ${names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.length} people`}`;
  return `${subject} stay. Change their status to undo them.`;
}
