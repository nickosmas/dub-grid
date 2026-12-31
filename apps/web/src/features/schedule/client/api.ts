"use client";

import type { ScheduleChangesResponse, ShiftRequestResultsResponse } from "@dubgrid/contracts";
import type {
  GridOpenShift,
  PublishHistoryEntry,
  PublishHistoryEntryWithName,
  RecurringScheduleDraft,
  RecurringShift,
  ScheduleNote,
  ScheduleNoteShift,
  ScheduleCellInput,
  ScheduleCellState,
  ShiftMap,
  ShiftSeries,
  ShiftSeriesPattern,
  ShiftSeriesReschedule,
  ShiftRequest,
  ShiftRequestStatus,
  ShiftRequestType,
  SeriesFrequency,
} from "@/types";
import type { ShiftRequestDraftCell, ShiftRequestWaitReason } from "@dubgrid/domain";
import type {
  CoverageJobPreference,
  CoverageShiftPreference,
  NamedRequestWorkLimitPerson,
} from "@dubgrid/schedule-core";
import type { DayStaffingNeed } from "@/lib/day-staffing-needs";
import type { DraftBreakdown } from "@/lib/draft-utils";
import type { SegmentCompatibilityMaps } from "@/lib/shift-job-segments";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { formatDateKey } from "@/lib/utils";
import { readOrganizationViewCookie } from "@/lib/organization-view-cookie";
import { CELL_SAVE_TIMEOUT_MS, fetchScheduleSave, PERIOD_SAVE_TIMEOUT_MS } from "./save-timeout";

export interface ScheduleActorNamesResponse {
  names: Record<string, string>;
}

export class OptimisticLockError extends Error {
  constructor(
    public readonly shiftId: string,
    public readonly expectedVersion: number,
    public readonly actualVersion?: number,
  ) {
    super(
      `Optimistic lock failed for shift ${shiftId}: expected version ${expectedVersion}${actualVersion !== undefined ? `, but found version ${actualVersion}` : ""}`,
    );
    this.name = "OptimisticLockError";
  }
}

async function requestScheduleJson<T>(input: string, init?: RequestInit): Promise<T> {
  return readScheduleJson(await fetch(input, init));
}

async function readScheduleJson<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json")
    ? ((await response.json()) as Record<string, unknown>)
    : null;

  if (!response.ok) {
    throw new Error(
      formatClientErrorMessage(body?.error, "Couldn't update the schedule. Try again."),
    );
  }

  return body as T;
}

/** Your days whose change was published since you last looked (item 62). */
export function fetchScheduleChanges(orgId: string): Promise<ScheduleChangesResponse> {
  return requestScheduleJson(`/api/schedule/changes?${new URLSearchParams({ orgId })}`);
}

/** Marks what you were shown as seen, on every device. */
export function markScheduleChangesSeen(input: {
  orgId: string;
  through: string;
}): Promise<{ seenAt: string }> {
  return requestScheduleJson("/api/schedule/changes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function fetchScheduleActorNames(input: {
  ids: string[];
  orgId: string;
}): Promise<ScheduleActorNamesResponse> {
  return requestScheduleJson("/api/schedule/actor-names", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export interface SchedulePresenceProfile {
  userId: string;
  orgRole: string;
  email: string | null;
}

export function fetchSchedulePresenceProfiles(input: {
  orgId: string;
  userIds: string[];
}): Promise<{ profiles: SchedulePresenceProfile[] }> {
  const params = new URLSearchParams({
    orgId: input.orgId,
    userIds: input.userIds.join(","),
  });
  return requestScheduleJson(`/api/schedule/presence-profiles?${params}`);
}

export function fetchScheduleEditorSessionStatus(input: {
  orgId: string;
  editorSessionId: string;
}): Promise<{ ended: boolean; endedAt: string | null }> {
  const params = new URLSearchParams(input);
  return requestScheduleJson(`/api/schedule/editor-sessions?${params}`);
}

export function endScheduleEditorSession(input: {
  orgId: string;
  targetEditorSessionId: string;
  endingEditorSessionId: string;
}): Promise<{ ended: true; endedAt: string; endedEditorSessionIds: string[] }> {
  return endScheduleEditorSessions({
    orgId: input.orgId,
    targetEditorSessionIds: [input.targetEditorSessionId],
    endingEditorSessionId: input.endingEditorSessionId,
  });
}

export function endScheduleEditorSessions(input: {
  orgId: string;
  targetEditorSessionIds: string[];
  endingEditorSessionId: string;
}): Promise<{ ended: true; endedAt: string; endedEditorSessionIds: string[] }> {
  return requestScheduleJson("/api/schedule/editor-sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function fetchRepeatOverwriteCount(input: {
  empId: string;
  dates: string[];
}): Promise<{ overwriteCount: number }> {
  return requestScheduleJson("/api/shifts/repeat-overwrites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

function requestScheduleAction<T>(body: Record<string, unknown>): Promise<T> {
  return requestScheduleJson("/api/schedule/requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function fetchShiftRequests(
  orgId: string,
  assignmentLabelMap: Map<number, string>,
  filters?: {
    status?: ShiftRequestStatus[];
    type?: ShiftRequestType;
    empId?: string;
    // Optional: scopes to requests whose requester/target shift date falls in
    // this range. Omit for the unbounded, org-wide fetch (e.g. the schedule
    // page's request-review UI, which must not silently drop older pending
    // requests just because they fall outside a dashboard's period window).
    startDate?: string;
    endDate?: string;
  },
): Promise<ShiftRequest[]> {
  return requestScheduleAction<{ requests: ShiftRequest[] }>({
    action: "fetchShiftRequests",
    orgId,
    assignmentLabels: [...assignmentLabelMap.entries()],
    ...filters,
  }).then((data) => data.requests);
}

/** Each person's day, `<employee>_<date>`, that a waiting request already holds. */
export function fetchWaitingRequestDays(orgId: string): Promise<string[]> {
  return requestScheduleAction<{ days: string[] }>({
    action: "fetchWaitingRequestDays",
    orgId,
  }).then((data) => data.days);
}

export type ShiftRequestOutcome = "approved" | "rejected" | "cancelled" | "expired";

/** History by decision time: newest first, or oldest first. */
export type ShiftRequestHistorySort = "newest" | "oldest";

/** Where the next page of history starts. */
export interface ShiftRequestHistoryCursor {
  resolvedAt: string | null;
  id: string;
}

export interface ShiftRequestHistoryPage {
  requests: ShiftRequest[];
  nextCursor: ShiftRequestHistoryCursor | null;
  /** Each outcome's count under the filters; on the first page only. */
  counts: Record<ShiftRequestOutcome | "all", number> | null;
  /** Each month this page touches, "2026-11", counted whole. */
  monthCounts: Record<string, number>;
}

/** One page of decided requests, in decision-time order. */
export function fetchShiftRequestHistory(
  orgId: string,
  assignmentLabelMap: Map<number, string>,
  filters: {
    outcome?: ShiftRequestOutcome;
    type?: ShiftRequestType;
    people?: string[];
    /** The one request an alert names. */
    requestId?: string;
    /** Part of the name of anyone on the request. */
    search?: string;
    startDate?: string;
    endDate?: string;
    /** The viewer's, so months are counted as their calendar reads them. */
    timeZone: string;
    sort?: ShiftRequestHistorySort;
  },
  cursor: ShiftRequestHistoryCursor | null,
): Promise<ShiftRequestHistoryPage> {
  return requestScheduleAction<ShiftRequestHistoryPage>({
    action: "fetchShiftRequestHistory",
    orgId,
    assignmentLabels: [...assignmentLabelMap.entries()],
    ...filters,
    cursor,
  });
}

export interface ShiftRequestActionResult {
  /** It went on the schedule at once; otherwise it waits for a manager or a teammate. */
  autoApproved: boolean;
  /** Why it waits for a manager where approval isn't required. */
  waitingBecause: ShiftRequestWaitReason | null;
}

function toActionResult(data: Partial<ShiftRequestActionResult>): ShiftRequestActionResult {
  return {
    autoApproved: data.autoApproved === true,
    waitingBecause: data.waitingBecause ?? null,
  };
}

export function createShiftRequest(
  orgId: string,
  type: ShiftRequestType,
  requesterEmpId: string,
  requesterShiftDate: string,
  targetEmpId?: string,
  targetShiftDate?: string,
  absenceTypeId?: number,
  requesterSegmentIndex?: number,
  targetSegmentIndex?: number,
): Promise<ShiftRequestActionResult & { requestId: string }> {
  return requestScheduleAction<Partial<ShiftRequestActionResult> & { requestId: string }>({
    action: "createShiftRequest",
    orgId,
    type,
    requesterEmpId,
    requesterShiftDate,
    targetEmpId,
    targetShiftDate,
    absenceTypeId,
    requesterSegmentIndex,
    targetSegmentIndex,
  }).then((data) => ({ requestId: data.requestId, ...toActionResult(data) }));
}

export function claimShiftRequest(
  requestId: string,
  claimerEmpId: string,
  orgId: string,
): Promise<ShiftRequestActionResult> {
  return requestScheduleAction<Partial<ShiftRequestActionResult>>({
    action: "claimShiftRequest",
    orgId,
    requestId,
    claimerEmpId,
  }).then(toActionResult);
}

export function volunteerForOpenShift(
  orgId: string,
  empId: string,
  shiftDate: string,
  input: ScheduleCellInput,
  focusAreaId: number,
): Promise<ShiftRequestActionResult & { requestId: string }> {
  return requestScheduleAction<Partial<ShiftRequestActionResult> & { requestId: string }>({
    action: "volunteerForOpenShift",
    orgId,
    empId,
    shiftDate,
    input,
    focusAreaId,
  }).then((data) => ({ requestId: data.requestId, ...toActionResult(data) }));
}

export function respondToShiftRequest(
  requestId: string,
  empId: string,
  accept: boolean,
  orgId: string,
): Promise<ShiftRequestActionResult> {
  return requestScheduleAction<Partial<ShiftRequestActionResult>>({
    action: "respondToShiftRequest",
    orgId,
    requestId,
    empId,
    accept,
  }).then(toActionResult);
}

export function resolveShiftRequest(
  requestId: string,
  approved: boolean,
  note: string | undefined,
  orgId: string,
): Promise<void> {
  return requestScheduleAction<{ success: true }>({
    action: "resolveShiftRequest",
    orgId,
    requestId,
    approved,
    note,
  }).then(() => undefined);
}

/**
 * The days approving this request would publish whose draft differs from what
 * is published. `null` when the check fails, which the warning still reports.
 */
export function fetchShiftRequestDraftCells(
  requestId: string,
  orgId: string,
): Promise<ShiftRequestDraftCell[] | null> {
  return requestScheduleAction<{ success: true; draftCells: ShiftRequestDraftCell[] }>({
    action: "fetchShiftRequestDraftCells",
    orgId,
    requestId,
  })
    .then((data) => data.draftCells)
    .catch(() => null);
}

/** Who approving this request would put over a work limit (60c); `null` when the check fails. */
export function fetchShiftRequestWorkLimits(
  requestId: string,
  orgId: string,
): Promise<NamedRequestWorkLimitPerson[] | null> {
  return requestScheduleAction<{ success: true; workLimits: NamedRequestWorkLimitPerson[] }>({
    action: "fetchShiftRequestWorkLimits",
    orgId,
    requestId,
  })
    .then((data) => data.workLimits)
    .catch(() => null);
}

export function cancelShiftRequest(
  requestId: string,
  empId: string,
  orgId: string,
  note?: string,
): Promise<void> {
  return requestScheduleAction<{ success: true }>({
    action: "cancelShiftRequest",
    orgId,
    requestId,
    empId,
    ...(note ? { note } : {}),
  }).then(() => undefined);
}

export function fetchPublishHistory(
  orgId: string,
  limit = 20,
  offset = 0,
  dateRange?: { startDate: string; endDate: string },
): Promise<PublishHistoryEntryWithName[]> {
  const params = new URLSearchParams({
    orgId,
    limit: String(limit),
    offset: String(offset),
    ...(dateRange ? { startDate: dateRange.startDate, endDate: dateRange.endDate } : {}),
  });
  return requestScheduleJson<{ entries: PublishHistoryEntryWithName[] }>(
    `/api/schedule/publish-history?${params}`,
  ).then((data) => data.entries);
}

export function fetchRecentPublishHistory(
  orgId: string,
  since?: string | null,
  includeCurrent = false,
  dateRange?: { startDate: string; endDate: string },
): Promise<PublishHistoryEntry[]> {
  const params = new URLSearchParams({ orgId });
  if (since) {
    params.set("since", since);
  }
  if (includeCurrent) {
    params.set("includeCurrent", "true");
  }
  if (dateRange) {
    params.set("startDate", dateRange.startDate);
    params.set("endDate", dateRange.endDate);
  }
  return requestScheduleJson<{ entries: PublishHistoryEntry[] }>(
    `/api/schedule/publish-history/recent?${params}`,
  ).then((data) => data.entries);
}

/** How each shift on these days came to its person, and which shifts left someone. */
export function fetchShiftRequestStories(
  orgId: string,
  dateRange: { startDate: string; endDate: string },
): Promise<ShiftRequestResultsResponse> {
  const params = new URLSearchParams({ orgId, ...dateRange });
  return requestScheduleJson<ShiftRequestResultsResponse>(
    `/api/schedule/request-results?${params}`,
  );
}

export function fetchPublishedDateRanges(
  orgId: string,
  rangeStart: string,
  rangeEnd: string,
): Promise<{ startDate: string; endDate: string; publishedAt?: string; publishedBy?: string }[]> {
  const params = new URLSearchParams({ orgId, rangeStart, rangeEnd });
  return requestScheduleJson<{
    ranges: { startDate: string; endDate: string; publishedAt?: string; publishedBy?: string }[];
  }>(`/api/schedule/published-ranges?${params}`).then((data) => data.ranges);
}

function requestRecurringAction<T>(body: Record<string, unknown>): Promise<T> {
  return requestScheduleJson("/api/schedule/recurring", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function fetchRecurringShifts(
  orgId: string,
  employeeId?: string,
  assignmentLabelMap?: Map<number, string>,
  includeArchived = false,
  absenceTypeMap?: Map<number, string>,
): Promise<RecurringShift[]> {
  return requestRecurringAction<{ rows: RecurringShift[] }>({
    action: "fetchRecurringShifts",
    orgId,
    employeeId,
    assignmentLabels: assignmentLabelMap ? [...assignmentLabelMap.entries()] : undefined,
    absenceTypeLabels: absenceTypeMap ? [...absenceTypeMap.entries()] : undefined,
    includeArchived,
  }).then((data) => data.rows);
}

export interface EmployeeShiftPreference extends CoverageShiftPreference {
  employeeId: string;
}

export function fetchShiftPreferences(
  orgId: string,
  employeeId?: string,
): Promise<EmployeeShiftPreference[]> {
  return requestRecurringAction<{ preferences: EmployeeShiftPreference[] }>({
    action: "fetchShiftPreferences",
    orgId,
    employeeId,
  }).then((data) => data.preferences);
}

/** Saves one person's preference; null clears it. */
export function saveShiftPreference(
  orgId: string,
  employeeId: string,
  preference: CoverageShiftPreference | null,
): Promise<void> {
  return requestRecurringAction<{ success: true }>({
    action: "saveShiftPreference",
    orgId,
    employeeId,
    preference,
  }).then(() => undefined);
}

export interface EmployeeJobPreference extends CoverageJobPreference {
  employeeId: string;
}

export function fetchJobPreferences(
  orgId: string,
  employeeId?: string,
): Promise<EmployeeJobPreference[]> {
  return requestRecurringAction<{ preferences: EmployeeJobPreference[] }>({
    action: "fetchJobPreferences",
    orgId,
    employeeId,
  }).then((data) => data.preferences);
}

/** Saves one person's job preference; null clears it. */
export function saveJobPreference(
  orgId: string,
  employeeId: string,
  preference: CoverageJobPreference | null,
): Promise<void> {
  return requestRecurringAction<{ success: true }>({
    action: "saveJobPreference",
    orgId,
    employeeId,
    preference,
  }).then(() => undefined);
}

export function getRecurringDraft(
  orgId: string,
  _userId: string,
): Promise<{
  id: string;
  orgId: string;
  savedBy: string;
  draftData: RecurringScheduleDraft;
  savedAt: string;
} | null> {
  return requestRecurringAction<{
    draft: {
      id: string;
      orgId: string;
      savedBy: string;
      draftData: RecurringScheduleDraft;
      savedAt: string;
    } | null;
  }>({
    action: "getRecurringDraft",
    orgId,
  }).then((data) => data.draft);
}

export function saveRecurringDraft(
  orgId: string,
  _savedBy: string,
  draftData: RecurringScheduleDraft,
): Promise<void> {
  return requestRecurringAction<{ success: true }>({
    action: "saveRecurringDraft",
    orgId,
    draftData,
  }).then(() => undefined);
}

export function deleteRecurringDraft(orgId: string, _userId: string): Promise<void> {
  return requestRecurringAction<{ success: true }>({
    action: "deleteRecurringDraft",
    orgId,
  }).then(() => undefined);
}

export function upsertRecurringShift(
  employeeId: string,
  orgId: string,
  dayOfWeek: number,
  input: ScheduleCellInput,
  effectiveFrom: string,
): Promise<void> {
  return requestRecurringAction<{ success: true }>({
    action: "upsertRecurringShift",
    orgId,
    employeeId,
    dayOfWeek,
    input,
    effectiveFrom,
  }).then(() => undefined);
}

export function deleteRecurringShift(
  employeeId: string,
  dayOfWeek: number,
  orgId: string,
): Promise<void> {
  return requestRecurringAction<{ success: true }>({
    action: "deleteRecurringShift",
    orgId,
    employeeId,
    dayOfWeek,
  }).then(() => undefined);
}

export interface RecurringShiftChange {
  employeeId: string;
  dayOfWeek: number;
  /** null clears that day for that employee. */
  input: ScheduleCellInput | null;
}

/**
 * Saves a whole recurring grid in one request. Prefer this over looping
 * upsertRecurringShift/deleteRecurringShift per cell: those are one HTTP round
 * trip each, and each re-runs requireOrgPermissions server-side.
 */
export function saveRecurringShifts(
  orgId: string,
  changes: RecurringShiftChange[],
  effectiveFrom: string,
): Promise<void> {
  return requestRecurringAction<{ success: true; count: number }>({
    action: "saveRecurringShifts",
    orgId,
    effectiveFrom,
    changes,
  }).then(() => undefined);
}

/** Actions that change a whole period or series rather than a few cells. */
const PERIOD_SAVE_ACTIONS = new Set<unknown>([
  "applyRecurringSchedules",
  "createShiftSeries",
  "deleteShiftSeries",
  "importPreviousSchedule",
  "rescheduleShiftSeries",
  "updateSeriesAllShifts",
]);

function postScheduleManage(body: Record<string, unknown>): Promise<Response> {
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
  if (/^(fetch|get)[A-Z]/.test(String(body.action))) return fetch("/api/schedule/manage", init);
  return fetchScheduleSave(
    "/api/schedule/manage",
    init,
    PERIOD_SAVE_ACTIONS.has(body.action) ? PERIOD_SAVE_TIMEOUT_MS : CELL_SAVE_TIMEOUT_MS,
  );
}

async function requestScheduleManage<T>(body: Record<string, unknown>): Promise<T> {
  return readScheduleJson(await postScheduleManage(body));
}

export function fetchShifts(
  orgId: string,
  isScheduler: boolean,
  assignmentLabelMap: Map<number, string>,
  absenceTypeMap?: Map<number, string>,
  startDate?: string,
  endDate?: string,
  _segmentCompatibility?: SegmentCompatibilityMaps | null,
): Promise<ShiftMap> {
  return requestScheduleManage<{ shifts: ShiftMap }>({
    action: "fetchShifts",
    orgId,
    isScheduler,
    assignmentLabels: [...assignmentLabelMap.entries()],
    absenceTypeLabels: absenceTypeMap ? [...absenceTypeMap.entries()] : undefined,
    startDate,
    endDate,
  }).then((data) => data.shifts);
}

export function fetchScheduleNotes(
  orgId: string,
  startDate?: string,
  endDate?: string,
  empId?: string,
): Promise<ScheduleNote[]> {
  return requestScheduleManage<{ notes: ScheduleNote[] }>({
    action: "fetchScheduleNotes",
    orgId,
    startDate,
    endDate,
    ...(empId ? { empId } : {}),
  }).then((data) => data.notes);
}

export function fetchCalloffOpenShifts(
  orgId: string,
  startDate: string,
  endDate: string,
  assignmentLabelMap: Map<number, string>,
): Promise<GridOpenShift[]> {
  return requestScheduleManage<{ openShifts: GridOpenShift[] }>({
    action: "fetchCalloffOpenShifts",
    orgId,
    startDate,
    endDate,
    assignmentLabels: [...assignmentLabelMap.entries()],
  }).then((data) => data.openShifts);
}

export function getScheduleLastViewed(orgId: string): Promise<string | null> {
  return requestScheduleManage<{ lastViewed: string | null }>({
    action: "getScheduleLastViewed",
    orgId,
  }).then((data) => data.lastViewed);
}

/**
 * Records when this person last looked at the schedule. Every caller fires and
 * forgets it, so a failure (offline after sleep) settles quietly rather than
 * surfacing as an unhandled error; the next visit records it again.
 */
export function updateScheduleLastViewed(orgId: string): Promise<void> {
  // A DubGrid team member only viewing the organization leaves no trace on it.
  if (readOrganizationViewCookie()) return Promise.resolve();
  return requestScheduleManage<{ success: true }>({
    action: "updateScheduleLastViewed",
    orgId,
  }).then(
    () => undefined,
    () => undefined,
  );
}

async function requestManageWithLockTyped<T extends Record<string, unknown>>(
  body: Record<string, unknown>,
): Promise<T> {
  const response = await postScheduleManage(body);
  const payload = (await response.json().catch(() => null)) as
    | (T & {
        error?: string;
        shiftId?: string;
        expectedVersion?: number;
        actualVersion?: number;
      })
    | null;

  if (response.status === 409) {
    throw new OptimisticLockError(
      payload?.shiftId ?? "",
      payload?.expectedVersion ?? 0,
      payload?.actualVersion,
    );
  }

  if (!response.ok) {
    throw new Error(
      formatClientErrorMessage(payload?.error, "Couldn't update the schedule. Try again."),
    );
  }

  return (payload ?? ({} as T)) as T;
}

async function requestManageWithLock(body: Record<string, unknown>): Promise<void> {
  await requestManageWithLockTyped(body);
}

/**
 * Asks a write to hand back the cells it changed, so the caller can merge them
 * instead of refetching the whole loaded window. Built from the same maps
 * `fetchShifts` passes, because the server maps the entries identically.
 */
export type CellEcho = {
  isScheduler: boolean;
  assignmentLabelMap: Map<number, string>;
  absenceTypeMap?: Map<number, string>;
};

/** Cells a write echoed back. A `null` value means "drop this key". */
export type EchoedCells = Record<string, ShiftMap[string] | null>;

function serializeEcho(echo: CellEcho | undefined) {
  if (!echo) return undefined;
  return {
    isScheduler: echo.isScheduler,
    assignmentLabels: [...echo.assignmentLabelMap.entries()],
    absenceTypeLabels: echo.absenceTypeMap ? [...echo.absenceTypeMap.entries()] : undefined,
  };
}

async function requestManageWithEcho(body: Record<string, unknown>): Promise<EchoedCells | null> {
  const payload = await requestManageWithLockTyped<{ cells?: EchoedCells }>(body);
  return payload.cells ?? null;
}

export function upsertShift(
  employeeId: string,
  date: string,
  input: ScheduleCellInput,
  orgId: string,
  expectedVersion?: number,
  echo?: CellEcho,
  /** Replacing the cell's shift rather than editing it, as a paste does. */
  clearNotes?: boolean,
  /** The day was empty when it was filled, so a shift there now is a conflict. */
  expectEmpty?: boolean,
): Promise<EchoedCells | null> {
  return requestManageWithEcho({
    action: "upsertShift",
    orgId,
    employeeId,
    date,
    input,
    expectedVersion,
    echo: serializeEcho(echo),
    clearNotes,
    expectEmpty,
  });
}

export type UpsertShiftBatchItem = {
  employeeId: string;
  date: string;
  input: ScheduleCellInput;
  expectedVersion?: number;
  expectEmpty?: boolean;
};

/**
 * How one cell of a batch save went. `cell` is the cell as the server now
 * holds it (null when it has no content); absent when it couldn't be read back.
 */
export type UpsertShiftBatchResult =
  | { employeeId: string; date: string; status: "saved"; cell?: ShiftMap[string] | null }
  | {
      employeeId: string;
      date: string;
      status: "conflict";
      actualVersion?: number;
      cell?: ShiftMap[string] | null;
    }
  | { employeeId: string; date: string; status: "error"; error: string; code?: string };

/** Saves up to 50 cells in one request, each succeeding or failing on its own. */
export async function upsertShiftBatch(
  orgId: string,
  shifts: UpsertShiftBatchItem[],
  echo: CellEcho,
): Promise<UpsertShiftBatchResult[]> {
  const payload = await requestManageWithLockTyped<{ results?: UpsertShiftBatchResult[] }>({
    action: "upsertShifts",
    orgId,
    shifts,
    echo: serializeEcho(echo),
  });
  return payload.results ?? [];
}

/** A day's latest correction (53c), as the grid marks it. */
export interface CellCorrection {
  empId: string;
  date: string;
  reason: string | null;
  correctedBy: string | null;
  correctedAt: string;
  /** The day as published before its first correction; null when it was empty. */
  before: ScheduleCellState | null;
  /** The day as its latest correction left it; null when it was cleared. */
  after: ScheduleCellState | null;
}

/** The latest correction of each corrected day in a date range, for editors. */
/** The viewer's own corrected days in a range (item 61a): dates only. */
export async function fetchMyCorrectedDates(
  orgId: string,
  startDate: string,
  endDate: string,
): Promise<string[]> {
  const payload = await requestScheduleManage<{ dates?: string[] }>({
    action: "fetchMyCorrectedDates",
    orgId,
    startDate,
    endDate,
  });
  return payload.dates ?? [];
}

/** Added open shifts in a span (item 64b). */
export async function fetchDayStaffingNeeds(
  orgId: string,
  startDate: string,
  endDate: string,
): Promise<DayStaffingNeed[]> {
  const payload = await requestScheduleManage<{ needs?: DayStaffingNeed[] }>({
    action: "fetchDayStaffingNeeds",
    orgId,
    startDate,
    endDate,
  });
  return payload.needs ?? [];
}

/** What an added open shift is for: an area, a shift and a job on one day. */
export interface OpenShiftTarget {
  focusAreaId: number;
  date: string;
  shiftId: number;
  jobId: number;
}

/**
 * Adds open shifts, which staff see at once. `base` is the head count the
 * caller sees for the day, drafts included; `publishedBase` is what staff see.
 */
export async function addOpenShifts(
  orgId: string,
  target: OpenShiftTarget,
  base: number,
  publishedBase: number,
  count: number,
): Promise<void> {
  await requestScheduleManage<{ needed: number }>({
    action: "addOpenShifts",
    orgId,
    ...target,
    base,
    publishedBase,
    count,
  });
}

/** Takes added open shifts away, for staff too. */
export async function removeAddedOpenShifts(
  orgId: string,
  target: OpenShiftTarget,
  count = 1,
): Promise<void> {
  await requestScheduleManage<{ needed: number }>({
    action: "removeAddedOpenShifts",
    orgId,
    ...target,
    count,
  });
}

export async function fetchCorrections(
  orgId: string,
  startDate: string,
  endDate: string,
  empId?: string,
): Promise<CellCorrection[]> {
  const payload = await requestScheduleManage<{ corrections?: CellCorrection[] }>({
    action: "fetchCorrections",
    orgId,
    startDate,
    endDate,
    ...(empId ? { empId } : {}),
  });
  return payload.corrections ?? [];
}

/** Corrects one person's published past day (53a), with an optional typed reason; no draft, no alert. */
export function correctShift(
  employeeId: string,
  date: string,
  input: ScheduleCellInput,
  orgId: string,
  reason: string,
  expectedVersion?: number,
  echo?: CellEcho,
): Promise<EchoedCells | null> {
  return requestManageWithEcho({
    action: "correctShift",
    orgId,
    employeeId,
    date,
    input,
    expectedVersion,
    reason: reason || undefined,
    echo: serializeEcho(echo),
  });
}

export type ImportPreviousScheduleOutcomeKind = "imported" | "skipped";

export type ImportPreviousScheduleOutcome = {
  employeeId: string;
  sourceDate: string;
  targetDate: string;
  outcome: ImportPreviousScheduleOutcomeKind;
  /** Non-null only when outcome === "skipped". One of the documented reason
   * codes returned by `public.import_previous_schedule`. */
  reason: string | null;
};

export async function importPreviousSchedule(input: {
  orgId: string;
  sourceStartDate: string;
  sourceEndDate: string;
  targetStartDate: string;
  targetEndDate: string;
  dryRun: boolean;
}): Promise<ImportPreviousScheduleOutcome[]> {
  const payload = await requestManageWithLockTyped<{
    outcomes?: ImportPreviousScheduleOutcome[];
  }>({
    action: "importPreviousSchedule",
    ...input,
  });
  return payload.outcomes ?? [];
}

export function deleteShift(
  employeeId: string,
  date: string,
  orgId: string,
  expectedVersion?: number,
  echo?: CellEcho,
): Promise<EchoedCells | null> {
  return requestManageWithEcho({
    action: "deleteShift",
    orgId,
    employeeId,
    date,
    expectedVersion,
    echo: serializeEcho(echo),
  });
}

export type DeleteShiftBatchItem = {
  employeeId: string;
  date: string;
  expectedVersion?: number;
};

export function deleteShiftBatch(orgId: string, shifts: DeleteShiftBatchItem[]): Promise<void> {
  return requestManageWithLock({
    action: "deleteShifts",
    orgId,
    shifts,
  });
}

export function upsertShiftTimes(
  employeeId: string,
  date: string,
  customStartTime: string | null,
  customEndTime: string | null,
  orgId: string,
  expectedVersion?: number,
  echo?: CellEcho,
): Promise<EchoedCells | null> {
  return requestManageWithEcho({
    action: "upsertShiftTimes",
    orgId,
    employeeId,
    date,
    customStartTime,
    customEndTime,
    expectedVersion,
    echo: serializeEcho(echo),
  });
}

export function moveShift(
  orgId: string,
  sourceEmpId: string,
  sourceDate: string,
  targetEmpId: string,
  targetDate: string,
  input: ScheduleCellInput,
  dragMode: "move" | "copy" = "move",
  expectedVersion?: number,
  targetExpectedVersion?: number,
  targetWasEmpty?: boolean,
): Promise<void> {
  return requestManageWithLock({
    action: "moveShift",
    orgId,
    sourceEmpId,
    sourceDate,
    targetEmpId,
    targetDate,
    input,
    dragMode,
    expectedVersion,
    targetExpectedVersion,
    targetWasEmpty,
  });
}

export function createShiftSeries(
  employeeId: string,
  orgId: string,
  input: ScheduleCellInput,
  shiftLabel: string,
  frequency: SeriesFrequency,
  daysOfWeek: number[] | null,
  startDate: string,
  endDate: string | null,
  maxOccurrences: number | null,
  _options?: { onProgress?: (progress: number) => void },
  /** Skip days that already hold a shift, except `originDate`, the day being repeated. */
  overwrite?: { keepExisting: boolean; originDate: string },
): Promise<{ series: ShiftSeries; daysAway: number }> {
  return requestScheduleManage<{ series: ShiftSeries; daysAway: number }>({
    action: "createShiftSeries",
    orgId,
    employeeId,
    input,
    shiftLabel,
    frequency,
    daysOfWeek,
    startDate,
    endDate,
    maxOccurrences,
    keepExisting: overwrite?.keepExisting,
    originDate: overwrite?.originDate,
  });
}

export function fetchShiftSeriesPattern(
  seriesId: string,
  orgId: string,
): Promise<ShiftSeriesPattern> {
  return requestScheduleManage<{ series: ShiftSeriesPattern }>({
    action: "getShiftSeries",
    orgId,
    seriesId,
  }).then((data) => data.series);
}

export function rescheduleShiftSeries(
  seriesId: string,
  orgId: string,
  pattern: ShiftSeriesReschedule,
): Promise<{ removedCount: number; daysAway: number }> {
  return requestScheduleManage<{ removedCount: number; daysAway: number }>({
    action: "rescheduleShiftSeries",
    orgId,
    seriesId,
    ...pattern,
  });
}

export function updateSeriesAllShifts(
  seriesId: string,
  input: ScheduleCellInput,
  orgId: string,
  /** Optional: also return this one cell's post-write state (see CellEcho). */
  echoCell?: { employeeId: string; date: string },
  echo?: CellEcho,
  /** Limits the write to these dates (inclusive); see seriesScopeRange. */
  range?: { fromDate?: string; toDate?: string },
): Promise<EchoedCells | null> {
  return requestManageWithEcho({
    action: "updateSeriesAllShifts",
    orgId,
    seriesId,
    input,
    ...range,
    echoCell,
    echo: serializeEcho(echo),
  });
}

export function deleteShiftSeries(
  seriesId: string,
  orgId: string,
  /** Optional: also return this one cell's post-write state (see CellEcho). */
  echoCell?: { employeeId: string; date: string },
  echo?: CellEcho,
  /** Limits the removal to these dates (inclusive); see seriesScopeRange. */
  range?: { fromDate?: string; toDate?: string },
): Promise<{ deletedCount: number; cells: EchoedCells | null }> {
  return requestScheduleManage<{ deletedCount: number; cells?: EchoedCells }>({
    action: "deleteShiftSeries",
    orgId,
    seriesId,
    ...range,
    echoCell,
    echo: serializeEcho(echo),
  }).then((data) => ({ deletedCount: data.deletedCount, cells: data.cells ?? null }));
}

export function applyRecurringSchedules(
  orgId: string,
  startDate: Date,
  endDate: Date,
): Promise<{
  generated: Array<{ empId: string; date: string; label: string; absenceTypeId?: number }>;
  /** Days left out because a shift would overlap the day before or after. */
  skipped: Array<{ empId: string; date: string }>;
  /** Days someone scheduled while this ran, left as they are. */
  occupied: Array<{ empId: string; date: string }>;
  /** Days left out because the shift had already started. */
  started: Array<{ empId: string; date: string }>;
}> {
  return requestScheduleManage<{
    generated: Array<{
      empId: string;
      date: string;
      label: string;
      absenceTypeId?: number;
    }>;
    skipped?: Array<{ empId: string; date: string }>;
    occupied?: Array<{ empId: string; date: string }>;
    started?: Array<{ empId: string; date: string }>;
  }>({
    action: "applyRecurringSchedules",
    orgId,
    // Local-tz formatting: toISOString() converts to UTC and shifts the date
    // by one for users east of UTC, silently truncating the range.
    startDate: formatDateKey(startDate),
    endDate: formatDateKey(endDate),
  }).then((data) => ({
    generated: data.generated,
    skipped: data.skipped ?? [],
    occupied: data.occupied ?? [],
    started: data.started ?? [],
  }));
}

/** The drafts changed after the publisher reviewed them; nothing was published. */
export class DraftsChangedError extends Error {
  constructor() {
    super("Schedule drafts changed since they were reviewed");
    this.name = "DraftsChangedError";
  }
}

/** Names the drafts these days hold now; `publishSchedule` publishes only those. */
export async function fetchPublishReview(
  orgId: string,
  startDate: Date,
  endDate: Date,
): Promise<string> {
  const query = new URLSearchParams({
    orgId,
    startDate: formatDateKey(startDate),
    endDate: formatDateKey(endDate),
  });
  const { reviewed } = await requestScheduleJson<{ reviewed: string }>(
    `/api/shifts/publish?${query}`,
  );
  return reviewed;
}

export async function publishSchedule(
  orgId: string,
  startDate: Date,
  endDate: Date,
  reviewed: string,
): Promise<{ summary: DraftBreakdown; discardedPastChanges: number }> {
  const response = await fetchScheduleSave(
    "/api/shifts/publish",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orgId,
        // See applyRecurringSchedules above: must format in local tz.
        startDate: formatDateKey(startDate),
        endDate: formatDateKey(endDate),
        reviewed,
      }),
    },
    PERIOD_SAVE_TIMEOUT_MS,
  );
  const body = (await response.json().catch(() => null)) as {
    summary?: DraftBreakdown;
    discardedPastChanges?: number;
    error?: string;
    code?: string;
  } | null;
  if (body?.code === "DRAFTS_CHANGED") throw new DraftsChangedError();
  if (!response.ok || !body?.summary) {
    throw new Error(
      formatClientErrorMessage(body?.error, "Couldn't publish the schedule. Try again."),
    );
  }
  return { summary: body.summary, discardedPastChanges: body.discardedPastChanges ?? 0 };
}

export async function discardScheduleDrafts(
  orgId: string,
  userId: string | undefined,
  startDate: string,
  endDate: string,
): Promise<DraftBreakdown> {
  const response = await fetchScheduleSave(
    "/api/shifts/discard",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orgId,
        scope: userId ? "mine" : "all",
        startDate,
        endDate,
      }),
    },
    PERIOD_SAVE_TIMEOUT_MS,
  );
  const body = (await response.json().catch(() => null)) as {
    summary?: DraftBreakdown;
    error?: string;
  } | null;
  if (!response.ok || !body?.summary) {
    throw new Error(
      formatClientErrorMessage(body?.error, "Couldn't discard those changes. Try again."),
    );
  }
  return body.summary;
}

export function upsertScheduleNote(
  orgId: string,
  employeeId: string,
  date: string,
  indicatorTypeId: number,
  focusAreaId: number,
  shift: ScheduleNoteShift,
  existingStatus?: "published" | "draft" | "draft_deleted",
): Promise<void> {
  return requestScheduleManage<{ success: true }>({
    action: "upsertScheduleNote",
    orgId,
    employeeId,
    date,
    indicatorTypeId,
    focusAreaId,
    shift,
    existingStatus,
  }).then(() => undefined);
}

export function deleteScheduleNote(
  orgId: string,
  employeeId: string,
  date: string,
  indicatorTypeId: number,
  focusAreaId: number,
  shift: ScheduleNoteShift,
  existingStatus?: "published" | "draft" | "draft_deleted",
): Promise<void> {
  return requestScheduleManage<{ success: true }>({
    action: "deleteScheduleNote",
    orgId,
    employeeId,
    date,
    indicatorTypeId,
    focusAreaId,
    shift,
    existingStatus,
  }).then(() => undefined);
}
