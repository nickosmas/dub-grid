import {
  computeCoverageCategorySnapshots,
  type CoverageComputationInput,
  type CoverageStatus,
} from "./coverage";
import {
  buildCoverageMatrix,
  summarizeCoverageMatrixRows,
  type CoverageMatrix,
  type CoverageMatrixCell,
} from "./coverage-matrix";
import { formatLocalDateKey, getScheduleWeekStartDate, parseLocalDateKey } from "./dates";
import type { WorkLimitPerson } from "./work-limit-text";

/** One person's day on one side. Satisfies 47b's `CoverageDaySide`. */
export interface CoverageSuggestionDay {
  assignmentIds: number[];
  mentoredAssignmentIds: number[];
  /** An all-day absence. */
  absenceTypeId: number | null;
  /** The absence for the rest of a worked day. */
  restOfDayAbsenceTypeId: number | null;
}

export type CoverageSide = "draft" | "published";

/** What applying a suggestion writes: one person's whole day on one side. */
export interface CoverageDayOverride {
  employeeId: string;
  dateKey: string;
  side: CoverageSide;
  day: CoverageSuggestionDay;
}

export interface CoverageCellEffect {
  rowKey: string;
  dateKey: string;
  past: boolean;
  draftBefore: CoverageStatus;
  draftAfter: CoverageStatus;
  publishedBefore: CoverageStatus | null;
  publishedAfter: CoverageStatus | null;
}

export interface CoverageMeasurement {
  effects: CoverageCellEffect[];
  /** Cells short before and not after, among cells that have not started. */
  closes: number;
  /** Cells not short before and short after. */
  opens: number;
  /** Staff added to short cells, summed. */
  filled: number;
  /** Staff taken from cells that end up short, summed. */
  worsened: number;
  /** Cells over before and not after. */
  clearsOver: number;
}

/** Everything needed to count coverage again with some days changed. */
export interface CoverageMeasureInput {
  matrix: CoverageMatrix;
  coverage: Omit<
    CoverageComputationInput,
    "dates" | "assignmentIdsForKey" | "coverageCreditForKey" | "includeContributors"
  >;
  /** The organization's mentored credit, 0 to 1. */
  mentoredCredit: number;
  /** Added open shifts as published; `coverage.datedNeeds` holds the draft's. */
  publishedDatedNeeds?: CoverageComputationInput["datedNeeds"];
  draftDay: (employeeId: string, dateKey: string) => CoverageSuggestionDay;
  publishedDay: (employeeId: string, dateKey: string) => CoverageSuggestionDay;
}

const EPSILON = 1e-9;

function shortageOf(status: CoverageStatus): number {
  return Math.max(0, Math.round((status.required - status.actual) * 1e6) / 1e6);
}

function isShort(status: CoverageStatus): boolean {
  return status.actual < status.required - EPSILON;
}

function isOver(status: CoverageStatus): boolean {
  return status.actual > status.required + EPSILON;
}

function sameStatus(left: CoverageStatus | null, right: CoverageStatus | null): boolean {
  if (!left || !right) return left === right;
  return (
    Math.abs(left.actual - right.actual) <= EPSILON &&
    Math.abs(left.required - right.required) <= EPSILON
  );
}

// A matrix is never changed once built, and a build measures each one many times.
const cellLookups = new WeakMap<CoverageMatrix, Map<string, CoverageMatrixCell>>();

function cellLookup(matrix: CoverageMatrix): Map<string, CoverageMatrixCell> {
  const known = cellLookups.get(matrix);
  if (known) return known;
  const cells = new Map<string, CoverageMatrixCell>();
  for (const row of matrix.rows) {
    for (const cell of row.cells) if (cell) cells.set(`${row.rowKey}|${cell.dateKey}`, cell);
  }
  cellLookups.set(matrix, cells);
  return cells;
}

/** Coverage on one side for some dates, keyed `rowKey|dateKey`. */
function countSide(
  input: CoverageMeasureInput,
  side: CoverageSide,
  dateKeys: string[],
  overrides: ReadonlyMap<string, CoverageSuggestionDay>,
): Map<string, CoverageStatus> {
  const lookup = side === "draft" ? input.draftDay : input.publishedDay;
  const dayOf = (employeeId: string, dateKey: string) =>
    overrides.get(`${side}|${employeeId}|${dateKey}`) ?? lookup(employeeId, dateKey);
  const keyOf = formatLocalDateKey;
  const snapshots = computeCoverageCategorySnapshots({
    ...input.coverage,
    ...(side === "published" ? { datedNeeds: input.publishedDatedNeeds } : {}),
    dates: dateKeys.map(parseLocalDateKey),
    assignmentIdsForKey: (employeeId, date) => dayOf(employeeId, keyOf(date)).assignmentIds,
    coverageCreditForKey: (employeeId, date, assignmentId) =>
      dayOf(employeeId, keyOf(date)).mentoredAssignmentIds.includes(assignmentId)
        ? input.mentoredCredit
        : 1,
  });
  return new Map(
    snapshots.map((snapshot) => [`${snapshot.rowKey}|${keyOf(snapshot.date)}`, snapshot.status]),
  );
}

// Counts of an unchanged schedule, by input and side and date. A measure input
// is never changed once made (a change makes a new one), so they stay true.
const beforeCounts = new WeakMap<CoverageMeasureInput, Map<string, Map<string, CoverageStatus>>>();

/** {@link countSide} with no overrides, each date counted once per input. */
function countBefore(
  input: CoverageMeasureInput,
  side: CoverageSide,
  dateKeys: string[],
): Map<string, CoverageStatus> {
  let byDate = beforeCounts.get(input);
  if (!byDate) {
    byDate = new Map();
    beforeCounts.set(input, byDate);
  }
  const counts = new Map<string, CoverageStatus>();
  for (const dateKey of dateKeys) {
    const key = `${side}|${dateKey}`;
    let day = byDate.get(key);
    if (!day) {
      day = countSide(input, side, [dateKey], new Map());
      byDate.set(key, day);
    }
    for (const [cellKey, status] of day) counts.set(cellKey, status);
  }
  return counts;
}

// What one person's day adds to each count, by the inputs it depends on. Two
// people in the same areas with the same day add the same.
const dayParts = new WeakMap<
  CoverageMeasureInput["coverage"],
  Map<string, Map<string, CoverageStatus>>
>();
const areasOfPeople = new WeakMap<
  CoverageMeasureInput["coverage"],
  Map<string, ReadonlySet<number>>
>();

function areasOf(coverage: CoverageMeasureInput["coverage"], employeeId: string) {
  let known = areasOfPeople.get(coverage);
  if (!known) areasOfPeople.set(coverage, (known = new Map()));
  let areas = known.get(employeeId);
  if (!areas) {
    areas = new Set(
      [...coverage.employeesByFocusArea]
        .filter(([, employees]) => employees.some((employee) => employee.id === employeeId))
        .map(([focusAreaId]) => focusAreaId),
    );
    known.set(employeeId, areas);
  }
  return areas;
}

/** One person's part of a side's counts on one date, were `day` their day. */
function partOfDay(
  input: CoverageMeasureInput,
  side: CoverageSide,
  employeeId: string,
  dateKey: string,
  day: CoverageSuggestionDay,
): Map<string, CoverageStatus> {
  const { coverage } = input;
  const areas = areasOf(coverage, employeeId);
  let known = dayParts.get(coverage);
  if (!known) dayParts.set(coverage, (known = new Map()));
  const key = [
    dateKey,
    [...areas].join(),
    day.assignmentIds.join(),
    day.mentoredAssignmentIds.join(),
    input.mentoredCredit,
  ].join("|");
  let part = known.get(key);
  if (!part) {
    part = countSide(
      {
        ...input,
        coverage: {
          ...coverage,
          focusAreas: coverage.focusAreas.filter((area) => areas.has(area.id)),
          employeesByFocusArea: new Map([...areas].map((id) => [id, [{ id: employeeId }]])),
        },
      },
      side,
      [dateKey],
      new Map([[`${side}|${employeeId}|${dateKey}`, day]]),
    );
    known.set(key, part);
  }
  return part;
}

/** The input counting only these people, for their part of each count. */
function onlyEmployees(
  input: CoverageMeasureInput,
  employeeIds: ReadonlySet<string>,
): CoverageMeasureInput {
  const employeesByFocusArea = new Map(
    [...input.coverage.employeesByFocusArea].map(([focusAreaId, employees]) => [
      focusAreaId,
      employees.filter((employee) => employeeIds.has(employee.id)),
    ]),
  );
  return { ...input, coverage: { ...input.coverage, employeesByFocusArea } };
}

/**
 * Each count with one part of it swapped: `total - partBefore + partAfter`.
 * A count is a sum over people, so this is the count with the part's days changed.
 */
function withPartReplaced(
  total: Map<string, CoverageStatus>,
  partBefore: Map<string, CoverageStatus>,
  partAfter: Map<string, CoverageStatus>,
): Map<string, CoverageStatus> {
  const result = new Map<string, CoverageStatus>();
  for (const [key, status] of total) {
    const before = partBefore.get(key)?.actual ?? 0;
    const after = partAfter.get(key)?.actual ?? 0;
    if (Math.abs(after - before) <= EPSILON) {
      result.set(key, status);
      continue;
    }
    const actual = Math.round((status.actual - before + after) * 1e6) / 1e6;
    result.set(key, { ...status, actual, isMet: actual >= status.required });
  }
  return result;
}

/**
 * Counts coverage again with some days changed and reports every cell whose
 * count moves. Before and after are both counted here, by the same engine,
 * so the difference is exact whatever produced the matrix.
 */
export function measureCoverageChange(
  input: CoverageMeasureInput,
  overrides: ReadonlyArray<CoverageDayOverride>,
): CoverageMeasurement {
  const result: CoverageMeasurement = {
    effects: [],
    closes: 0,
    opens: 0,
    filled: 0,
    worsened: 0,
    clearsOver: 0,
  };
  if (overrides.length === 0) return result;

  const cells = cellLookup(input.matrix);
  const overrideMap = new Map(
    overrides.map((override) => [
      `${override.side}|${override.employeeId}|${override.dateKey}`,
      override.day,
    ]),
  );
  const dateKeys = [...new Set(overrides.map((override) => override.dateKey))].sort();
  const touchesPublished = overrides.some((override) => override.side === "published");
  const none = new Map<string, CoverageSuggestionDay>();

  // Only the people changed count differently, so the after side is the
  // before side with their own part counted again; the rest is never recounted.
  const employeeIds = new Set(overrides.map((override) => override.employeeId));
  const [firstDate] = dateKeys;
  const afterOf = (side: CoverageSide, before: Map<string, CoverageStatus>) => {
    if (employeeIds.size === 1 && dateKeys.length === 1) {
      const [employeeId] = employeeIds;
      const lookup = side === "draft" ? input.draftDay : input.publishedDay;
      const was = lookup(employeeId, firstDate);
      const now = overrideMap.get(`${side}|${employeeId}|${firstDate}`) ?? was;
      return withPartReplaced(
        before,
        partOfDay(input, side, employeeId, firstDate, was),
        partOfDay(input, side, employeeId, firstDate, now),
      );
    }
    const changed = onlyEmployees(input, employeeIds);
    return withPartReplaced(
      before,
      countSide(changed, side, dateKeys, none),
      countSide(changed, side, dateKeys, overrideMap),
    );
  };
  const draftBefore = countBefore(input, "draft", dateKeys);
  const draftAfter = afterOf("draft", draftBefore);
  const publishedBefore = touchesPublished ? countBefore(input, "published", dateKeys) : null;
  const publishedAfter = publishedBefore ? afterOf("published", publishedBefore) : null;

  for (const [key, before] of draftBefore) {
    const after = draftAfter.get(key) ?? before;
    const cell = cells.get(key);
    // A date never published has no published side to report.
    const isPublished = cell?.published != null;
    const pubBefore = isPublished ? (publishedBefore?.get(key) ?? cell.published) : null;
    const pubAfter = isPublished ? (publishedAfter?.get(key) ?? pubBefore) : null;
    if (sameStatus(before, after) && sameStatus(pubBefore, pubAfter)) continue;

    const [rowKey, dateKey] = key.split("|");
    const past = cell?.past ?? false;
    result.effects.push({
      rowKey,
      dateKey,
      past,
      draftBefore: before,
      draftAfter: after,
      publishedBefore: pubBefore,
      publishedAfter: pubAfter,
    });
    if (past) continue;
    const shortBefore = shortageOf(before);
    const shortAfter = shortageOf(after);
    if (isShort(before) && !isShort(after)) result.closes += 1;
    if (!isShort(before) && isShort(after)) result.opens += 1;
    if (shortAfter < shortBefore) result.filled += shortBefore - shortAfter;
    if (shortAfter > shortBefore) result.worsened += shortAfter - shortBefore;
    if (isOver(before) && !isOver(after)) result.clearsOver += 1;
  }
  result.filled = Math.round(result.filled * 1e6) / 1e6;
  result.worsened = Math.round(result.worsened * 1e6) / 1e6;
  return result;
}

export type CoverageAvailability =
  | { kind: "free" }
  | { kind: "absence"; absenceTypeId: number }
  | { kind: "restOfDayAbsence"; absenceTypeId: number }
  | { kind: "overlap"; dateKey: string; assignmentId: number }
  | { kind: "unverified"; dateKey: string }
  /** A pickup, swap or call-off waits on this person that day. */
  | { kind: "request"; dateKey: string }
  /** Working this day would make `days` in a row, over the limit. */
  | { kind: "workRun"; days: number }
  /** Working this day would make `days` in its Sunday-to-Saturday week, over the limit. */
  | { kind: "workWeek"; days: number }
  /** The shift has already begun, so nobody can be given it now. */
  | { kind: "started" }
  /** The person already works that day; only a scheduler adds a second shift. */
  | { kind: "doubleShift" }
  /** The person works only the shifts they chose, and this is not one. */
  | { kind: "onlyShifts" }
  /** The person works only the jobs they chose, and this is not one. */
  | { kind: "onlyJobs" }
  /** The scheduler left the person out of this build. */
  | { kind: "excluded" }
  /** The person is away until `until`, their first day back (YYYY-MM-DD). */
  | { kind: "away"; until: string | null }
  /** The day is after the person's last day (YYYY-MM-DD), when they're offboarded. */
  | { kind: "leaving"; lastDay: string }
  /** The day is before the person's first day (YYYY-MM-DD, 51g4). */
  | { kind: "notStarted"; firstDay: string };

/** A person's shift preference: flexible ("prefers") or strict ("only"). */
export interface CoverageShiftPreference {
  mode: "prefers" | "only";
  /** Shift category ids. */
  shiftIds: number[];
}

/** A person's job preference, as for shifts: flexible ("prefers") or strict ("only"). */
export interface CoverageJobPreference {
  mode: "prefers" | "only";
  jobIds: number[];
}

export interface CoveragePickupRequest {
  requestId: string;
  employeeId: string;
  dateKey: string;
  focusAreaId: number;
  assignmentIds: number[];
}

export interface CoverageSuggestionPerson {
  id: string;
  name: string;
  active: boolean;
  focusAreaIds: number[];
}

export interface CoverageSuggestionInput extends CoverageMeasureInput {
  /** Every loaded date, so a move into the next week can still be moved back. */
  dateKeys: ReadonlyArray<string>;
  people: ReadonlyArray<CoverageSuggestionPerson>;
  qualifiedFor: (employeeId: string, assignmentId: number) => boolean;
  /** Whether the person can take the assignment on that date, against the draft. */
  availability: (employeeId: string, dateKey: string, assignmentId: number) => CoverageAvailability;
  /**
   * `availability` once each changed day holds exactly what it is given. A
   * restore or move back asks it, since the day it returns may still hold
   * other work and the days beside it may have filled since.
   */
  availabilityAfter?: (
    changed: ReadonlyArray<CoverageDayOverride>,
  ) => CoverageSuggestionInput["availability"];
  /**
   * Whether an assignment on that date has begun. Work that has is history: no
   * fix adds it, takes it away or moves it. Nothing has when omitted.
   */
  hasStarted?: (dateKey: string, assignmentId: number) => boolean;
  /** A pending request where the person is requester or target on that date. */
  hasRequest: (employeeId: string, dateKey: string) => boolean;
  pendingPickups: ReadonlyArray<CoveragePickupRequest>;
  /**
   * Why working this day, with the days `worked` reports, would break a limit
   * on days worked, or null. A restore or move back adds work without asking
   * `availability`, so it checks this for each day it adds.
   */
  workLimit?: (
    employeeId: string,
    dateKey: string,
    worked: (dateKey: string) => boolean,
  ) => CoverageAvailability | null;
}

export type CoverageSuggestionKind =
  "moveBack" | "restore" | "assign" | "approvePickup" | "pattern";

/** What a suggestion is about, for its words. */
export interface CoverageSuggestionSubject {
  rowKey: string;
  focusAreaId: number;
  assignmentId: number;
  dateKey: string;
  /** Move back: the date the shift went to. */
  otherDateKey: string | null;
  /** Move back: the work the shift changed to. Assign: other work kept that day. */
  otherAssignmentIds: number[];
}

export interface CoverageSuggestion {
  id: string;
  kind: CoverageSuggestionKind;
  employeeId: string | null;
  requestId: string | null;
  /** True only for an approval, which publishes and cannot be undone here. */
  final: boolean;
  subject: CoverageSuggestionSubject;
  /** The short cells it helps (for a pattern, the cells that repeat). */
  targets: { rowKey: string; dateKey: string }[];
  overrides: CoverageDayOverride[];
  effects: CoverageCellEffect[];
  closes: number;
  filled: number;
  clearsOver: number;
}

export interface CoverageRuledOut {
  rowKey: string;
  dateKey: string;
  employeeId: string;
  requestId: string | null;
  reason: Exclude<CoverageAvailability, { kind: "free" }>;
}

export interface CoverageSuggestions {
  suggestions: CoverageSuggestion[];
  ruledOut: CoverageRuledOut[];
}

const KIND_ORDER: Record<CoverageSuggestionKind, number> = {
  moveBack: 0,
  restore: 1,
  approvePickup: 2,
  assign: 3,
  pattern: 4,
};

interface ShortCell {
  rowKey: string;
  focusAreaId: number;
  cell: CoverageMatrixCell;
}

function shortCells(matrix: CoverageMatrix): ShortCell[] {
  const cells: ShortCell[] = [];
  for (const row of matrix.rows) {
    for (const cell of row.cells) {
      if (cell && cell.kind === "short" && !cell.past) {
        cells.push({ rowKey: row.rowKey, focusAreaId: row.focusAreaId, cell });
      }
    }
  }
  return cells;
}

function withAssignments(
  day: CoverageSuggestionDay,
  assignmentIds: number[],
): CoverageSuggestionDay {
  return {
    ...day,
    assignmentIds: [
      ...day.assignmentIds,
      ...assignmentIds.filter((id) => !day.assignmentIds.includes(id)),
    ],
    absenceTypeId: null,
  };
}

/** The other end of a move: the nearest loaded date (earlier on a tie) the draft gave this shift. */
function findMovedTo(
  input: CoverageSuggestionInput,
  employeeId: string,
  assignmentId: number,
  dateKey: string,
): string | null {
  const here = parseLocalDateKey(dateKey).getTime();
  let best: { dateKey: string; distance: number } | null = null;
  for (const candidate of input.dateKeys) {
    if (candidate === dateKey) continue;
    if (!input.draftDay(employeeId, candidate).assignmentIds.includes(assignmentId)) continue;
    if (input.publishedDay(employeeId, candidate).assignmentIds.includes(assignmentId)) continue;
    if (input.hasStarted?.(candidate, assignmentId)) continue;
    const distance = Math.abs(parseLocalDateKey(candidate).getTime() - here);
    if (
      !best ||
      distance < best.distance ||
      (distance === best.distance && candidate < best.dateKey)
    ) {
      best = { dateKey: candidate, distance };
    }
  }
  return best?.dateKey ?? null;
}

/** Whether a change adds staff to a requirement already at its most. */
function pastMaximum(effect: CoverageCellEffect): boolean {
  const { maximum, actual } = effect.draftAfter;
  return (
    maximum != null && actual > maximum + EPSILON && actual > effect.draftBefore.actual + EPSILON
  );
}

function keeps(measurement: CoverageMeasurement): boolean {
  return (
    (measurement.closes > 0 || measurement.filled > 0) &&
    measurement.opens === 0 &&
    measurement.worsened === 0 &&
    !measurement.effects.some((effect) => effect.past || pastMaximum(effect))
  );
}

function targetsOf(measurement: CoverageMeasurement): { rowKey: string; dateKey: string }[] {
  return measurement.effects
    .filter(
      (effect) =>
        !effect.past &&
        effect.draftBefore.actual < effect.draftBefore.required - EPSILON &&
        effect.draftAfter.actual > effect.draftBefore.actual + EPSILON,
    )
    .map(({ rowKey, dateKey }) => ({ rowKey, dateKey }));
}

/** Whether a day these overrides add work to would break the input's limit on days worked. */
function breaksWorkLimit(
  input: CoverageSuggestionInput,
  overrides: ReadonlyArray<CoverageDayOverride>,
): boolean {
  const { workLimit } = input;
  if (!workLimit) return false;
  return overrides.some((override) => {
    const { employeeId, dateKey } = override;
    if (override.day.assignmentIds.length === 0) return false;
    if (input.draftDay(employeeId, dateKey).assignmentIds.length > 0) return false;
    // The other days as the overrides leave them, this one as it stands.
    const worked = (key: string) => {
      const other = key === dateKey ? undefined : overrides.find((day) => day.dateKey === key);
      return (other?.day ?? input.draftDay(employeeId, key)).assignmentIds.length > 0;
    };
    return workLimit(employeeId, dateKey, worked) != null;
  });
}

/** Whether these overrides would add or take away work that has already begun. */
function changesStartedWork(
  input: CoverageSuggestionInput,
  overrides: ReadonlyArray<CoverageDayOverride>,
): boolean {
  const { hasStarted } = input;
  if (!hasStarted) return false;
  return overrides.some(({ employeeId, dateKey, day }) => {
    const before = input.draftDay(employeeId, dateKey).assignmentIds;
    const changed = [
      ...before.filter((id) => !day.assignmentIds.includes(id)),
      ...day.assignmentIds.filter((id) => !before.includes(id)),
    ];
    return changed.some((id) => hasStarted(dateKey, id));
  });
}

const EMPTY_DAY: CoverageSuggestionDay = {
  assignmentIds: [],
  mentoredAssignmentIds: [],
  absenceTypeId: null,
  restOfDayAbsenceTypeId: null,
};

/** Whether the person can still work every shift these overrides give back. */
function canReturnTo(
  input: CoverageSuggestionInput,
  overrides: ReadonlyArray<CoverageDayOverride>,
): boolean {
  return overrides.every((override) => {
    const { employeeId, dateKey, day } = override;
    if (day.assignmentIds.length === 0) return true;
    const availability = input.availabilityAfter?.(
      overrides.map((other) => (other === override ? { ...other, day: EMPTY_DAY } : other)),
    );
    return day.assignmentIds.every(
      (assignmentId) =>
        input.qualifiedFor(employeeId, assignmentId) &&
        (!availability || availability(employeeId, dateKey, assignmentId).kind === "free"),
    );
  });
}

/** The draft's own losses in short cells: moves to undo and removals to restore. */
function draftUndoSuggestions(
  input: CoverageSuggestionInput,
  gaps: ShortCell[],
): CoverageSuggestion[] {
  const found: CoverageSuggestion[] = [];
  for (const { rowKey, focusAreaId, cell } of gaps) {
    for (const change of cell.contributorChanges) {
      if (change.draftCredit >= change.publishedCredit || change.publishedAssignmentId == null)
        continue;
      const assignmentId = change.publishedAssignmentId;
      const { employeeId } = change;
      const draftHere = input.draftDay(employeeId, cell.dateKey);
      const publishedHere = input.publishedDay(employeeId, cell.dateKey);
      // Still on the shift with less credit is a mentoring change, not a fix to suggest.
      if (draftHere.assignmentIds.includes(assignmentId)) continue;

      const movedTo = findMovedTo(input, employeeId, assignmentId, cell.dateKey);
      const added = draftHere.assignmentIds.filter(
        (id) => !publishedHere.assignmentIds.includes(id),
      );
      let kind: CoverageSuggestionKind;
      let dates: string[];
      if (movedTo) {
        kind = "moveBack";
        dates = [cell.dateKey, movedTo];
      } else if (added.length > 0) {
        kind = "moveBack";
        dates = [cell.dateKey];
      } else if (draftHere.assignmentIds.length === 0 && draftHere.absenceTypeId != null) {
        continue;
      } else if (input.hasRequest(employeeId, cell.dateKey)) {
        continue;
      } else {
        kind = "restore";
        dates = [cell.dateKey];
      }

      const overrides = dates.map((dateKey) => ({
        employeeId,
        dateKey,
        side: "draft" as const,
        day: input.publishedDay(employeeId, dateKey),
      }));
      if (
        changesStartedWork(input, overrides) ||
        breaksWorkLimit(input, overrides) ||
        !canReturnTo(input, overrides)
      ) {
        continue;
      }
      const measurement = measureCoverageChange(input, overrides);
      if (!keeps(measurement)) continue;
      found.push({
        id: `${kind}:${employeeId}:${[...dates].sort().join(",")}`,
        kind,
        employeeId,
        requestId: null,
        final: false,
        subject: {
          rowKey,
          focusAreaId,
          assignmentId,
          dateKey: cell.dateKey,
          otherDateKey: movedTo,
          otherAssignmentIds: movedTo ? [] : added,
        },
        targets: targetsOf(measurement),
        overrides,
        effects: measurement.effects,
        closes: measurement.closes,
        filled: measurement.filled,
        clearsOver: measurement.clearsOver,
      });
    }
  }
  return found;
}

/** A planned shift for one person in one requirement's cell, as measured. */
function assignFix(
  employeeId: string,
  at: { rowKey: string; focusAreaId: number; assignmentId: number; dateKey: string },
  overrides: CoverageDayOverride[],
  measurement: CoverageMeasurement,
): CoverageSuggestion {
  return {
    id: `assign:${employeeId}:${at.dateKey}:${at.assignmentId}`,
    kind: "assign",
    employeeId,
    requestId: null,
    final: false,
    subject: {
      rowKey: at.rowKey,
      focusAreaId: at.focusAreaId,
      assignmentId: at.assignmentId,
      dateKey: at.dateKey,
      otherDateKey: null,
      otherAssignmentIds: [],
    },
    targets: targetsOf(measurement),
    overrides,
    effects: measurement.effects,
    closes: measurement.closes,
    filled: measurement.filled,
    clearsOver: measurement.clearsOver,
  };
}

function cellAssignments(cell: CoverageMatrixCell): number[] {
  return [
    ...new Set([
      ...cell.shortageDetails.map((detail) => detail.assignmentId),
      cell.preferredOpenAssignmentDefinitionId,
    ]),
  ];
}

function personOutcome(
  input: CoverageSuggestionInput,
  { rowKey, focusAreaId, cell }: ShortCell,
  personId: string,
  tryOrder: number[],
  eligible: ReadonlySet<number>,
): PersonOutcome {
  const { dateKey } = cell;
  const ruledOut = (reason: CoverageRuledOut["reason"]): PersonOutcome => ({
    ruledOut: { rowKey, dateKey, employeeId: personId, requestId: null, reason },
  });
  const draftHere = input.draftDay(personId, dateKey);
  if (draftHere.assignmentIds.some((id) => eligible.has(id))) return null;
  const qualified = tryOrder.filter((id) => input.qualifiedFor(personId, id));
  if (qualified.length === 0) return null;
  // A request waiting on them that day decides their day first.
  if (input.hasRequest(personId, dateKey)) return ruledOut({ kind: "request", dateKey });
  let assignmentId: number | null = null;
  let refusal: CoverageRuledOut["reason"] | null = null;
  for (const id of qualified) {
    const availability = input.availability(personId, dateKey, id);
    if (availability.kind === "free") {
      assignmentId = id;
      break;
    }
    refusal ??= availability;
  }
  if (assignmentId == null) return refusal && ruledOut(refusal);
  const overrides: CoverageDayOverride[] = [
    {
      employeeId: personId,
      dateKey,
      side: "draft",
      day: { ...withAssignments(draftHere, [assignmentId]), restOfDayAbsenceTypeId: null },
    },
  ];
  const measurement = measureCoverageChange(input, overrides);
  if (!keeps(measurement)) return null;
  const fix = assignFix(
    personId,
    { rowKey, focusAreaId, assignmentId, dateKey },
    overrides,
    measurement,
  );
  return {
    suggestion: {
      ...fix,
      subject: { ...fix.subject, otherAssignmentIds: draftHere.assignmentIds },
    },
  };
}

/** What one person can do about one gap: fill it, why not, or null when neither is worth saying. */
type PersonOutcome =
  | { suggestion: CoverageSuggestion; ruledOut?: undefined }
  | { ruledOut: CoverageRuledOut; suggestion?: undefined }
  | null;

/** A matrix with some of its dates' cells taken from a count of just those dates. */
function withColumnsReplaced(matrix: CoverageMatrix, fresh: CoverageMatrix): CoverageMatrix {
  const columns = fresh.dateKeys.map((dateKey) => matrix.dateKeys.indexOf(dateKey));
  const freshRows = new Map(fresh.rows.map((row) => [row.rowKey, row]));
  const rows = matrix.rows.map((row) => {
    const cells = [...row.cells];
    const from = freshRows.get(row.rowKey);
    columns.forEach((column, index) => {
      cells[column] = from?.cells[index] ?? null;
    });
    return { ...row, cells };
  });
  return { ...matrix, rows, totals: summarizeCoverageMatrixRows(rows, matrix.dateKeys) };
}

/** What each planned step keeps from the schedule it started on: started cells and published dates. */
const startedParts = new WeakMap<
  CoverageMatrix,
  { started: ReadonlySet<string>; publishedDateKeys: ReadonlySet<string>; dates: Date[] }
>();

function startOf(matrix: CoverageMatrix) {
  let parts = startedParts.get(matrix);
  if (!parts) {
    const started = new Set<string>();
    const publishedDateKeys = new Set<string>();
    for (const row of matrix.rows) {
      for (const cell of row.cells) {
        if (cell?.past) started.add(`${row.rowKey}|${cell.dateKey}`);
        if (cell?.published) publishedDateKeys.add(cell.dateKey);
      }
    }
    parts = { started, publishedDateKeys, dates: matrix.dateKeys.map(parseLocalDateKey) };
    startedParts.set(matrix, parts);
  }
  return parts;
}

/**
 * What a build carries from one step to the next: coverage counts by date, and
 * what each person can do about each gap. A planned day moves only its own
 * date's counts and its own person's availability, so only those are worked
 * out again.
 */
class BuildMemory {
  private matrix: CoverageMatrix | null = null;
  private readonly staleDates = new Set<string>();
  private readonly before = new Map<string, Map<string, CoverageStatus>>();
  private readonly byDate = new Map<string, Map<string, Map<string, PersonOutcome>>>();

  forGap(dateKey: string, rowKey: string): Map<string, PersonOutcome> {
    let rows = this.byDate.get(dateKey);
    if (!rows) this.byDate.set(dateKey, (rows = new Map()));
    let people = rows.get(rowKey);
    if (!people) rows.set(rowKey, (people = new Map()));
    return people;
  }

  /** The schedule's coverage, with only the dates a planned day changed counted again. */
  coverage(dates: Date[], count: (dates: Date[]) => CoverageMatrix): CoverageMatrix {
    if (!this.matrix) {
      this.matrix = count(dates);
      this.keepCounts(this.matrix);
    } else if (this.staleDates.size > 0) {
      const fresh = count(dates.filter((date) => this.staleDates.has(formatLocalDateKey(date))));
      this.keepCounts(fresh);
      this.matrix = withColumnsReplaced(this.matrix, fresh);
    }
    this.staleDates.clear();
    return this.matrix;
  }

  // The matrix's own draft counts are what measuring a change starts from.
  private keepCounts(matrix: CoverageMatrix) {
    matrix.dateKeys.forEach((dateKey, column) => {
      const counts = new Map<string, CoverageStatus>();
      for (const row of matrix.rows) {
        const cell = row.cells[column];
        if (cell) counts.set(`${row.rowKey}|${dateKey}`, cell.draft);
      }
      this.before.set(`draft|${dateKey}`, counts);
    });
  }

  /** Hands the next step's schedule the counts of every date no planned day changed. */
  carryCounts(next: CoverageMeasureInput) {
    beforeCounts.set(next, this.before);
  }

  forget(changed: ReadonlyArray<CoverageDayOverride>) {
    for (const { dateKey } of changed) {
      this.before.delete(`draft|${dateKey}`);
      this.byDate.delete(dateKey);
      this.staleDates.add(dateKey);
    }
    for (const rows of this.byDate.values()) {
      for (const people of rows.values()) {
        for (const { employeeId } of changed) people.delete(employeeId);
      }
    }
  }
}

/** Free, qualified people and waiting pickups for each short cell, and why the rest are not. */
function staffingSuggestions(
  input: CoverageSuggestionInput,
  gaps: ShortCell[],
  undone: ReadonlySet<string>,
  memory?: BuildMemory,
): CoverageSuggestions {
  const suggestions: CoverageSuggestion[] = [];
  const ruledOut: CoverageRuledOut[] = [];

  for (const gap of gaps) {
    const { rowKey, focusAreaId, cell } = gap;
    const tryOrder = cellAssignments(cell);
    const eligible = new Set([...cell.eligibleAssignmentDefinitionIds, ...tryOrder]);
    const approvedPeople = new Set<string>();

    for (const pickup of input.pendingPickups) {
      if (pickup.dateKey !== cell.dateKey || pickup.focusAreaId !== focusAreaId) continue;
      const assignmentId = pickup.assignmentIds.find((id) => eligible.has(id));
      if (assignmentId == null) continue;
      const availability = input.availability(pickup.employeeId, cell.dateKey, assignmentId);
      if (availability.kind !== "free") {
        ruledOut.push({
          rowKey,
          dateKey: cell.dateKey,
          employeeId: pickup.employeeId,
          requestId: pickup.requestId,
          reason: availability,
        });
        continue;
      }
      // An approval publishes at once and replaces the requester's draft of that day.
      const day = withAssignments(
        input.publishedDay(pickup.employeeId, cell.dateKey),
        pickup.assignmentIds,
      );
      const overrides: CoverageDayOverride[] = (["published", "draft"] as const).map((side) => ({
        employeeId: pickup.employeeId,
        dateKey: cell.dateKey,
        side,
        day,
      }));
      const measurement = measureCoverageChange(input, overrides);
      if (!keeps(measurement)) continue;
      approvedPeople.add(pickup.employeeId);
      suggestions.push({
        id: `approvePickup:${pickup.employeeId}:${cell.dateKey}:${pickup.requestId}`,
        kind: "approvePickup",
        employeeId: pickup.employeeId,
        requestId: pickup.requestId,
        final: true,
        subject: {
          rowKey,
          focusAreaId,
          assignmentId,
          dateKey: cell.dateKey,
          otherDateKey: null,
          otherAssignmentIds: [],
        },
        targets: targetsOf(measurement),
        overrides,
        effects: measurement.effects,
        closes: measurement.closes,
        filled: measurement.filled,
        clearsOver: measurement.clearsOver,
      });
    }

    const known = memory?.forGap(cell.dateKey, rowKey);
    for (const person of input.people) {
      if (!person.active || !person.focusAreaIds.includes(focusAreaId)) continue;
      // Approving their pickup, or undoing their own draft change, already covers it.
      if (approvedPeople.has(person.id)) continue;
      if (undone.has(`${person.id}|${rowKey}|${cell.dateKey}`)) continue;
      let outcome = known?.get(person.id);
      if (outcome === undefined) {
        outcome = personOutcome(input, gap, person.id, tryOrder, eligible);
        known?.set(person.id, outcome);
      }
      if (outcome?.suggestion) suggestions.push(outcome.suggestion);
      else if (outcome) ruledOut.push(outcome.ruledOut);
    }
  }
  return { suggestions, ruledOut };
}

/** A row short on the same weekday in two or more weeks, with nothing that fixes any of them. */
function patternSuggestions(
  gaps: ShortCell[],
  suggested: ReadonlySet<string>,
): CoverageSuggestion[] {
  const groups = new Map<string, ShortCell[]>();
  for (const gap of gaps) {
    const weekday = parseLocalDateKey(gap.cell.dateKey).getDay();
    const key = `${gap.rowKey}|${weekday}`;
    groups.set(key, [...(groups.get(key) ?? []), gap]);
  }
  const found: CoverageSuggestion[] = [];
  for (const [key, members] of groups) {
    if (members.length < 2) continue;
    if (members.some((gap) => suggested.has(`${gap.rowKey}|${gap.cell.dateKey}`))) continue;
    const [first] = members;
    found.push({
      id: `pattern:${key}`,
      kind: "pattern",
      employeeId: null,
      requestId: null,
      final: false,
      subject: {
        rowKey: first.rowKey,
        focusAreaId: first.focusAreaId,
        assignmentId: first.cell.preferredOpenAssignmentDefinitionId,
        dateKey: first.cell.dateKey,
        otherDateKey: null,
        otherAssignmentIds: [],
      },
      targets: members.map((gap) => ({ rowKey: gap.rowKey, dateKey: gap.cell.dateKey })),
      overrides: [],
      effects: [],
      closes: 0,
      filled: 0,
      clearsOver: 0,
    });
  }
  return found;
}

function earliestTarget(suggestion: CoverageSuggestion): string {
  let earliest = suggestion.targets[0]?.dateKey ?? suggestion.subject.dateKey;
  for (const { dateKey } of suggestion.targets) if (dateKey < earliest) earliest = dateKey;
  return earliest;
}

/**
 * Ways to fix Coverage Check's gaps, each measured on a copy of the schedule
 * and kept only when it closes or fills a gap without opening or deepening
 * another, plus why each other qualified person was not suggested.
 */
export function suggestCoverageFixes(input: CoverageSuggestionInput): CoverageSuggestions {
  return suggestFixes(input);
}

/** Every fix found, unsorted, with what sorting them needs. */
function findFixes(input: CoverageSuggestionInput, memory?: BuildMemory) {
  const gaps = shortCells(input.matrix);
  const byId = new Map<string, CoverageSuggestion>();
  const undo = draftUndoSuggestions(input, gaps);
  const undone = new Set(
    undo.flatMap((suggestion) =>
      suggestion.targets.map(
        (target) => `${suggestion.employeeId}|${target.rowKey}|${target.dateKey}`,
      ),
    ),
  );
  const staffing = staffingSuggestions(input, gaps, undone, memory);
  for (const suggestion of undo) if (!byId.has(suggestion.id)) byId.set(suggestion.id, suggestion);
  for (const suggestion of staffing.suggestions) {
    if (!byId.has(suggestion.id)) byId.set(suggestion.id, suggestion);
  }
  return { gaps, fixes: [...byId.values()], ruledOut: staffing.ruledOut };
}

/** Each person's place by name, from 1; people with the same name share one. */
function nameOrder(input: CoverageSuggestionInput): ReadonlyMap<string, number> {
  const byName = [...input.people].sort((left, right) => left.name.localeCompare(right.name));
  const places = new Map<string, number>();
  let place = 0;
  byName.forEach((person, index) => {
    if (index === 0 || byName[index - 1].name.localeCompare(person.name) !== 0) place += 1;
    places.set(person.id, place);
  });
  return places;
}

/** Order of two YYYY-MM-DD dates. */
function compareDates(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Best fix first: what it closes, what it fills, its kind, its date, then the person's name. */
function compareFixes(places: ReadonlyMap<string, number>) {
  return (left: CoverageSuggestion, right: CoverageSuggestion) =>
    right.closes - left.closes ||
    right.filled - left.filled ||
    KIND_ORDER[left.kind] - KIND_ORDER[right.kind] ||
    compareDates(earliestTarget(left), earliestTarget(right)) ||
    (places.get(left.employeeId ?? "") ?? 0) - (places.get(right.employeeId ?? "") ?? 0) ||
    left.id.localeCompare(right.id);
}

function sortRuledOut(ruledOut: CoverageRuledOut[], places: ReadonlyMap<string, number>) {
  return ruledOut.sort(
    (left, right) =>
      compareDates(left.dateKey, right.dateKey) ||
      left.rowKey.localeCompare(right.rowKey) ||
      (places.get(left.employeeId) ?? 0) - (places.get(right.employeeId) ?? 0),
  );
}

function suggestFixes(input: CoverageSuggestionInput): CoverageSuggestions {
  const { gaps, fixes, ruledOut } = findFixes(input);
  const suggested = new Set(
    fixes.flatMap((fix) => fix.targets.map((t) => `${t.rowKey}|${t.dateKey}`)),
  );
  const places = nameOrder(input);
  fixes.sort(compareFixes(places));
  const patterns = patternSuggestions(gaps, suggested).sort((left, right) =>
    left.id.localeCompare(right.id),
  );
  return { suggestions: [...fixes, ...patterns], ruledOut: sortRuledOut(ruledOut, places) };
}

const DRAFT_KINDS: ReadonlySet<CoverageSuggestionKind> = new Set(["moveBack", "restore", "assign"]);

/** The input again with some draft days changed, coverage counted afresh. */
function withDraftOverrides(
  input: CoverageSuggestionInput,
  overrides: ReadonlyArray<CoverageDayOverride>,
  memory = new BuildMemory(),
): CoverageSuggestionInput {
  const changed = new Map(
    overrides
      .filter((override) => override.side === "draft")
      .map((override) => [`${override.employeeId}|${override.dateKey}`, override.day]),
  );
  const draftDay = (employeeId: string, dateKey: string) =>
    changed.get(`${employeeId}|${dateKey}`) ?? input.draftDay(employeeId, dateKey);
  const { started, publishedDateKeys, dates } = startOf(input.matrix);
  const snapshots = (dayOf: typeof draftDay, side: CoverageSide, dates: Date[]) =>
    computeCoverageCategorySnapshots({
      ...input.coverage,
      ...(side === "published" ? { datedNeeds: input.publishedDatedNeeds } : {}),
      dates,
      assignmentIdsForKey: (employeeId, date) =>
        dayOf(employeeId, formatLocalDateKey(date)).assignmentIds,
      coverageCreditForKey: (employeeId, date, assignmentId) =>
        dayOf(employeeId, formatLocalDateKey(date)).mentoredAssignmentIds.includes(assignmentId)
          ? input.mentoredCredit
          : 1,
      includeContributors: true,
    });
  const matrix = memory.coverage(dates, (counted) =>
    buildCoverageMatrix({
      draft: snapshots(draftDay, "draft", counted),
      published: snapshots(input.publishedDay, "published", counted),
      dates: counted,
      publishedDateKeys,
      isStarted: (snapshot) =>
        started.has(`${snapshot.rowKey}|${formatLocalDateKey(snapshot.date)}`),
    }),
  );
  return { ...input, matrix, draftDay };
}

const dayNumbers = new Map<string, number>();

function dayNumber(dateKey: string): number {
  let day = dayNumbers.get(dateKey);
  if (day === undefined) {
    if (dayNumbers.size >= 5000) dayNumbers.clear();
    day = Math.round(parseLocalDateKey(dateKey).getTime() / 86_400_000);
    dayNumbers.set(dateKey, day);
  }
  return day;
}

/** The organization's weekly overtime threshold, with the caller's own hour counting. */
export interface CoverageOvertimeRule {
  thresholdHours: number;
  /** The person's draft hours in the week holding the date, with the planned days written. */
  weekHours: (
    employeeId: string,
    dateKey: string,
    planned: ReadonlyArray<CoverageDayOverride>,
  ) => number;
}

/** A fix the plan took although it puts the person over the threshold. */
export interface CoverageOverThreshold {
  employeeId: string;
  dateKey: string;
  suggestionId: string;
  /** Their hours that week once the whole plan is written. */
  hours: number;
}

/** A person's standing for one shift; lower is fairer to give them. */
export interface CoverageFairnessStanding {
  /** Whether this shift would leave the person a single day off between work days. */
  splitsDaysOff?: boolean;
  /**
   * Their preference against this shift: one they prefer, no preference, only
   * its shift or its job when they set both, or neither.
   */
  preference?: "match" | "none" | "part" | "other";
  /** Weekend shifts recently and this period, or null when the shift is not on a weekend. */
  weekends: number | null;
  /** Night shifts recently and this period, or null when the shift is not a night. */
  nights: number | null;
  /** Hours this period. */
  hours: number;
}

export interface CoverageFairnessRule {
  standing: (
    employeeId: string,
    dateKey: string,
    assignmentId: number,
    planned: ReadonlyArray<CoverageDayOverride>,
  ) => CoverageFairnessStanding;
}

/** Why the plan gave a shift to this person rather than another who could fill it. */
export interface CoverageFairChoice {
  suggestionId: string;
  employeeId: string;
  dateKey: string;
  /**
   * `passedOver`: others could have filled it, but only past the weekly
   * threshold or in another way, such as with another job.
   * `weekDays`: given to bring the person up to their usual days that week.
   * `moved`: given a shift nobody free could fill, their earlier shift going to someone else.
   */
  reason:
    | "only"
    | "passedOver"
    | "daysOff"
    | "preference"
    | "weekends"
    | "nights"
    | "hours"
    | "tie"
    | "weekDays"
    | "moved";
  /** The chosen person's count for that reason (hours for a tie). */
  count: number;
  /** How many others could have filled it the same way. */
  others: number;
}

export interface PlanCoverageFixesOptions {
  /** Only fixes for this date. */
  dateKey?: string;
  /** Only fixes for these requirement rows, such as one focus area's. */
  rowKeys?: ReadonlySet<string>;
  /**
   * Draft days fixed before any fix is planned, such as recurring schedule
   * fills: counted as written, seen by availability, and never written twice.
   */
  baseOverrides?: ReadonlyArray<CoverageDayOverride>;
  /**
   * Availability once the planned days are written, from the caller's own
   * shift times. Without it, a person a fix changed is not used again on that
   * day or the days either side, since overnight work could overlap.
   */
  availabilityWith?: (
    planned: ReadonlyArray<CoverageDayOverride>,
  ) => CoverageSuggestionInput["availability"];
  /**
   * Prefer fixes that keep everyone at or under the threshold; take one that
   * goes over only when no other fix is left.
   */
  overtime?: CoverageOvertimeRule;
  /**
   * Between people who would fill the same shift the same way, give it to
   * the one with the fewest weekends, nights or hours, and say why.
   */
  fairness?: CoverageFairnessRule;
  /** People the scheduler excluded from this build: given no fixes and no top-up. */
  excludedEmployeeIds?: ReadonlySet<string>;
  /** Recurring fills the caller left out, such as a sixth day in a row; reported with the preview. */
  skippedRecurring?: ReadonlyArray<CoverageSkippedRecurring>;
  /**
   * Once no gap is left to fill, give people working fewer than their usual
   * days a week more shifts, each in the least-staffed shift they can take
   * that day, even when it is already staffed.
   */
  topUp?: CoverageTopUpRule;
}

/** Who works fewer days a week than usual, and by how many. */
export interface CoverageTopUpRule {
  /** The people to top up; only those who work a day in the period are. */
  employeeIds: ReadonlyArray<string>;
  /** Days they usually work in a week. */
  target: (employeeId: string) => number;
  /** Days they work in the Sunday-to-Saturday week holding the date, with the planned days written. */
  weekDays: (
    employeeId: string,
    dateKey: string,
    planned: ReadonlyArray<CoverageDayOverride>,
  ) => number;
}

/** A recurring schedule fill a build left out, and why. */
export interface CoverageSkippedRecurring {
  employeeId: string;
  dateKey: string;
  /** Days it would have made, in a row or in its week; 0 for the other reasons. */
  days: number;
  /**
   * The limit it would have broken (days in a row when omitted), its shift had
   * begun, or it overlaps a shift the day before or after.
   */
  limit?: "row" | "week" | "started" | "overlap";
}

const FAIRNESS_REASONS = ["daysOff", "preference", "weekends", "nights", "hours"] as const;

const PREFERENCE_RANK = { match: 0, none: 1, part: 2, other: 3 } as const;

// Days off stay in pairs first: a split is taken only when everyone else splits too.
function standingKey(standing: CoverageFairnessStanding): number[] {
  return [
    standing.splitsDaysOff ? 1 : 0,
    PREFERENCE_RANK[standing.preference ?? "none"],
    standing.weekends ?? 0,
    standing.nights ?? 0,
    standing.hours,
  ];
}

/** Same shift, same cell, same effect: only who fills it differs. */
function samePeer(left: CoverageSuggestion, right: CoverageSuggestion): boolean {
  return (
    left.kind === "assign" &&
    right.kind === "assign" &&
    left.subject.rowKey === right.subject.rowKey &&
    left.subject.dateKey === right.subject.dateKey &&
    left.subject.assignmentId === right.subject.assignmentId &&
    left.closes === right.closes &&
    Math.abs(left.filled - right.filled) < EPSILON
  );
}

/**
 * Every draft fix to apply together, chosen one at a time: after each, the
 * schedule is counted again and suggestions are made afresh, so two fixes
 * never fill the same spot and none undoes another. Approvals publish, so
 * they are left out, and no two fixes write the same person's same day.
 */
export function planCoverageFixes(
  input: CoverageSuggestionInput,
  options: PlanCoverageFixesOptions = {},
): CoverageSuggestion[] {
  return planWithLeftovers(input, options).fixes;
}

interface PlanWithLeftovers {
  fixes: CoverageSuggestion[];
  ruledOut: CoverageRuledOut[];
  final: CoverageSuggestionInput;
  overThreshold: CoverageOverThreshold[];
  choices: CoverageFairChoice[];
}

/** Runs the planner's steps to the end at once. */
function planWithLeftovers(
  input: CoverageSuggestionInput,
  options: PlanCoverageFixesOptions,
): PlanWithLeftovers {
  const steps = planSteps(input, options);
  for (let step = steps.next(); ; step = steps.next()) {
    if (step.done) return step.value;
  }
}

/** How far a build has got: fixes placed, and staff filled out of those needed at the start. */
export interface CoverageBuildProgress {
  placed: number;
  filled: number;
  needed: number;
  /** Filling short shifts, then topping up weeks; absent from a plan without a top-up. */
  phase?: "fill" | "topUp";
  /** Whether weeks are topped up once the short shifts are filled. */
  topsUp?: boolean;
  /** While topping up: days given so far, and those given plus those still to try. */
  topUp?: { given: number; total: number };
  /** Coverage as the plan so far leaves it. */
  matrix?: CoverageMatrix;
}

/**
 * The plan one fix at a time, yielding its progress after each, then the
 * plan, who the last pass ruled out and the schedule it ended on.
 */
function* planSteps(
  input: CoverageSuggestionInput,
  options: PlanCoverageFixesOptions,
): Generator<CoverageBuildProgress, PlanWithLeftovers> {
  const plan: CoverageSuggestion[] = [];
  const overtime = options.overtime;
  const taken: Omit<CoverageOverThreshold, "hours">[] = [];
  const choices: CoverageFairChoice[] = [];
  // The fairest of the equal candidates for the first one's shift, and why.
  // `everyone` adds those passed over for going past the overtime threshold.
  const fairest = (
    candidates: CoverageSuggestion[],
    everyone: CoverageSuggestion[] = candidates,
  ): CoverageSuggestion | undefined => {
    const first = candidates[0];
    const fairness = options.fairness;
    if (!first || !fairness || first.kind !== "assign" || !first.employeeId) return first;
    const ranked = candidates
      .filter((candidate) => candidate.employeeId && samePeer(first, candidate))
      .map((candidate, order) => ({
        candidate,
        order,
        key: standingKey(
          fairness.standing(
            candidate.employeeId!,
            candidate.subject.dateKey,
            candidate.subject.assignmentId,
            plannedFor(candidate.employeeId!),
          ),
        ),
      }))
      .sort((left, right) => {
        const index = left.key.findIndex((value, position) => value !== right.key[position]);
        return index >= 0 ? left.key[index] - right.key[index] : left.order - right.order;
      });
    const [best, runnerUp] = ranked;
    const decided = runnerUp
      ? best.key.findIndex((value, position) => value < runnerUp.key[position])
      : -1;
    const { rowKey, dateKey } = best.candidate.subject;
    const passedOver = new Set(
      everyone.flatMap((other) =>
        other.employeeId &&
        other.employeeId !== best.candidate.employeeId &&
        other.targets.some((target) => target.rowKey === rowKey && target.dateKey === dateKey)
          ? [other.employeeId]
          : [],
      ),
    );
    choices.push({
      suggestionId: best.candidate.id,
      employeeId: best.candidate.employeeId!,
      dateKey,
      reason: runnerUp
        ? decided >= 0
          ? FAIRNESS_REASONS[decided]
          : "tie"
        : passedOver.size > 0
          ? "passedOver"
          : "only",
      count: best.key[decided >= 0 ? decided : FAIRNESS_REASONS.indexOf("hours")],
      others: runnerUp ? ranked.length - 1 : passedOver.size,
    });
    return best.candidate;
  };
  const overrides: CoverageDayOverride[] = [...(options.baseOverrides ?? [])];
  // Hours, days worked and standing read only one person's planned days.
  let plannedByPerson: Map<string, CoverageDayOverride[]> | null = null;
  const plannedFor = (employeeId: string): ReadonlyArray<CoverageDayOverride> => {
    if (!plannedByPerson) {
      plannedByPerson = new Map();
      for (const day of overrides) {
        const days = plannedByPerson.get(day.employeeId);
        if (days) days.push(day);
        else plannedByPerson.set(day.employeeId, [day]);
      }
    }
    return plannedByPerson.get(employeeId) ?? [];
  };
  const reach = options.availabilityWith ? 0 : 1;
  /** Whether a day is one a fix already changed, or too near one. */
  const clashesNow = () => {
    const plannedDays = new Map<string, number[]>();
    for (const { employeeId, dateKey } of overrides) {
      plannedDays.set(employeeId, [...(plannedDays.get(employeeId) ?? []), dayNumber(dateKey)]);
    }
    return ({ employeeId, dateKey }: CoverageDayOverride) => {
      const days = plannedDays.get(employeeId);
      if (!days) return false;
      const day = dayNumber(dateKey);
      return days.some((planned) => Math.abs(planned - day) <= reach);
    };
  };
  const leftOut = options.excludedEmployeeIds ?? new Set<string>();
  const withLeftOut = (next: CoverageSuggestionInput): CoverageSuggestionInput =>
    leftOut.size === 0
      ? next
      : {
          ...next,
          availability: (employeeId, dateKey, assignmentId) =>
            leftOut.has(employeeId)
              ? { kind: "excluded" }
              : next.availability(employeeId, dateKey, assignmentId),
        };
  const memory = new BuildMemory();
  const withPlanned = (): CoverageSuggestionInput => {
    const next = withDraftOverrides(input, overrides, memory);
    const planned = withLeftOut(
      options.availabilityWith
        ? {
            ...next,
            availability: options.availabilityWith(overrides),
            availabilityAfter: input.availabilityAfter
              ? (changed) => {
                  const again = new Set(changed.map((day) => `${day.employeeId}|${day.dateKey}`));
                  return input.availabilityAfter!([
                    ...overrides.filter((day) => !again.has(`${day.employeeId}|${day.dateKey}`)),
                    ...changed,
                  ]);
                }
              : undefined,
          }
        : next,
    );
    memory.carryCounts(planned);
    return planned;
  };
  let ruledOut: CoverageRuledOut[] = [];
  // A fix goes over when it adds hours to a week that ends up past the threshold.
  const goesOver = (suggestion: CoverageSuggestion) => {
    if (!overtime) return [];
    return suggestion.overrides.filter((override) => {
      if (override.side !== "draft" || override.day.assignmentIds.length === 0) return false;
      const before = plannedFor(override.employeeId);
      const planned = [...before, ...suggestion.overrides];
      const after = overtime.weekHours(override.employeeId, override.dateKey, planned);
      return (
        after > overtime.thresholdHours + EPSILON &&
        after > overtime.weekHours(override.employeeId, override.dateKey, before) + EPSILON
      );
    });
  };
  const places = nameOrder(input);
  const byRank = compareFixes(places);
  // The best fix and those it is weighed against, in order; the rest never need sorting.
  const bestGroup = (candidates: CoverageSuggestion[]): CoverageSuggestion[] => {
    if (candidates.length === 0) return candidates;
    const first = candidates.reduce((best, next) => (byRank(next, best) < 0 ? next : best));
    return candidates.filter((next) => next === first || samePeer(first, next)).sort(byRank);
  };
  const finish = (final: CoverageSuggestionInput): PlanWithLeftovers => ({
    fixes: plan,
    ruledOut: sortRuledOut(ruledOut, places),
    final,
    overThreshold: overtime
      ? taken.map((entry) => ({
          ...entry,
          hours: overtime.weekHours(entry.employeeId, entry.dateKey, plannedFor(entry.employeeId)),
        }))
      : [],
    choices,
  });
  let current = overrides.length > 0 ? withPlanned() : withLeftOut(input);
  const take = (next: CoverageSuggestion) => {
    for (const override of goesOver(next)) {
      taken.push({
        employeeId: override.employeeId,
        dateKey: override.dateKey,
        suggestionId: next.id,
      });
    }
    plan.push(next);
    overrides.push(...next.overrides);
    plannedByPerson = null;
    memory.forget(next.overrides);
    current = withPlanned();
  };
  // One shift at a time to whoever is furthest below their usual days in a
  // week, in the least-staffed shift they can take, even one already staffed.
  const topUpSteps = (rule: CoverageTopUpRule) => {
    // The period's dates: the input loads more around it, for moves into the next week.
    const dateKeys = current.matrix.dateKeys.filter(
      (dateKey) => options.dateKey == null || dateKey === options.dateKey,
    );
    const weeks = [...new Set(dateKeys.map(getScheduleWeekStartDate))];
    // Only people who work in the period: someone with no shifts is left alone, as with days off.
    const people = input.people.filter(
      (person) =>
        person.active &&
        rule.employeeIds.includes(person.id) &&
        !leftOut.has(person.id) &&
        dateKeys.some((dateKey) => current.draftDay(person.id, dateKey).assignmentIds.length > 0),
    );
    const exhausted = new Set<string>();
    // Days a week, worked out again only for the person last given a shift.
    const weekDays = new Map<string, Map<string, number>>();
    const daysIn = (personId: string, week: string) => {
      let known = weekDays.get(personId);
      if (!known) weekDays.set(personId, (known = new Map()));
      let days = known.get(week);
      if (days === undefined) {
        days = rule.weekDays(personId, week, plannedFor(personId));
        known.set(week, days);
      }
      return days;
    };
    const candidatesFor = (personId: string, focusAreaIds: number[], week: string) => {
      const found: {
        dateKey: string;
        rowKey: string;
        focusAreaId: number;
        cell: CoverageMatrixCell;
        assignmentId: number;
      }[] = [];
      for (const dateKey of dateKeys) {
        if (getScheduleWeekStartDate(dateKey) !== week) continue;
        const day = current.draftDay(personId, dateKey);
        if (
          day.assignmentIds.length > 0 ||
          day.absenceTypeId != null ||
          day.restOfDayAbsenceTypeId != null ||
          current.hasRequest(personId, dateKey)
        ) {
          continue;
        }
        const index = current.matrix.dateKeys.indexOf(dateKey);
        for (const row of current.matrix.rows) {
          if (options.rowKeys && !options.rowKeys.has(row.rowKey)) continue;
          if (!focusAreaIds.includes(row.focusAreaId)) continue;
          const cell = row.cells[index];
          if (!cell || cell.past) continue;
          if (cell.draft.maximum != null && cell.draft.actual + 1 > cell.draft.maximum + EPSILON) {
            continue;
          }
          const assignmentId = [
            cell.preferredOpenAssignmentDefinitionId,
            ...cell.eligibleAssignmentDefinitionIds,
          ].find(
            (id) =>
              current.qualifiedFor(personId, id) &&
              current.availability(personId, dateKey, id).kind === "free",
          );
          if (assignmentId == null) continue;
          found.push({
            dateKey,
            rowKey: row.rowKey,
            focusAreaId: row.focusAreaId,
            cell,
            assignmentId,
          });
        }
      }
      return found;
    };
    const suggestionFor = (
      personId: string,
      candidate: ReturnType<typeof candidatesFor>[number],
    ): CoverageSuggestion | null => {
      const overridesHere: CoverageDayOverride[] = [
        {
          employeeId: personId,
          dateKey: candidate.dateKey,
          side: "draft",
          day: {
            ...withAssignments(current.draftDay(personId, candidate.dateKey), [
              candidate.assignmentId,
            ]),
            restOfDayAbsenceTypeId: null,
          },
        },
      ];
      const measurement = measureCoverageChange(current, overridesHere);
      if (
        measurement.opens > 0 ||
        measurement.worsened > 0 ||
        measurement.effects.some((effect) => effect.past || pastMaximum(effect)) ||
        !measurement.effects.some((effect) => effect.rowKey === candidate.rowKey)
      ) {
        return null;
      }
      return assignFix(personId, candidate, overridesHere, measurement);
    };
    let given = 0;
    let remaining = 0;
    const next = (): CoverageSuggestion | null => {
      for (;;) {
        let neediest: {
          person: CoverageSuggestionPerson;
          week: string;
          days: number;
          short: number;
        } | null = null;
        remaining = 0;
        for (const week of weeks) {
          for (const person of people) {
            if (exhausted.has(`${person.id}|${week}`)) continue;
            const days = daysIn(person.id, week);
            const short = rule.target(person.id) - days;
            if (short > 0) remaining += short;
            if (short > 0 && (!neediest || short > neediest.short)) {
              neediest = { person, week, days, short };
            }
          }
        }
        if (!neediest) return null;
        const { person, week, days } = neediest;
        const ranked = candidatesFor(person.id, person.focusAreaIds, week)
          .map((candidate) => {
            const standing = options.fairness?.standing(
              person.id,
              candidate.dateKey,
              candidate.assignmentId,
              plannedFor(person.id),
            );
            const { actual, required } = candidate.cell.draft;
            return {
              candidate,
              // Short shifts first, then the one this person adds least to in
              // proportion, so a one-person shift is the last to get a second.
              key: [
                standing?.splitsDaysOff ? 1 : 0,
                PREFERENCE_RANK[standing?.preference ?? "none"],
                Math.min(0, actual - required),
                (actual + 1) / Math.max(required, EPSILON),
                actual,
                dayNumber(candidate.dateKey),
              ],
            };
          })
          .sort((left, right) => {
            const index = left.key.findIndex((value, position) => value !== right.key[position]);
            return index >= 0 ? left.key[index] - right.key[index] : 0;
          });
        // Past 40 hours only when every shift they could take goes over.
        let chosen: CoverageSuggestion | null = null;
        let over: CoverageSuggestion | null = null;
        for (const { candidate } of ranked) {
          const suggestion = suggestionFor(person.id, candidate);
          if (!suggestion) continue;
          if (goesOver(suggestion).length === 0) {
            chosen = suggestion;
            break;
          }
          over ??= suggestion;
        }
        chosen ??= over;
        if (!chosen) {
          exhausted.add(`${person.id}|${week}`);
          continue;
        }
        choices.push({
          suggestionId: chosen.id,
          employeeId: person.id,
          dateKey: chosen.subject.dateKey,
          reason: "weekDays",
          count: days,
          others: 0,
        });
        weekDays.delete(person.id);
        given += 1;
        remaining -= 1;
        return chosen;
      }
    };
    // Days given against those given plus those still worth trying: a week
    // nobody can fill leaves the count, so the share only ever rises.
    const progress = () => ({ given, total: given + Math.max(0, remaining) });
    return { next, progress };
  };
  const peopleById = new Map(input.people.map((person) => [person.id, person]));
  const dayIn = (
    planned: ReadonlyArray<CoverageDayOverride>,
    employeeId: string,
    dateKey: string,
  ) =>
    planned.findLast(
      (override) =>
        override.side === "draft" &&
        override.employeeId === employeeId &&
        override.dateKey === dateKey,
    )?.day ?? input.draftDay(employeeId, dateKey);
  const isFree = (
    planned: ReadonlyArray<CoverageDayOverride>,
    employeeId: string,
    dateKey: string,
    assignmentId: number,
  ) => {
    if (leftOut.has(employeeId) || current.hasRequest(employeeId, dateKey)) return false;
    if (!options.availabilityWith) {
      const near = planned.some(
        (day) =>
          day.employeeId === employeeId &&
          Math.abs(dayNumber(day.dateKey) - dayNumber(dateKey)) <= 1,
      );
      return !near && input.availability(employeeId, dateKey, assignmentId).kind === "free";
    }
    return options.availabilityWith(planned)(employeeId, dateKey, assignmentId).kind === "free";
  };
  const withShift = (
    planned: ReadonlyArray<CoverageDayOverride>,
    employeeId: string,
    dateKey: string,
    assignmentId: number,
  ): CoverageDayOverride => ({
    employeeId,
    dateKey,
    side: "draft",
    day: {
      ...withAssignments(dayIn(planned, employeeId, dateKey), [assignmentId]),
      restOfDayAbsenceTypeId: null,
    },
  });
  // A gap nobody free can fill may still close by moving someone this build
  // gave a shift within a week of it: they take the gap, and someone free
  // takes the shift they leave unless it stays staffed without them. The
  // draft, recurring fills, restores and moves back stay where they are.
  const overThresholdWith = (
    planned: ReadonlyArray<CoverageDayOverride>,
    employeeId: string,
    dateKey: string,
  ) =>
    overtime != null &&
    overtime.weekHours(employeeId, dateKey, planned) > overtime.thresholdHours + EPSILON;
  // A move that keeps the person within the threshold is looked for first.
  const rebalanceStep = (allowOver: boolean): boolean => {
    for (const gap of shortCells(current.matrix)) {
      if (options.dateKey != null && gap.cell.dateKey !== options.dateKey) continue;
      if (options.rowKeys && !options.rowKeys.has(gap.rowKey)) continue;
      const to = gap.cell.dateKey;
      const tryOrder = cellAssignments(gap.cell);
      for (const placed of plan) {
        const personId = placed.employeeId;
        if (placed.kind !== "assign" || !personId) continue;
        const from = placed.subject.dateKey;
        if (Math.abs(dayNumber(from) - dayNumber(to)) >= 7) continue;
        if (!peopleById.get(personId)?.focusAreaIds.includes(gap.focusAreaId)) continue;
        // Their own planned days without this shift; nobody else's change.
        const rest = plannedFor(personId).filter((day) => !placed.overrides.includes(day));
        if (from !== to && rest.some((day) => day.dateKey === to)) {
          continue;
        }
        const assignmentId = tryOrder.find(
          (id) => current.qualifiedFor(personId, id) && isFree(rest, personId, to, id),
        );
        if (assignmentId == null) continue;
        const moved = withShift(rest, personId, to, assignmentId);
        if (!allowOver && overThresholdWith([...rest, moved], personId, to)) continue;
        const back: CoverageDayOverride[] =
          from === to
            ? []
            : [
                {
                  employeeId: personId,
                  dateKey: from,
                  side: "draft",
                  day: dayIn(rest, personId, from),
                },
              ];
        const target = { ...gap, assignmentId, dateKey: to };
        const alone = measureCoverageChange(current, [...back, moved]);
        if (keeps(alone)) {
          replace(placed, [assignFix(personId, target, [moved], alone)]);
          return true;
        }
        const left = { ...placed.subject };
        const backfills: CoverageSuggestion[] = [];
        const leftCell = cellLookup(current.matrix).get(`${left.rowKey}|${from}`);
        const leftOrder = [left.assignmentId, ...(leftCell?.eligibleAssignmentDefinitionIds ?? [])];
        for (const other of input.people) {
          if (other.id === personId || !other.active) continue;
          if (!other.focusAreaIds.includes(left.focusAreaId)) continue;
          const otherId = other.id;
          const theirs = plannedFor(otherId);
          if (dayIn(theirs, otherId, from).assignmentIds.some((id) => leftOrder.includes(id))) {
            continue;
          }
          const fillId = leftOrder.find(
            (id) => current.qualifiedFor(otherId, id) && isFree(theirs, otherId, from, id),
          );
          if (fillId == null) continue;
          const fill = withShift(theirs, otherId, from, fillId);
          const measurement = measureCoverageChange(current, [...back, moved, fill]);
          if (keeps(measurement)) {
            backfills.push(
              assignFix(otherId, { ...left, assignmentId: fillId }, [fill], measurement),
            );
          }
        }
        const within = backfills.filter(
          (fix) =>
            !overThresholdWith(
              [...plannedFor(fix.employeeId!), ...fix.overrides],
              fix.employeeId!,
              from,
            ),
        );
        const candidates = within.length > 0 || !allowOver ? within : backfills;
        const backfill = fairest(candidates, backfills);
        if (!backfill) continue;
        replace(placed, [assignFix(personId, target, [moved], alone), backfill]);
        return true;
      }
    }
    return false;
  };
  /**
   * Gives someone the short shift they prefer in place of the one planned that
   * day, when no more staff end up missing for it. False when nobody can swap.
   */
  const preferStep = (): boolean => {
    const { fairness } = options;
    if (!fairness) return false;
    const gaps = shortCells(current.matrix).filter(
      (gap) =>
        (options.dateKey == null || gap.cell.dateKey === options.dateKey) &&
        (options.rowKeys == null || options.rowKeys.has(gap.rowKey)),
    );
    for (const placed of plan) {
      const personId = placed.employeeId;
      if (placed.kind !== "assign" || !personId) continue;
      const { dateKey } = placed.subject;
      const rest = plannedFor(personId).filter((day) => !placed.overrides.includes(day));
      const rank = (assignmentId: number) =>
        PREFERENCE_RANK[
          fairness.standing(personId, dateKey, assignmentId, rest).preference ?? "none"
        ];
      const now = rank(placed.subject.assignmentId);
      if (now === PREFERENCE_RANK.match) continue;
      const better = gaps
        .filter(
          (gap) =>
            gap.cell.dateKey === dateKey &&
            peopleById.get(personId)?.focusAreaIds.includes(gap.focusAreaId),
        )
        .flatMap((gap) =>
          cellAssignments(gap.cell).map((assignmentId) => ({
            gap,
            assignmentId,
            rank: rank(assignmentId),
          })),
        )
        .filter((option) => option.rank < now)
        .sort((left, right) => left.rank - right.rank);
      for (const { gap, assignmentId } of better) {
        if (!current.qualifiedFor(personId, assignmentId)) continue;
        if (!isFree(rest, personId, dateKey, assignmentId)) continue;
        const moved = withShift(rest, personId, dateKey, assignmentId);
        if (
          overThresholdWith([...rest, moved], personId, dateKey) &&
          !overThresholdWith(plannedFor(personId), personId, dateKey)
        ) {
          continue;
        }
        const change = measureCoverageChange(current, [moved]);
        const missing = change.effects.reduce(
          (sum, effect) => sum + shortageOf(effect.draftAfter) - shortageOf(effect.draftBefore),
          0,
        );
        if (
          missing > EPSILON ||
          change.opens > change.closes ||
          change.effects.some((effect) => effect.past || pastMaximum(effect))
        ) {
          continue;
        }
        const target = { rowKey: gap.rowKey, focusAreaId: gap.focusAreaId, assignmentId, dateKey };
        replace(placed, [assignFix(personId, target, [moved], change)], "preference");
        return true;
      }
    }
    return false;
  };
  // Swaps a planned shift for the fixes that take its place, with their reasons.
  const replace = (
    placed: CoverageSuggestion,
    next: CoverageSuggestion[],
    reason: CoverageFairChoice["reason"] = "moved",
  ) => {
    plan.splice(plan.indexOf(placed), 1);
    for (const override of placed.overrides) overrides.splice(overrides.indexOf(override), 1);
    plannedByPerson = null;
    memory.forget(placed.overrides);
    for (let index = taken.length - 1; index >= 0; index -= 1) {
      if (taken[index].suggestionId === placed.id) taken.splice(index, 1);
    }
    for (let index = choices.length - 1; index >= 0; index -= 1) {
      if (choices[index].suggestionId === placed.id) choices.splice(index, 1);
    }
    const [moved] = next;
    choices.push({
      suggestionId: moved.id,
      employeeId: moved.employeeId!,
      dateKey: moved.subject.dateKey,
      reason,
      count: 0,
      others: 0,
    });
    for (const fix of next) take(fix);
  };
  const fillProgress = (): CoverageBuildProgress => ({
    placed: plan.length,
    filled: Math.min(filled, needed),
    needed,
    phase: "fill",
    topsUp: options.topUp != null,
    matrix: current.matrix,
  });
  const rebalance = function* (): Generator<CoverageBuildProgress> {
    for (let step = 0; step < 200 && (rebalanceStep(false) || rebalanceStep(true)); step += 1) {
      filled = Math.max(filled, needed - countOpen(current.matrix, options.rowKeys).staffShort);
      yield fillProgress();
    }
  };
  const needed = countOpen(current.matrix, options.rowKeys).staffShort;
  let filled = 0;
  // A suggestion carried over is for someone whose planned days didn't change.
  const pastThreshold = new WeakMap<CoverageSuggestion, boolean>();
  const usable = (suggestions: CoverageSuggestion[]) => {
    const clashes = clashesNow();
    return suggestions.filter(
      (suggestion) =>
        DRAFT_KINDS.has(suggestion.kind) &&
        suggestion.targets.some(
          (target) =>
            (options.dateKey == null || target.dateKey === options.dateKey) &&
            (options.rowKeys == null || options.rowKeys.has(target.rowKey)),
        ) &&
        !suggestion.overrides.some(clashes) &&
        // A restore or move back changes the person too.
        !(suggestion.employeeId && leftOut.has(suggestion.employeeId)),
    );
  };
  // No two fixes change the same person's day, so a build never needs more than this.
  const mostFixes = input.people.length * input.matrix.dateKeys.length;
  const fill = function* (): Generator<CoverageBuildProgress> {
    for (let step = 0; step < mostFixes; step += 1) {
      const eligible = usable(findFixes(current, memory).fixes);
      const within = eligible.filter((suggestion) => {
        let over = pastThreshold.get(suggestion);
        if (over === undefined) {
          over = goesOver(suggestion).length > 0;
          pastThreshold.set(suggestion, over);
        }
        return !over;
      });
      const next = fairest(bestGroup(within.length > 0 ? within : eligible), eligible);
      if (!next) break;
      take(next);
      filled += next.filled;
      yield fillProgress();
    }
  };
  // A move can free someone for another gap, so fill again after any.
  for (let round = 0; round < 20; round += 1) {
    yield* fill();
    const before = plan.length;
    const open = countOpen(current.matrix, options.rowKeys).staffShort;
    yield* rebalance();
    if (
      plan.length === before &&
      countOpen(current.matrix, options.rowKeys).staffShort >= open - EPSILON
    ) {
      // Nothing more can be staffed: only now does what people prefer move a shift.
      let swapped = 0;
      while (swapped < mostFixes && preferStep()) {
        swapped += 1;
        yield fillProgress();
      }
      if (swapped === 0) break;
    }
  }
  if (options.topUp) {
    const steps = topUpSteps(options.topUp);
    for (let next = steps.next(); next; next = steps.next()) {
      take(next);
      yield {
        placed: plan.length,
        filled: Math.min(filled, needed),
        needed,
        phase: "topUp",
        topsUp: true,
        topUp: steps.progress(),
        matrix: current.matrix,
      };
    }
  }
  // Moves and the top-up change who is free, so the reasons come from the end.
  ruledOut = findFixes(current, memory).ruledOut;
  return finish(current);
}

/** What a build would do to the draft, counted exactly before anything changes. */
export interface CoverageBuildPreview {
  /** In the order they will be applied, after the base days. */
  fixes: CoverageSuggestion[];
  /** The base days (recurring schedule fills) that are shifts and absences. */
  recurring: { shifts: number; absences: number };
  counts: { assign: number; restore: number; moveBack: number };
  /** Distinct people the build changes. */
  people: number;
  /** Short and over cells that have not started, before and after. */
  shortBefore: number;
  shortAfter: number;
  overBefore: number;
  overAfter: number;
  /** People still needed across those cells, before and after (mentored credit counts). */
  staffShortBefore: number;
  staffShortAfter: number;
  /** Why each qualified person was not scheduled into a shift the build leaves short. */
  skipped: CoverageRuledOut[];
  /** Fixes taken over the overtime threshold because no other fix was left. */
  overThreshold: CoverageOverThreshold[];
  /** Why each shift went to its person, when fairness chose between people. */
  choices: CoverageFairChoice[];
  /** Recurring schedule fills per person, in the order first filled. */
  recurringPeople: { employeeId: string; shifts: number; absences: number }[];
  /** Shifts still short after the build that have not started, by date then row. */
  shortCells: { rowKey: string; dateKey: string; staffShort: number }[];
  /** Recurring fills left out, and why. */
  recurringSkipped: CoverageSkippedRecurring[];
  /** Empty days the build marks with the day off absence; added by the caller. */
  daysOff: { employeeId: string; dateKey: string }[];
  /** Empty days left blank, one for each day a week someone is short of their usual days; added by the caller. */
  blankDays: { employeeId: string; dateKey: string }[];
  /** Everyone the build's own days leave past a work limit; added by the caller. */
  workLimits: WorkLimitPerson[];
  /** People the scheduler left out of the build. */
  excluded: string[];
  /** Coverage as the build leaves the draft. */
  matrix?: CoverageMatrix;
}

/** Short and over cells that have not started, within the given rows. */
function countOpen(matrix: CoverageMatrix, rowKeys?: ReadonlySet<string>) {
  let short = 0;
  let over = 0;
  let staffShort = 0;
  for (const row of matrix.rows) {
    if (rowKeys && !rowKeys.has(row.rowKey)) continue;
    for (const cell of row.cells) {
      if (!cell || cell.past) continue;
      if (cell.kind === "short") {
        short += 1;
        staffShort += shortageOf(cell.draft);
      }
      if (cell.kind === "over") over += 1;
    }
  }
  return { short, over, staffShort: Math.round(staffShort * 1e6) / 1e6 };
}

/** Plans a build with {@link planCoverageFixes} and counts its result. */
export function previewCoverageBuild(
  input: CoverageSuggestionInput,
  options: PlanCoverageFixesOptions = {},
): CoverageBuildPreview {
  return summarizeBuild(input, options, planWithLeftovers(input, options));
}

export interface CoverageBuildPacing {
  /** Awaited after each fix is placed, so the caller can let the page draw. */
  pause: () => Promise<void>;
  onProgress?: (progress: CoverageBuildProgress) => void;
}

/** {@link previewCoverageBuild}, handing control back between fixes. */
export async function previewCoverageBuildAsync(
  input: CoverageSuggestionInput,
  options: PlanCoverageFixesOptions,
  pacing: CoverageBuildPacing,
): Promise<CoverageBuildPreview> {
  const steps = planSteps(input, options);
  for (let step = steps.next(); ; step = steps.next()) {
    if (step.done) return summarizeBuild(input, options, step.value);
    pacing.onProgress?.(step.value);
    await pacing.pause();
  }
}

function summarizeBuild(
  input: CoverageSuggestionInput,
  options: PlanCoverageFixesOptions,
  { fixes, ruledOut, final, overThreshold, choices }: PlanWithLeftovers,
): CoverageBuildPreview {
  const base = options.baseOverrides ?? [];
  const after = withDraftOverrides(input, [...base, ...fixes.flatMap((fix) => fix.overrides)]);
  const stillShort = new Set<string>();
  const shortCells: CoverageBuildPreview["shortCells"] = [];
  for (const row of final.matrix.rows) {
    if (options.rowKeys && !options.rowKeys.has(row.rowKey)) continue;
    for (const cell of row.cells) {
      if (!cell || cell.past || cell.kind !== "short") continue;
      if (options.dateKey != null && cell.dateKey !== options.dateKey) continue;
      stillShort.add(`${row.rowKey}|${cell.dateKey}`);
      shortCells.push({
        rowKey: row.rowKey,
        dateKey: cell.dateKey,
        staffShort: Math.round(shortageOf(cell.draft) * 1e6) / 1e6,
      });
    }
  }
  const recurringByPerson = new Map<string, { shifts: number; absences: number }>();
  for (const day of base) {
    const counts = recurringByPerson.get(day.employeeId) ?? { shifts: 0, absences: 0 };
    if (day.day.assignmentIds.length > 0) counts.shifts += 1;
    else if (day.day.absenceTypeId != null) counts.absences += 1;
    recurringByPerson.set(day.employeeId, counts);
  }
  const before = countOpen(input.matrix, options.rowKeys);
  const result = countOpen(after.matrix, options.rowKeys);
  const counts = { assign: 0, restore: 0, moveBack: 0 };
  for (const fix of fixes) {
    if (fix.kind === "assign" || fix.kind === "restore" || fix.kind === "moveBack") {
      counts[fix.kind] += 1;
    }
  }
  return {
    fixes,
    recurring: {
      shifts: base.filter((day) => day.day.assignmentIds.length > 0).length,
      absences: base.filter(
        (day) => day.day.assignmentIds.length === 0 && day.day.absenceTypeId != null,
      ).length,
    },
    counts,
    people: new Set([...base.map((day) => day.employeeId), ...fixes.map((fix) => fix.employeeId)])
      .size,
    shortBefore: before.short,
    shortAfter: result.short,
    overBefore: before.over,
    overAfter: result.over,
    staffShortBefore: before.staffShort,
    staffShortAfter: result.staffShort,
    skipped: ruledOut.filter((entry) => stillShort.has(`${entry.rowKey}|${entry.dateKey}`)),
    overThreshold,
    choices,
    recurringSkipped: [...(options.skippedRecurring ?? [])],
    daysOff: [],
    blankDays: [],
    workLimits: [],
    excluded: [...(options.excludedEmployeeIds ?? [])],
    recurringPeople: [...recurringByPerson.entries()]
      .filter(([, counts]) => counts.shifts + counts.absences > 0)
      .map(([employeeId, counts]) => ({ employeeId, ...counts })),
    shortCells: shortCells.sort(
      (left, right) =>
        left.dateKey.localeCompare(right.dateKey) ||
        final.matrix.rows.findIndex((row) => row.rowKey === left.rowKey) -
          final.matrix.rows.findIndex((row) => row.rowKey === right.rowKey),
    ),
    matrix: after.matrix,
  };
}
