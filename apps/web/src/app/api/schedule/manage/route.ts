import { redirectBodyOrgIds } from "@/app/api/shared/redirect-org-ids";
import { auditOrigin } from "@/lib/audit/origin";
import { orgDb } from "@/lib/db/org-db";
import { isOverlapConflictError } from "@/lib/server/schedule-draft-safety";
import { dayStaffingNeedFromRow, type DbDayStaffingNeed } from "@/lib/day-staffing-needs";
import { maskCellRowAbsences, resolveAbsenceNameMask } from "@/lib/server/absence-visibility";
import { NextRequest, NextResponse, after } from "next/server";
import { z } from "zod";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type {
  DbRecurringShift,
  DbScheduleCell,
  DbScheduleNote,
  DbShiftRequest,
} from "@dubgrid/db-types";
import { API_ERRORS } from "@dubgrid/client-errors";
import { MAX_SERIES_OCCURRENCES } from "@/lib/constants";
import type { CellWork } from "@/lib/schedule-cell-times";
import { checkCrossDateOverlaps, type TimeRange } from "@/lib/schedule-logic";
import {
  seriesDayDiffers,
  type SeriesSnapshotLike,
  type SeriesStateLike,
} from "@/lib/series-summary";
import { scheduleCellStateSchema, type ScheduleCellState } from "@dubgrid/contracts";
import {
  addDaysToIsoDate,
  canSeeDraftScheduleNotes,
  hasShiftStartedAtTimeRanges,
  isPastDateKey,
  scheduleNotesForViewer,
} from "@dubgrid/schedule-core";
import {
  fetchHiddenStaffIds,
  requireOrgPermissions,
  resolveEffectiveOrgId,
} from "@/app/api/shared/permissions";
import { withoutHiddenRequests } from "@dubgrid/data-access";
import {
  changedElsewhereMessage,
  CORRECTION_REASON_MAX_LENGTH,
  isSchedulableOn,
  type EmployeeStatus,
} from "@dubgrid/domain";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import { refuseRunawayUse } from "@/lib/busy-route-limit";
import { validateCsrfOrigin } from "@/lib/csrf";
import { apiErrorResponse } from "@/lib/error-handling";
import {
  fetchAssignmentIdAndLabelMaps,
  fetchAssignmentIdByPairMap,
} from "@/app/api/shared/schedule";
import { rowToShiftRequest } from "@/lib/db/mappers";
import {
  redactDraftForViewer,
  mapNormalizedScheduleCellRowToScheduleEntry,
} from "@/lib/schedule-cells";
import { formatDateKey, iterateDateRange } from "@/lib/utils";
import { RECURRING_SHIFT_COLS, fetchAllRows, type PagedQueryResult } from "@/lib/db/shared";
import { fetchOrgClock } from "@/features/employees/server/org-today";
import { DEFAULT_SHIFT_JOB_SYSTEM_KEY } from "@/lib/system-jobs";
import { ARCHIVED_JOB_MESSAGE, ARCHIVED_JOB_REFUSAL } from "@/lib/archived-jobs";
import type { AuditAction, AuditResourceType } from "@/lib/audit";
import logger from "@/lib/logger";
import { readJsonBody } from "@/lib/request-body";
import { saveCellsInTurn } from "./batch-cells";
import type {
  GridOpenShift,
  ScheduleCellInput,
  ScheduleCellStateEntry,
  ScheduleNote,
  SeriesFrequency,
  ShiftSeries,
  ShiftSeriesPattern,
  ShiftRequestStatus,
  ShiftRequestType,
} from "@/types";

export const dynamic = "force-dynamic";

/** Writes the audit row after the response, so the schedule-edit path never waits on it. */
/** The names an open shift's activity entry shows, read when it is written. */
async function openShiftNames(
  serviceClient: SupabaseClient,
  target: { orgId: string; focusAreaId: number; shiftId: number; jobId: number },
): Promise<{ focusAreaName?: string; shiftName?: string; jobName?: string }> {
  const db = orgDb(serviceClient, target.orgId);
  const [area, shift, job] = await Promise.all([
    db
      .query("focus_areas", (rows) => rows.select("name"))
      .eq("id", target.focusAreaId)
      .maybeSingle(),
    db
      .query("shift_categories", (rows) => rows.select("name"))
      .eq("id", target.shiftId)
      .maybeSingle(),
    db
      .query("jobs", (rows) => rows.select("name"))
      .eq("id", target.jobId)
      .maybeSingle(),
  ]);
  return {
    focusAreaName: (area.data as { name?: string } | null)?.name,
    shiftName: (shift.data as { name?: string } | null)?.name,
    jobName: (job.data as { name?: string } | null)?.name,
  };
}

function logScheduleAudit(
  serviceClient: SupabaseClient,
  entry: {
    orgId: string;
    actorId: string;
    actorEmail: string | null;
    action: AuditAction;
    resourceType: AuditResourceType;
    resourceId: string | null;
    details: Record<string, unknown>;
  },
): void {
  after(async () => {
    try {
      const { error } = await serviceClient.from("audit_log").insert({
        ...(await auditOrigin()),
        org_id: entry.orgId,
        actor_id: entry.actorId,
        actor_email: entry.actorEmail,
        action: entry.action,
        resource_type: entry.resourceType,
        resource_id: entry.resourceId,
        details: entry.details,
      });
      if (error) {
        logger.error({ error, action: entry.action }, "Schedule audit log write failed");
      }
    } catch (error) {
      logger.error({ error, action: entry.action }, "Schedule audit log write failed");
    }
  });
}

const mapEntrySchema = z.array(z.tuple([z.number().int(), z.string()]));
const noteStatusSchema = z.enum(["published", "draft", "draft_deleted"]);
const noteShiftSchema = z.object({
  shiftId: z.number().int().nullable(),
  jobId: z.number().int(),
});
const seriesFrequencySchema = z.enum(["daily", "weekly", "biweekly"]);
const dragModeSchema = z.enum(["move", "copy"]);
const deleteShiftBatchItemSchema = z.object({
  employeeId: z.guid(),
  date: z.string().date(),
  expectedVersion: z.number().int().nonnegative().optional(),
});

/**
 * Opt-in on a write: "also hand back the cells you just changed".
 *
 * The caller supplies the same label maps `fetchShifts` takes, because the
 * response entries are built by the identical mapper and have to come out
 * byte-for-byte the same shape. Optional, so a caller that doesn't need the
 * echo (drag/drop, bulk delete) pays nothing for it.
 *
 * This is what lets the shift editor close on the write response instead of
 * blocking on a refetch of the org's whole loaded window.
 */
const cellEchoSchema = z.object({
  isScheduler: z.boolean(),
  assignmentLabels: mapEntrySchema,
  absenceTypeLabels: mapEntrySchema.optional(),
});

/** One cell of a save: the fields `upsertShift` takes, shared with `upsertShifts`. */
const upsertShiftCellSchema = z.object({
  employeeId: z.guid(),
  date: z.string().date(),
  input: scheduleCellStateSchema,
  expectedVersion: z.number().int().nonnegative().optional(),
  /** The day was empty when it was filled, so someone else's shift there is a conflict (F-318). */
  expectEmpty: z.boolean().optional(),
  /**
   * Set when the write replaces the cell's shift wholesale rather than
   * editing it, which a paste does. An ordinary edit keeps its indicators;
   * a replacement cannot, because they described the shift being displaced.
   */
  clearNotes: z.boolean().optional(),
});

/** The most cells one `upsertShifts` request saves, as `deleteShifts` caps deletes. */
const UPSERT_SHIFTS_MAX = 50;

const requestActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("fetchShifts"),
    orgId: z.guid(),
    isScheduler: z.boolean(),
    assignmentLabels: mapEntrySchema,
    absenceTypeLabels: mapEntrySchema.optional(),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
  }),
  z.object({
    action: z.literal("fetchScheduleNotes"),
    orgId: z.guid(),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
    empId: z.guid().optional(),
  }),
  z.object({
    action: z.literal("fetchCorrections"),
    orgId: z.guid(),
    startDate: z.string().date(),
    endDate: z.string().date(),
    empId: z.guid().optional(),
  }),
  z.object({
    action: z.literal("fetchDayStaffingNeeds"),
    orgId: z.guid(),
    startDate: z.string().date(),
    endDate: z.string().date(),
  }),
  z.object({
    action: z.literal("addOpenShifts"),
    orgId: z.guid(),
    focusAreaId: z.number().int().positive(),
    date: z.string().date(),
    shiftId: z.number().int().positive(),
    jobId: z.number().int().positive(),
    base: z.number().int().min(0).max(200),
    // A page opened before it was sent has none.
    publishedBase: z.number().int().min(0).max(200).optional(),
    count: z.number().int().min(1).max(10),
  }),
  z.object({
    action: z.literal("removeAddedOpenShifts"),
    orgId: z.guid(),
    focusAreaId: z.number().int().positive(),
    date: z.string().date(),
    shiftId: z.number().int().positive(),
    jobId: z.number().int().positive(),
    count: z.number().int().min(1).max(10),
  }),
  z.object({
    action: z.literal("fetchMyCorrectedDates"),
    orgId: z.guid(),
    startDate: z.string().date(),
    endDate: z.string().date(),
  }),
  z.object({
    action: z.literal("fetchCalloffOpenShifts"),
    orgId: z.guid(),
    startDate: z.string().date(),
    endDate: z.string().date(),
    assignmentLabels: mapEntrySchema,
  }),
  z.object({
    action: z.literal("getScheduleLastViewed"),
    orgId: z.guid(),
  }),
  z.object({
    action: z.literal("updateScheduleLastViewed"),
    orgId: z.guid(),
  }),
  z.object({
    action: z.literal("correctShift"),
    orgId: z.guid(),
    employeeId: z.guid(),
    date: z.string().date(),
    input: scheduleCellStateSchema,
    expectedVersion: z.number().int().nonnegative().optional(),
    reason: z.string().trim().max(CORRECTION_REASON_MAX_LENGTH).optional(),
    echo: cellEchoSchema.optional(),
  }),
  upsertShiftCellSchema.extend({
    action: z.literal("upsertShift"),
    orgId: z.guid(),
    echo: cellEchoSchema.optional(),
  }),
  z.object({
    action: z.literal("upsertShifts"),
    orgId: z.guid(),
    shifts: z.array(upsertShiftCellSchema).min(1).max(UPSERT_SHIFTS_MAX),
    echo: cellEchoSchema,
  }),
  z.object({
    action: z.literal("importPreviousSchedule"),
    orgId: z.guid(),
    sourceStartDate: z.string().date(),
    sourceEndDate: z.string().date(),
    targetStartDate: z.string().date(),
    targetEndDate: z.string().date(),
    dryRun: z.boolean(),
  }),
  z.object({
    action: z.literal("deleteShift"),
    orgId: z.guid(),
    employeeId: z.guid(),
    date: z.string().date(),
    expectedVersion: z.number().int().nonnegative().optional(),
    echo: cellEchoSchema.optional(),
  }),
  z.object({
    action: z.literal("deleteShifts"),
    orgId: z.guid(),
    shifts: z.array(deleteShiftBatchItemSchema).min(1).max(50),
  }),
  z.object({
    action: z.literal("upsertShiftTimes"),
    orgId: z.guid(),
    employeeId: z.guid(),
    date: z.string().date(),
    customStartTime: z.string().nullable(),
    customEndTime: z.string().nullable(),
    expectedVersion: z.number().int().nonnegative().optional(),
    echo: cellEchoSchema.optional(),
  }),
  z.object({
    action: z.literal("moveShift"),
    orgId: z.guid(),
    sourceEmpId: z.guid(),
    sourceDate: z.string().date(),
    targetEmpId: z.guid(),
    targetDate: z.string().date(),
    input: scheduleCellStateSchema,
    dragMode: dragModeSchema.optional(),
    expectedVersion: z.number().int().nonnegative().optional(),
    targetExpectedVersion: z.number().int().nonnegative().optional(),
    targetWasEmpty: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("createShiftSeries"),
    orgId: z.guid(),
    employeeId: z.guid(),
    input: scheduleCellStateSchema,
    shiftLabel: z.string(),
    frequency: seriesFrequencySchema,
    daysOfWeek: z.array(z.number().int().min(0).max(6)).nullable(),
    startDate: z.string().date(),
    endDate: z.string().date().nullable(),
    maxOccurrences: z.number().int().positive().max(MAX_SERIES_OCCURRENCES).nullable(),
    keepExisting: z.boolean().optional(),
    originDate: z.string().date().optional(),
  }),
  z.object({
    action: z.literal("getShiftSeries"),
    orgId: z.guid(),
    seriesId: z.guid(),
  }),
  z.object({
    action: z.literal("rescheduleShiftSeries"),
    orgId: z.guid(),
    seriesId: z.guid(),
    frequency: seriesFrequencySchema,
    daysOfWeek: z.array(z.number().int().min(0).max(6)).nullable(),
    startDate: z.string().date(),
    endDate: z.string().date().nullable(),
    maxOccurrences: z.number().int().positive().max(MAX_SERIES_OCCURRENCES).nullable(),
    keepExisting: z.boolean(),
    resetOccurrences: z.boolean(),
  }),
  z.object({
    action: z.literal("updateSeriesAllShifts"),
    orgId: z.guid(),
    seriesId: z.guid(),
    input: scheduleCellStateSchema,
    fromDate: z.string().date().optional(),
    toDate: z.string().date().optional(),
    echoCell: z.object({ employeeId: z.guid(), date: z.string().date() }).optional(),
    echo: cellEchoSchema.optional(),
  }),
  z.object({
    action: z.literal("deleteShiftSeries"),
    orgId: z.guid(),
    seriesId: z.guid(),
    fromDate: z.string().date().optional(),
    toDate: z.string().date().optional(),
    echoCell: z.object({ employeeId: z.guid(), date: z.string().date() }).optional(),
    echo: cellEchoSchema.optional(),
  }),
  z.object({
    action: z.literal("applyRecurringSchedules"),
    orgId: z.guid(),
    startDate: z.string().date(),
    endDate: z.string().date(),
  }),
  z.object({
    action: z.literal("upsertScheduleNote"),
    orgId: z.guid(),
    employeeId: z.guid(),
    date: z.string().date(),
    indicatorTypeId: z.number().int(),
    focusAreaId: z.number().int(),
    shift: noteShiftSchema,
  }),
  z.object({
    action: z.literal("deleteScheduleNote"),
    orgId: z.guid(),
    employeeId: z.guid(),
    date: z.string().date(),
    indicatorTypeId: z.number().int(),
    focusAreaId: z.number().int(),
    shift: noteShiftSchema,
  }),
]);

const requestSchema = requestActionSchema.refine(
  (data) => {
    if (data.action !== "createShiftSeries" && data.action !== "rescheduleShiftSeries") return true;
    if (data.endDate === null) return true;
    const days = (Date.parse(data.endDate) - Date.parse(data.startDate)) / 86_400_000;
    // Allow the slowest supported cadence, one occurrence every two weeks.
    return days >= 0 && days <= MAX_SERIES_OCCURRENCES * 14;
  },
  { path: ["endDate"], message: "Series date range exceeds the supported limit" },
);

const MAX_RANGE_DAYS = 366;

class OptimisticLockConflictError extends Error {
  constructor(
    public readonly shiftId: string,
    public readonly expectedVersion: number,
    public readonly actualVersion?: number,
  ) {
    super("Optimistic lock failed");
  }
}

/**
 * True for 092's refusal of an absence beside a shift that covers no time, or
 * overlaps the time worked: an edit to put right, not a server fault.
 */
function isAbsenceTimesRefusal(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const message = (error as { message?: unknown }).message;
  return (
    typeof message === "string" &&
    (message.includes("The absence has to cover some of the shift's time") ||
      message.includes("An absence needs both a start and an end time"))
  );
}

/** 111 refuses a draft for a day before the organization's today. */
function isPastDayDraftRefusal(error: unknown): boolean {
  const message = error && typeof error === "object" && "message" in error ? error.message : null;
  return typeof message === "string" && message.includes("Past days are corrected, not drafted");
}

/** 159 refuses a shift key that is no longer on the day: someone changed it since. */
function isStaleShiftKeyRefusal(error: unknown): boolean {
  const message = error && typeof error === "object" && "message" in error ? error.message : null;
  return typeof message === "string" && message.includes("That shift isn't on this day");
}

/** 129 refuses a new shift without a job while the organization has them off. */
function isShiftWithoutJobRefusal(error: unknown): boolean {
  const message = error && typeof error === "object" && "message" in error ? error.message : null;
  return (
    typeof message === "string" &&
    message.includes("Shifts without a job are off for this organization")
  );
}

/** 130 refuses an archived job on a cell that doesn't already hold it. */
function isArchivedJobRefusal(error: unknown): boolean {
  const message = error && typeof error === "object" && "message" in error ? error.message : null;
  return typeof message === "string" && message.includes(ARCHIVED_JOB_REFUSAL);
}

type ScheduleServiceClient = Extract<
  Awaited<ReturnType<typeof requireOrgPermissions>>,
  { serviceClient: unknown }
>["serviceClient"];

/**
 * Jobs no new work may use: archived ones (130), and the default shift job
 * while the organization has shifts without a job turned off (Settings > Jobs, 129).
 */
async function fetchJobsTakingNoNewWork(
  serviceClient: ScheduleServiceClient,
  orgId: string,
): Promise<Set<number>> {
  const [orgResult, jobResult] = await Promise.all([
    serviceClient.from("organizations").select("default_shift_enabled").eq("id", orgId).single(),
    orgDb(serviceClient, orgId).query("jobs", (rows) => rows.select("id, system_key, archived_at")),
  ]);
  if (orgResult.error) throw orgResult.error;
  if (jobResult.error) throw jobResult.error;
  const shiftsWithoutJobOff = orgResult.data?.default_shift_enabled === false;
  return new Set(
    (
      (jobResult.data ?? []) as Array<{
        id: number;
        system_key: string | null;
        archived_at: string | null;
      }>
    )
      .filter(
        (job) =>
          job.archived_at != null ||
          (shiftsWithoutJobOff && job.system_key === DEFAULT_SHIFT_JOB_SYSTEM_KEY),
      )
      .map((job) => job.id),
  );
}

function assertDateRange(startDate?: string, endDate?: string): void {
  if (!startDate || !endDate) {
    return;
  }

  const diffMs = new Date(endDate).getTime() - new Date(startDate).getTime();
  if (diffMs > MAX_RANGE_DAYS * 86_400_000) {
    throw new Error(`Shift query range exceeds ${MAX_RANGE_DAYS} days`);
  }
}

function sortSegments(input: ScheduleCellInput["segments"]) {
  return [...input].sort((left, right) => left.position - right.position);
}

function normalizeScheduleInput(
  input: ScheduleCellInput,
  extra?: Partial<Pick<ScheduleCellInput, "seriesId" | "fromRecurring">>,
): ScheduleCellInput {
  const seriesId = extra?.seriesId ?? input.seriesId ?? null;
  const fromRecurring = extra?.fromRecurring ?? input.fromRecurring ?? false;

  if (input.kind === "deleted") {
    return {
      kind: "deleted",
      segments: [],
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId,
      fromRecurring,
    };
  }

  if (input.kind === "absence") {
    return {
      kind: "absence",
      segments: [],
      absenceTypeId: input.absenceTypeId ?? null,
      customStartTime: null,
      customEndTime: null,
      seriesId,
      fromRecurring,
    };
  }

  return {
    kind: "worked",
    segments: sortSegments(input.segments).map((segment, index) => ({
      shiftId: segment.shiftId,
      jobId: segment.jobId,
      position: index,
      isMentored: segment.isMentored ?? false,
      ...(segment.shiftKey ? { shiftKey: segment.shiftKey } : {}),
    })),
    // The absence for the rest of the day, such as D/Bereavement (item 45),
    // and the time it covers (item 50b), kept only beside an absence.
    absenceTypeId: input.absenceTypeId ?? null,
    customStartTime: input.customStartTime ?? null,
    customEndTime: input.customEndTime ?? null,
    absenceStartTime: input.absenceTypeId != null ? (input.absenceStartTime ?? null) : null,
    absenceEndTime: input.absenceTypeId != null ? (input.absenceEndTime ?? null) : null,
    seriesId,
    fromRecurring,
  };
}

const SERIES_REST_OF_DAY_ABSENCE_ERROR = "A repeating shift can't include an absence beside it.";

/** Repeating shifts don't take a worked shift plus an absence yet (item 45a). */
function seriesHasRestOfDayAbsence(input: ScheduleCellInput): boolean {
  return input.kind === "worked" && input.absenceTypeId != null;
}

function getScheduleCellStorage(input: ScheduleCellInput) {
  if (input.kind === "deleted") {
    return {
      shiftIds: [] as Array<number | null>,
      jobIds: [] as number[],
      isMentoredFlags: [] as boolean[],
      shiftKeys: [] as Array<string | null>,
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      absenceStartTime: null,
      absenceEndTime: null,
    };
  }

  if (input.kind === "absence") {
    return {
      shiftIds: [] as Array<number | null>,
      jobIds: [] as number[],
      isMentoredFlags: [] as boolean[],
      shiftKeys: [] as Array<string | null>,
      absenceTypeId: input.absenceTypeId ?? null,
      customStartTime: null,
      customEndTime: null,
      absenceStartTime: null,
      absenceEndTime: null,
    };
  }

  const orderedSegments = sortSegments(input.segments);
  return {
    shiftIds: orderedSegments.map((segment) => segment.shiftId),
    jobIds: orderedSegments.map((segment) => segment.jobId),
    isMentoredFlags: orderedSegments.map((segment) => segment.isMentored ?? false),
    shiftKeys: orderedSegments.map((segment) => segment.shiftKey ?? null),
    absenceTypeId: input.absenceTypeId ?? null,
    customStartTime: input.customStartTime ?? null,
    customEndTime: input.customEndTime ?? null,
    absenceStartTime: input.absenceStartTime ?? null,
    absenceEndTime: input.absenceEndTime ?? null,
  };
}

async function readCurrentScheduleCellVersion(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  employeeId: string,
  date: string,
): Promise<number | undefined> {
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("schedule_cells", (rows) => rows.select("version"))
    .eq("emp_id", employeeId)
    .eq("date", date)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return (data?.version as number | undefined) ?? undefined;
}

async function raiseOptimisticConflict(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  employeeId: string,
  date: string,
  expectedVersion: number,
): Promise<never> {
  throw new OptimisticLockConflictError(
    `${employeeId}:${date}`,
    expectedVersion,
    await readCurrentScheduleCellVersion(serviceClient, orgId, employeeId, date),
  );
}

async function writeShiftSnapshot(
  serviceClient: ScheduleServiceClient,
  input: {
    orgId: string;
    employeeId: string;
    date: string;
    state: ScheduleCellInput;
    expectedVersion?: number;
  },
): Promise<void> {
  if (input.state.kind === "deleted") {
    await deleteShiftSnapshot(serviceClient, input);
    return;
  }

  const state = normalizeScheduleInput(input.state);
  const {
    shiftIds,
    jobIds,
    isMentoredFlags,
    shiftKeys,
    absenceTypeId,
    customStartTime,
    customEndTime,
    absenceStartTime,
    absenceEndTime,
  } = getScheduleCellStorage(state);

  // The keyed save names which shift each one is, so an edit keeps its key.
  const { error } = await serviceClient.rpc("write_schedule_cell_snapshot_with_keys", {
    p_org_id: input.orgId,
    p_emp_id: input.employeeId,
    p_date: input.date,
    p_snapshot_kind: "draft",
    p_state_kind: state.kind,
    p_shift_ids: shiftIds,
    p_job_ids: jobIds,
    p_is_mentored_flags: isMentoredFlags,
    p_absence_type_id: absenceTypeId,
    p_custom_start_time: customStartTime,
    p_custom_end_time: customEndTime,
    p_absence_start_time: absenceStartTime,
    p_absence_end_time: absenceEndTime,
    p_series_id: state.seriesId ?? null,
    p_from_recurring: state.fromRecurring ?? false,
    p_expected_version: input.expectedVersion ?? null,
    p_shift_keys: shiftKeys.some((key) => key != null) ? shiftKeys : null,
  });

  if (error) {
    if (error.message?.includes("Optimistic lock failed")) {
      await raiseOptimisticConflict(
        serviceClient,
        input.orgId,
        input.employeeId,
        input.date,
        input.expectedVersion ?? 0,
      );
    }
    throw error;
  }
}

/** The nested select `fetchShifts` uses, so echoed cells map identically. */
const SCHEDULE_CELL_SELECT =
  "id, emp_id, date, org_id, version, series_id, from_recurring, created_by, updated_by, created_at, updated_at, snapshots:schedule_cell_snapshots(id, cell_id, org_id, snapshot_kind, state_kind, absence_type_id, custom_start_time, custom_end_time, absence_start_time, absence_end_time, created_at, updated_at, segments:schedule_cell_segments(id, snapshot_id, org_id, position, shift_id, job_id, is_mentored, shift_key, created_at, updated_at))";

type CellEcho = z.infer<typeof cellEchoSchema>;

/**
 * Reads back the cells a write just touched, in the exact shape `fetchShifts`
 * returns them.
 *
 * This is what lets a caller skip the refetch: it already knows which cells it
 * changed, so it merges these into its map and is done. A key mapping to `null`
 * means the cell no longer has content and should be dropped from the map —
 * the same thing a refetch would have conveyed by the key's absence.
 *
 * One indexed read of at most a handful of rows, versus the whole loaded window.
 */
async function readEchoedCells(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  cells: Array<{ employeeId: string; date: string }>,
  echo: CellEcho,
): Promise<Record<string, unknown | null>> {
  const wanted = new Set(cells.map((cell) => `${cell.employeeId}_${cell.date}`));
  const result: Record<string, unknown | null> = {};
  // Seed every requested key as null so a cell the write emptied is reported
  // as removed rather than silently omitted.
  for (const key of wanted) result[key] = null;

  // Every person on every date, which can pass one page's rows.
  const rows = await fetchAllRows<DbScheduleCell>((from, to) =>
    orgDb(serviceClient, orgId)
      .query("schedule_cells", (rows) => rows.select(SCHEDULE_CELL_SELECT))
      .in("emp_id", [...new Set(cells.map((cell) => cell.employeeId))])
      .in("date", [...new Set(cells.map((cell) => cell.date))])
      .order("id")
      .range(from, to),
  );

  const assignmentIdByPair = await fetchAssignmentIdByPairMap(serviceClient, orgId);
  const assignmentLabelMap = new Map<number, string>(echo.assignmentLabels);
  const absenceTypeMap = new Map<number, string>(echo.absenceTypeLabels ?? []);

  for (const row of rows) {
    const key = `${row.emp_id}_${row.date}`;
    // The two `.in(...)` filters are a cross product, so a multi-cell echo can
    // return pairs nobody asked for. Keep only the requested ones.
    if (!wanted.has(key)) continue;
    result[key] = mapNormalizedScheduleCellRowToScheduleEntry(row, {
      isScheduler: echo.isScheduler,
      assignmentLabelMap,
      assignmentIdByPair,
      absenceTypeMap,
    });
  }

  return result;
}

/**
 * Builds the write response, echoing changed cells when the caller asked for
 * them. A failure to read them back is non-fatal: the write already committed,
 * and a caller that gets no `cells` falls back to refetching.
 */
async function writeResponse(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  cells: Array<{ employeeId: string; date: string }>,
  echo: CellEcho | undefined,
): Promise<NextResponse> {
  if (!echo) return NextResponse.json({ success: true });

  try {
    const echoed = await readEchoedCells(serviceClient, orgId, cells, echo);
    return NextResponse.json({ success: true, cells: echoed });
  } catch (error) {
    logger.error({ error, orgId }, "Failed to echo changed schedule cells after write");
    return NextResponse.json({ success: true });
  }
}

async function deleteShiftSnapshot(
  serviceClient: ScheduleServiceClient,
  input: {
    orgId: string;
    employeeId: string;
    date: string;
    expectedVersion?: number;
  },
): Promise<void> {
  const { error } = await serviceClient.rpc("delete_schedule_cell_draft", {
    p_org_id: input.orgId,
    p_emp_id: input.employeeId,
    p_date: input.date,
    p_expected_version: input.expectedVersion ?? null,
  });

  if (error) {
    if (error.message?.includes("Optimistic lock failed")) {
      await raiseOptimisticConflict(
        serviceClient,
        input.orgId,
        input.employeeId,
        input.date,
        input.expectedVersion ?? 0,
      );
    }
    throw error;
  }
}

async function fetchScheduleCellSnapshotPayload(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  employeeId: string,
  date: string,
  snapshotKind: "draft" | "published",
) {
  const { data, error } = await serviceClient.rpc("get_schedule_cell_snapshot_payload", {
    p_org_id: orgId,
    p_emp_id: employeeId,
    p_date: date,
    p_snapshot_kind: snapshotKind,
  });
  if (error) {
    throw error;
  }
  const rows = (data ?? []) as Array<{
    version: number;
    focus_area_id: number | null;
    series_id: string | null;
    from_recurring: boolean;
    state_kind: "worked" | "absence" | "deleted";
    absence_type_id: number | null;
    shift_ids: Array<number | null>;
    job_ids: number[];
    is_mentored_flags: boolean[];
    custom_start_time: string | null;
    custom_end_time: string | null;
    absence_start_time?: string | null;
    absence_end_time?: string | null;
  }>;
  return rows[0] ?? null;
}

type SnapshotPayload = NonNullable<Awaited<ReturnType<typeof fetchScheduleCellSnapshotPayload>>>;

/** A stored snapshot as the shared cell state; null for an empty or deleted cell. */
function cellStateFromSnapshotPayload(payload: SnapshotPayload | null): ScheduleCellState | null {
  if (!payload || payload.state_kind === "deleted") return null;
  return {
    kind: payload.state_kind,
    segments: (payload.shift_ids ?? []).map((shiftId, position) => ({
      shiftId,
      jobId: payload.job_ids[position]!,
      position,
      isMentored: payload.is_mentored_flags?.[position] ?? false,
    })),
    focusAreaId: payload.focus_area_id,
    absenceTypeId: payload.absence_type_id,
    customStartTime: payload.custom_start_time ?? null,
    customEndTime: payload.custom_end_time ?? null,
    ...(payload.absence_start_time && payload.absence_end_time
      ? { absenceStartTime: payload.absence_start_time, absenceEndTime: payload.absence_end_time }
      : {}),
    seriesId: payload.series_id,
    fromRecurring: payload.from_recurring,
  };
}

/**
 * The cell as it stood before this save, its draft when it has one, else what
 * is published, so the activity log can show Before and After (item 46h). The
 * save's version check means a save that succeeds replaced exactly this.
 * Undefined when the read fails: the log then records the new state alone,
 * and the save goes ahead.
 */
async function readCellStateForAudit(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  employeeId: string,
  date: string,
): Promise<ScheduleCellState | null | undefined> {
  try {
    const [draft, published] = await Promise.all([
      fetchScheduleCellSnapshotPayload(serviceClient, orgId, employeeId, date, "draft"),
      fetchScheduleCellSnapshotPayload(serviceClient, orgId, employeeId, date, "published"),
    ]);
    return cellStateFromSnapshotPayload(draft ?? published);
  } catch (error) {
    logger.error({ error, orgId }, "Schedule audit before-state read failed");
    return undefined;
  }
}

const AUDIT_CELL_SELECT =
  "emp_id, date, version, focus_area_id, series_id, from_recurring, snapshots:schedule_cell_snapshots(snapshot_kind, state_kind, absence_type_id, custom_start_time, custom_end_time, absence_start_time, absence_end_time, segments:schedule_cell_segments(position, shift_id, job_id, is_mentored, shift_key))";

type AuditCellRow = {
  emp_id: string;
  date: string;
  version: number;
  focus_area_id: number | null;
  series_id: string | null;
  from_recurring: boolean;
  snapshots: Array<{
    snapshot_kind: "draft" | "published";
    state_kind: SnapshotPayload["state_kind"];
    absence_type_id: number | null;
    custom_start_time: string | null;
    custom_end_time: string | null;
    absence_start_time: string | null;
    absence_end_time: string | null;
    segments: Array<{
      position: number;
      shift_id: number | null;
      job_id: number;
      is_mentored: boolean;
    }>;
  }>;
};

/**
 * `readCellStateForAudit` for a whole batch in one paged query, keyed
 * `${employeeId}_${date}`, so a 50-cell paste reads its Before states once
 * rather than twice per cell (F-148). Undefined when the read fails.
 */
async function readCellStatesForAudit(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  cells: Array<{ employeeId: string; date: string }>,
): Promise<Map<string, ScheduleCellState | null> | undefined> {
  try {
    const states = new Map<string, ScheduleCellState | null>(
      cells.map((cell) => [`${cell.employeeId}_${cell.date}`, null]),
    );
    const employeeIds = [...new Set(cells.map((cell) => cell.employeeId))];
    const dates = [...new Set(cells.map((cell) => cell.date))];
    const rows = await fetchAllRows<AuditCellRow>((from, to) =>
      orgDb(serviceClient, orgId)
        .query("schedule_cells", (query) => query.select(AUDIT_CELL_SELECT))
        .in("emp_id", employeeIds)
        .in("date", dates)
        .order("emp_id", { ascending: true })
        .order("date", { ascending: true })
        .range(from, to),
    );
    for (const row of rows) {
      const key = `${row.emp_id}_${row.date}`;
      // The two `.in(...)` filters are a cross product; keep the cells asked for.
      if (!states.has(key)) continue;
      const snapshot =
        row.snapshots.find((candidate) => candidate.snapshot_kind === "draft") ??
        row.snapshots.find((candidate) => candidate.snapshot_kind === "published");
      if (!snapshot) continue;
      const segments = [...snapshot.segments].sort((a, b) => a.position - b.position);
      states.set(
        key,
        cellStateFromSnapshotPayload({
          version: row.version,
          focus_area_id: row.focus_area_id,
          series_id: row.series_id,
          from_recurring: row.from_recurring,
          state_kind: snapshot.state_kind,
          absence_type_id: snapshot.absence_type_id,
          shift_ids: segments.map((segment) => segment.shift_id),
          job_ids: segments.map((segment) => segment.job_id),
          is_mentored_flags: segments.map((segment) => segment.is_mentored),
          custom_start_time: snapshot.custom_start_time,
          custom_end_time: snapshot.custom_end_time,
          absence_start_time: snapshot.absence_start_time,
          absence_end_time: snapshot.absence_end_time,
        }),
      );
    }
    return states;
  } catch (error) {
    logger.error({ error, orgId }, "Schedule audit before-state batch read failed");
    return undefined;
  }
}

/** The published cell a correction replaces, for its activity-log row. */
async function readPublishedCellStateForAudit(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  employeeId: string,
  date: string,
): Promise<ScheduleCellState | null | undefined> {
  try {
    return cellStateFromSnapshotPayload(
      await fetchScheduleCellSnapshotPayload(serviceClient, orgId, employeeId, date, "published"),
    );
  } catch (error) {
    logger.error({ error, orgId }, "Schedule correction before-state read failed");
    return undefined;
  }
}

/** A refusal from correct_schedule_cell (110), worded for the person correcting. */
class CorrectionRefusedError extends Error {
  constructor(
    message: string,
    readonly status: 403 | 422,
  ) {
    super(message);
  }
}

const CORRECTION_REFUSAL_PREFIX = "Correction not allowed: ";

function correctionRefusal(error: { message?: string }): CorrectionRefusedError | null {
  const message = error.message ?? "";
  const index = message.indexOf(CORRECTION_REFUSAL_PREFIX);
  if (index < 0) return null;
  const why = message.slice(index + CORRECTION_REFUSAL_PREFIX.length).trim();
  const sentence = `${why.charAt(0).toUpperCase()}${why.slice(1)}.`;
  const forbidden = /Publish schedule|Super Admin|signed-in/.test(why);
  return new CorrectionRefusedError(sentence, forbidden ? 403 : 422);
}

/** Corrects one person's published past day (53a) through the caller's own client. */
async function correctShiftSnapshot(
  client: ScheduleServiceClient,
  input: {
    orgId: string;
    employeeId: string;
    date: string;
    state: ScheduleCellInput;
    expectedVersion?: number;
    reason?: string;
  },
): Promise<void> {
  const state = input.state.kind === "deleted" ? null : normalizeScheduleInput(input.state);
  const storage = state ? getScheduleCellStorage(state) : null;
  const { error } = await client.rpc("correct_schedule_cell", {
    p_org_id: input.orgId,
    p_emp_id: input.employeeId,
    p_date: input.date,
    p_state_kind: state?.kind ?? "deleted",
    p_shift_ids: storage?.shiftIds ?? [],
    p_job_ids: storage?.jobIds ?? [],
    p_is_mentored_flags: storage?.isMentoredFlags ?? [],
    p_absence_type_id: storage?.absenceTypeId ?? null,
    p_custom_start_time: storage?.customStartTime ?? null,
    p_custom_end_time: storage?.customEndTime ?? null,
    p_absence_start_time: storage?.absenceStartTime ?? null,
    p_absence_end_time: storage?.absenceEndTime ?? null,
    p_expected_version: input.expectedVersion ?? null,
    p_reason: input.reason || null,
  });
  if (!error) return;
  if (error.message?.includes("Optimistic lock failed")) {
    await raiseOptimisticConflict(
      client,
      input.orgId,
      input.employeeId,
      input.date,
      input.expectedVersion ?? 0,
    );
  }
  throw correctionRefusal(error) ?? error;
}

/**
 * An indicator describes a shift, so a cell has to be carrying one before it
 * can be tagged. A draft shift counts: schedulers tag while they build.
 */
async function cellHasWorkedShift(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  employeeId: string,
  date: string,
): Promise<boolean> {
  const [draftPayload, publishedPayload] = await Promise.all([
    fetchScheduleCellSnapshotPayload(serviceClient, orgId, employeeId, date, "draft"),
    fetchScheduleCellSnapshotPayload(serviceClient, orgId, employeeId, date, "published"),
  ]);
  // A draft supersedes the published cell, including a draft that clears it.
  return draftPayload
    ? draftPayload.state_kind === "worked"
    : publishedPayload?.state_kind === "worked";
}

/** 063's trigger refuses a note naming a shift its cell does not have. */
const NOTE_SHIFT_MISSING = "23514";

interface NoteShiftFilter<Q> {
  eq(column: string, value: unknown): Q;
  is(column: string, value: null): Q;
}

/** Narrows a note query to one shift's notes. */
function matchNoteShift<Q extends NoteShiftFilter<Q>>(
  query: Q,
  shift: { shiftId: number | null; jobId: number },
): Q {
  const byJob = query.eq("job_id", shift.jobId);
  return shift.shiftId == null ? byJob.is("shift_id", null) : byJob.eq("shift_id", shift.shiftId);
}

interface NoteKey {
  orgId: string;
  employeeId: string;
  date: string;
  indicatorTypeId: number;
  focusAreaId: number;
  shift: { shiftId: number | null; jobId: number };
}

/**
 * The note's stored status decides what a save or delete does. The client's
 * own idea of it is never trusted (F-214): claiming a published note was a
 * draft would delete it outright, and claiming draft_deleted would publish a
 * new note without a publish.
 */
async function readNoteStatus(
  client: SupabaseClient,
  note: NoteKey,
): Promise<z.infer<typeof noteStatusSchema> | null> {
  const byJob = orgDb(client, note.orgId)
    .query("schedule_notes", (rows) => rows.select("status"))
    .eq("emp_id", note.employeeId)
    .eq("date", note.date)
    .eq("indicator_type_id", note.indicatorTypeId)
    .eq("focus_area_id", note.focusAreaId)
    .eq("job_id", note.shift.jobId);
  const query =
    note.shift.shiftId == null
      ? byJob.is("shift_id", null)
      : byJob.eq("shift_id", note.shift.shiftId);
  const { data, error } = await query.maybeSingle<{
    status: z.infer<typeof noteStatusSchema>;
  }>();
  if (error) {
    throw error;
  }
  return data?.status ?? null;
}

/**
 * Notes cannot outlive the shift they describe, so removing or relocating a
 * cell's shift takes its notes with it. This follows the rule a single note
 * delete uses: a draft row disappears outright, while a published one becomes
 * draft_deleted so the next publish finalises it and discarding drafts
 * restores it. schedule_notes has no foreign key to the cell, so nothing in
 * the database does this for us.
 */
async function clearScheduleNotesForCells(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  actorId: string,
  cells: Array<{ employeeId: string; date: string }>,
): Promise<void> {
  await Promise.all(
    cells.map(async ({ employeeId, date }) => {
      const { error: draftError } = await orgDb(serviceClient, orgId)
        .query("schedule_notes", (rows) => rows.delete())
        .eq("emp_id", employeeId)
        .eq("date", date)
        .eq("status", "draft");
      if (draftError) {
        throw draftError;
      }

      const { error: publishedError } = await orgDb(serviceClient, orgId)
        .query("schedule_notes", (rows) =>
          rows.update({ status: "draft_deleted", updated_by: actorId }),
        )
        .eq("emp_id", employeeId)
        .eq("date", date)
        .eq("status", "published");
      if (publishedError) {
        throw publishedError;
      }
    }),
  );
}

/** The hours a day's draft holds, or its published hours with no draft. */
function draftTimeRanges(
  cell: DbScheduleCell,
  timeRangesOf: (work: CellWork) => TimeRange[],
): TimeRange[] {
  const snapshots = cell.snapshots ?? [];
  const snapshot =
    snapshots.find((candidate) => candidate.snapshot_kind === "draft") ??
    snapshots.find((candidate) => candidate.snapshot_kind === "published");
  if (snapshot?.state_kind !== "worked") return [];
  return timeRangesOf({
    kind: "worked",
    segments: [...(snapshot.segments ?? [])]
      .sort((left, right) => left.position - right.position)
      .map((segment) => ({ shiftId: segment.shift_id, jobId: segment.job_id })),
    customStartTime: snapshot.custom_start_time,
    customEndTime: snapshot.custom_end_time,
  });
}

function cellBlocksRecurringFill(cell: DbScheduleCell): boolean {
  const snapshots = cell.snapshots ?? [];
  // Any draft blocks the fill, including an explicit delete — a manager who
  // cleared a day shouldn't have it silently resurrected by a later apply.
  const hasDraft = snapshots.some((snapshot) => snapshot.snapshot_kind === "draft");
  if (hasDraft) {
    return true;
  }

  return snapshots.some((snapshot) => snapshot.snapshot_kind === "published");
}

/**
 * A database refusal of a cell's save that the person can act on, worded for
 * them. Null for anything else, which stays a server fault.
 */
function cellWriteRefusal(error: unknown): {
  error: string;
  code:
    | "PAST_DAY"
    | "ABSENCE_TIMES"
    | "SHIFT_OVERLAP"
    | "SHIFT_WITHOUT_JOB_OFF"
    | "ARCHIVED_JOB"
    | "SHIFT_CHANGED";
  status: 409 | 422;
} | null {
  if (isStaleShiftKeyRefusal(error)) {
    return { error: changedElsewhereMessage("this day"), code: "SHIFT_CHANGED", status: 409 };
  }
  if (isArchivedJobRefusal(error)) {
    return { error: ARCHIVED_JOB_MESSAGE, code: "ARCHIVED_JOB", status: 422 };
  }
  if (isShiftWithoutJobRefusal(error)) {
    return {
      error:
        "Shifts without a job are turned off. Choose a job, or allow them in Settings under Jobs.",
      code: "SHIFT_WITHOUT_JOB_OFF",
      status: 422,
    };
  }
  if (isPastDayDraftRefusal(error)) {
    return {
      error: "This day has passed. Open it to correct it instead.",
      code: "PAST_DAY",
      status: 422,
    };
  }
  if (isAbsenceTimesRefusal(error)) {
    return {
      error: "The absence has to cover some of the shift's time, apart from the time worked.",
      code: "ABSENCE_TIMES",
      status: 422,
    };
  }
  if (isOverlapConflictError(error)) {
    return {
      error:
        "These shift times overlap. Adjust the times, or turn off Block overlapping shifts in Settings under Schedule Rules.",
      code: "SHIFT_OVERLAP",
      // Not 409: the grid reads that as someone else's edit.
      status: 422,
    };
  }
  return null;
}

type ScheduleWriteAuth = Pick<
  Extract<Awaited<ReturnType<typeof requireOrgPermissions>>, { serviceClient: unknown }>,
  "userClient" | "serviceClient" | "actor"
>;

/** The repeat is saved by now, so a count that fails is left out rather than reported as an error. */
async function countSeriesDaysAway(
  serviceClient: ScheduleServiceClient,
  orgId: string,
  seriesId: string,
): Promise<number> {
  const { data, error } = await serviceClient.rpc("shift_series_days_away", {
    p_org_id: orgId,
    p_series_id: seriesId,
  });
  if (error) logger.error({ error, orgId, seriesId }, "Failed to count a repeat's skipped days");
  return typeof data === "number" ? data : 0;
}

/**
 * Saves one cell's draft: the before-read for the activity log, the versioned
 * write, an optional note clear and one audit row. Shared by `upsertShift` and
 * `upsertShifts` so a batch saves each cell exactly as a single save does.
 */
async function upsertShiftCell(
  auth: ScheduleWriteAuth,
  orgId: string,
  cell: z.infer<typeof upsertShiftCellSchema>,
  prefetched?: { before: ScheduleCellState | null | undefined },
): Promise<void> {
  const before = prefetched
    ? prefetched.before
    : await readCellStateForAudit(auth.serviceClient, orgId, cell.employeeId, cell.date);
  await writeShiftSnapshot(auth.userClient, {
    orgId,
    employeeId: cell.employeeId,
    date: cell.date,
    state: cell.input,
    // The database reads -1 as "expected an empty day"; a new cell is version 0.
    expectedVersion: cell.expectedVersion ?? (cell.expectEmpty ? -1 : undefined),
  });
  if (cell.clearNotes) {
    await clearScheduleNotesForCells(auth.serviceClient, orgId, auth.actor.id, [
      { employeeId: cell.employeeId, date: cell.date },
    ]);
  }
  logScheduleAudit(auth.serviceClient, {
    orgId,
    actorId: auth.actor.id,
    actorEmail: auth.actor.email ?? null,
    action: cell.expectedVersion !== undefined ? "shift.updated" : "shift.created",
    resourceType: "shift",
    resourceId: `${cell.employeeId}:${cell.date}`,
    details: { input: cell.input, before },
  });
}

/** How one cell of an `upsertShifts` batch failed, reported in place of failing the request. */
function batchCellFailure(
  error: unknown,
  orgId: string,
):
  | { status: "conflict"; actualVersion?: number }
  | { status: "error"; error: string; code?: string } {
  if (error instanceof OptimisticLockConflictError) {
    return { status: "conflict", actualVersion: error.actualVersion };
  }
  const refusal = cellWriteRefusal(error);
  if (refusal) return { status: "error", error: refusal.error, code: refusal.code };
  logger.error({ error, orgId }, "A schedule cell in a batch save failed");
  return { status: "error", error: "Couldn't save this shift." };
}

type RecurringTemplateRow = DbRecurringShift & {
  employee: {
    status: EmployeeStatus;
    archived_at: string | null;
    away_until: string | null;
    planned_status: "away" | "removed" | "suspended" | "active" | null;
    planned_from: string | null;
    planned_until: string | null;
    first_day: string | null;
  } | null;
};

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const data = parsed.data;

  // Redirect body.orgId to the sandbox if the caller is in sandbox
  // mode, so every downstream `.eq("org_id", data.orgId)` targets the
  // sandbox rather than the unrefreshed-JWT-derived real org.
  // Captured so the switch arms below authorize against the caller this block
  // already verified. requireOrgPermissions otherwise re-runs getUser(), which
  // is a network round trip to Supabase Auth, not a cookie read.
  let actor: User | undefined;
  {
    const auth = await requireAuthenticatedUser(req);
    if (!("response" in auth)) {
      actor = auth.user;
      const refusal = await refuseRunawayUse("schedule-manage", auth.user.id);
      if (refusal) return refusal;
      redirectBodyOrgIds(data, await resolveEffectiveOrgId(req, auth.user.id, data.orgId));
    }
  }

  try {
    switch (data.action) {
      case "fetchShifts": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canViewSchedule,
          { actor },
        );
        if ("response" in auth) {
          return auth.response;
        }

        assertDateRange(data.startDate, data.endDate);
        // Draft visibility is the session's to decide, not the request body's.
        // `isScheduler` arrives from the client, so honouring it let any member
        // of the org read the unpublished schedule just by asking for it.
        const isScheduler = auth.permissions.canEditShifts;
        const assignmentLabelMap = new Map<number, string>(data.assignmentLabels);
        const absenceTypeMap = new Map<number, string>(data.absenceTypeLabels ?? []);
        const [assignmentIdByPair, hiddenStaffIds, absenceMask] = await Promise.all([
          fetchAssignmentIdByPairMap(auth.serviceClient, data.orgId),
          fetchHiddenStaffIds(auth),
          resolveAbsenceNameMask(auth.serviceClient, data.orgId, {
            showAbsenceNames: auth.scheduleVisibility.showAbsenceNames,
            userId: auth.actor.id,
          }),
        ]);

        const buildPage = (from: number, to: number) => {
          let query = orgDb(auth.serviceClient, data.orgId).query("schedule_cells", (rows) =>
            rows.select(
              "id, emp_id, date, org_id, version, series_id, from_recurring, created_by, updated_by, created_at, updated_at, snapshots:schedule_cell_snapshots(id, cell_id, org_id, snapshot_kind, state_kind, absence_type_id, custom_start_time, custom_end_time, absence_start_time, absence_end_time, created_at, updated_at, segments:schedule_cell_segments(id, snapshot_id, org_id, position, shift_id, job_id, is_mentored, shift_key, created_at, updated_at))",
            ),
          );
          if (data.startDate) {
            query = query.gte("date", data.startDate);
          }
          if (data.endDate) {
            query = query.lte("date", data.endDate);
          }
          // Filters the embedded snapshots, not the cells: a viewer's drafts
          // are never read rather than read and redacted.
          if (!isScheduler) {
            query = query.eq("snapshots.snapshot_kind", "published");
          }
          return query
            .order("date", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to);
        };
        // A single unpaged query here would silently truncate at PostgREST's
        // max_rows cap (200 OK, rows just missing) once an org/date window
        // has more schedule_cells than the configured limit.
        const rows = await fetchAllRows<DbScheduleCell>(buildPage);

        const shifts: Record<string, unknown> = {};
        for (const row of rows) {
          if (hiddenStaffIds.has(row.emp_id)) continue;
          const entry = mapNormalizedScheduleCellRowToScheduleEntry(
            maskCellRowAbsences(absenceMask, row),
            {
              isScheduler,
              assignmentLabelMap,
              assignmentIdByPair,
              absenceTypeMap,
            },
          );
          if (entry) {
            shifts[`${row.emp_id}_${row.date}`] = isScheduler ? entry : redactDraftForViewer(entry);
          }
        }

        return NextResponse.json({ shifts });
      }

      case "fetchCorrections": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditShifts,
          { actor },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const buildCorrectionsPage = (from: number, to: number) => {
          let query = orgDb(auth.serviceClient, data.orgId)
            .query("schedule_cell_corrections", (rows) =>
              rows.select("id, emp_id, date, reason, corrected_by, corrected_at, before, after"),
            )
            .gte("date", data.startDate)
            .lte("date", data.endDate);
          if (data.empId) query = query.eq("emp_id", data.empId);
          return query
            .order("corrected_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to);
        };
        const rows = await fetchAllRows<{
          id: string;
          emp_id: string;
          date: string;
          reason: string | null;
          corrected_by: string | null;
          corrected_at: string;
          before: SnapshotPayload | null;
          after: SnapshotPayload | null;
        }>(buildCorrectionsPage);
        // Oldest first, so each day keeps its latest correction, and its
        // Before is the day as published before anyone corrected it.
        const latest = new Map<string, (typeof rows)[number]>();
        const firstBefore = new Map<string, SnapshotPayload | null>();
        for (const row of rows) {
          const key = `${row.emp_id}_${row.date}`;
          if (!firstBefore.has(key)) firstBefore.set(key, row.before);
          latest.set(key, row);
        }

        return NextResponse.json({
          corrections: [...latest.entries()].map(([key, row]) => ({
            empId: row.emp_id,
            date: row.date,
            reason: row.reason,
            correctedBy: row.corrected_by,
            correctedAt: row.corrected_at,
            before: cellStateFromSnapshotPayload(firstBefore.get(key) ?? null),
            after: cellStateFromSnapshotPayload(row.after),
          })),
        });
      }

      // Added open shifts (item 64b). The database gives editors the draft count
      // and everyone else only what was published (161), so these read and
      // write as the caller rather than the service role.
      case "fetchDayStaffingNeeds": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canViewSchedule,
          { actor },
        );
        if ("response" in auth) {
          return auth.response;
        }
        // Asked as the service role, the database answers as it does an editor.
        const client = auth.viewing ? auth.serviceClient : auth.userClient;
        const rows = await fetchAllRows<DbDayStaffingNeed>((from, to) =>
          client
            .rpc("day_staffing_needs_in_range", {
              p_org_id: data.orgId,
              p_start_date: data.startDate,
              p_end_date: data.endDate,
            })
            .range(from, to),
        );
        const seen =
          auth.viewing && !auth.permissions.canEditShifts
            ? rows.map((row) => ({ ...row, draft_needed: null }))
            : rows;
        return NextResponse.json({ needs: seen.map(dayStaffingNeedFromRow) });
      }

      case "addOpenShifts":
      case "removeAddedOpenShifts": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditShifts,
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }
        const adding = data.action === "addOpenShifts";
        const target = {
          p_org_id: data.orgId,
          p_focus_area_id: data.focusAreaId,
          p_date: data.date,
          p_shift_id: data.shiftId,
          p_job_id: data.jobId,
          p_count: data.count,
        };
        const { data: needed, error } = adding
          ? await auth.userClient.rpc("add_open_shifts", {
              ...target,
              p_base: data.base,
              p_published_base: data.publishedBase ?? null,
            })
          : await auth.userClient.rpc("remove_added_open_shifts", target);
        if (error) {
          // 22023: a count, day or shift and job it refuses; P0002: nothing to remove.
          if (error.code === "22023" || error.code === "P0002") {
            return NextResponse.json({ error: error.message }, { status: 400 });
          }
          if (error.code === "42501") {
            return NextResponse.json({ error: API_ERRORS.FORBIDDEN }, { status: 403 });
          }
          throw error;
        }
        const names = await openShiftNames(auth.serviceClient, data);
        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: adding ? "open_shifts.added" : "open_shifts.removed",
          resourceType: "schedule",
          resourceId: `${data.focusAreaId}:${data.shiftId}:${data.jobId}:${data.date}`,
          details: { count: data.count, needed, ...names },
        });
        return NextResponse.json({ needed });
      }

      case "fetchMyCorrectedDates": {
        // Staff see which of their own days were corrected (item 61a), and
        // nothing else: no reason, no corrector, no one else's days. The
        // employee comes from the session, never from the request.
        assertDateRange(data.startDate, data.endDate);
        const auth = await requireOrgPermissions(req, data.orgId, () => true, { actor });
        if ("response" in auth) {
          return auth.response;
        }
        const { data: employee, error: employeeError } = await orgDb(auth.serviceClient, auth.orgId)
          .query("employees", (rows) => rows.select("id"))
          .eq("user_id", auth.actor.id)
          .maybeSingle();
        if (employeeError) throw employeeError;
        if (!employee) return NextResponse.json({ dates: [] });
        const { data: rows, error } = await orgDb(auth.serviceClient, auth.orgId)
          .query("schedule_cell_corrections", (table) => table.select("date"))
          .eq("emp_id", (employee as { id: string }).id)
          .gte("date", data.startDate)
          .lte("date", data.endDate);
        if (error) throw error;
        const dates = [
          ...new Set(((rows ?? []) as Array<{ date: string }>).map((row) => row.date)),
        ].sort();
        return NextResponse.json({ dates });
      }

      case "fetchScheduleNotes": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canViewSchedule,
          { actor },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const buildNotesPage = (from: number, to: number) => {
          let query = orgDb(auth.serviceClient, data.orgId).query("schedule_notes", (rows) =>
            rows.select(
              "id, org_id, emp_id, date, indicator_type_id, focus_area_id, shift_id, job_id, status, created_by, updated_by, created_at, updated_at",
            ),
          );
          if (data.startDate) {
            query = query.gte("date", data.startDate);
          }
          if (data.endDate) {
            query = query.lte("date", data.endDate);
          }
          if (data.empId) {
            query = query.eq("emp_id", data.empId);
          }
          return query
            .order("date", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to);
        };
        const noteRows = await fetchAllRows<DbScheduleNote>(buildNotesPage);
        // The service client reads past the row policy; the shared rule keeps
        // drafts from viewers, as it does for the mobile API.
        const visibleRows = scheduleNotesForViewer(
          noteRows,
          canSeeDraftScheduleNotes(auth.permissions),
        );

        return NextResponse.json({
          notes: visibleRows.map((row) => ({
            id: row.id,
            orgId: row.org_id,
            empId: row.emp_id,
            date: row.date,
            indicatorTypeId: row.indicator_type_id,
            focusAreaId: row.focus_area_id,
            shiftId: row.shift_id,
            jobId: row.job_id,
            status: row.status,
            createdBy: row.created_by,
            updatedBy: row.updated_by,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          })),
        });
      }

      case "fetchCalloffOpenShifts": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canViewSchedule,
          { actor },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const { data: rows, error } = await orgDb(auth.serviceClient, data.orgId)
          .query("shift_requests", (rows) =>
            rows.select(
              `*, requester:employees!shift_requests_requester_emp_id_fkey(first_name, last_name, focus_area_ids)`,
            ),
          )
          .eq("type", "pickup")
          .eq("status", "open")
          .gt("expires_at", new Date().toISOString())
          .not("parent_request_id", "is", null)
          .gte("requester_shift_date", data.startDate)
          .lte("requester_shift_date", data.endDate);
        if (error) {
          throw error;
        }

        const assignmentLabelMap = new Map<number, string>(data.assignmentLabels);
        const [assignmentIdByPair, hiddenStaffIds] = await Promise.all([
          fetchAssignmentIdByPairMap(auth.serviceClient, data.orgId),
          fetchHiddenStaffIds(auth),
        ]);

        const openShifts = withoutHiddenRequests(
          (rows ?? []) as Array<
            Record<string, unknown> & { requester_emp_id: string; target_emp_id: string | null }
          >,
          hiddenStaffIds,
        )
          .map((row): GridOpenShift | null => {
            const requester = row.requester as {
              first_name: string;
              last_name: string;
              focus_area_ids: number[];
            } | null;
            const mapped: DbShiftRequest = {
              id: row.id as string,
              org_id: row.org_id as string,
              type: row.type as ShiftRequestType,
              status: row.status as ShiftRequestStatus,
              requester_emp_id: row.requester_emp_id as string,
              requester_shift_date: row.requester_shift_date as string,
              requester_state: row.requester_state as ScheduleCellInput,
              target_emp_id: (row.target_emp_id as string | null) ?? null,
              target_shift_date: (row.target_shift_date as string | null) ?? null,
              target_state: (row.target_state as ScheduleCellInput | null | undefined) ?? null,
              absence_type_id: (row.absence_type_id as number | null) ?? null,
              parent_request_id: (row.parent_request_id as string | null) ?? null,
              admin_user_id: (row.admin_user_id as string | null) ?? null,
              admin_note: (row.admin_note as string | null) ?? null,
              expires_at: row.expires_at as string,
              resolved_at: (row.resolved_at as string | null) ?? null,
              created_at: row.created_at as string,
              updated_at: row.updated_at as string,
              requester_first_name: requester?.first_name,
              requester_last_name: requester?.last_name,
              target_first_name: null,
              target_last_name: null,
            };
            const request = rowToShiftRequest(
              mapped,
              assignmentLabelMap,
              undefined,
              assignmentIdByPair,
            );
            const resolvedFocusAreaId =
              request.requesterFocusAreaId ?? requester?.focus_area_ids?.[0];
            if (resolvedFocusAreaId == null) {
              return null;
            }
            return {
              id: request.id,
              source: "calloff",
              date: request.requesterShiftDate,
              focusAreaId: resolvedFocusAreaId,
              shiftIds: request.requesterShiftIds,
              jobIds: request.requesterJobIds,
              assignmentIds: request.requesterAssignmentDefinitionIds,
              assignmentLabel: request.requesterShiftLabel,
              customStartTime: request.requesterCustomStartTime,
              customEndTime: request.requesterCustomEndTime,
              calledOffBy: request.requesterName || undefined,
              parentRequestId: request.parentRequestId ?? undefined,
              requestId: request.id,
              needed: 1,
            } satisfies GridOpenShift;
          })
          .filter((item): item is GridOpenShift => item != null);

        return NextResponse.json({ openShifts });
      }

      case "getScheduleLastViewed": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canViewSchedule,
          { actor },
        );
        if ("response" in auth) {
          return auth.response;
        }

        if (auth.viewing) return NextResponse.json({ lastViewed: null });
        const { data: value, error } = await auth.userClient.rpc("get_schedule_last_viewed", {
          p_org_id: data.orgId,
        });
        if (error) {
          throw error;
        }

        return NextResponse.json({ lastViewed: (value as string | null) ?? null });
      }

      case "updateScheduleLastViewed": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canViewSchedule,
          { actor },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const { error } = await auth.userClient.rpc("update_schedule_last_viewed", {
          p_org_id: data.orgId,
        });
        if (error) {
          throw error;
        }
        return NextResponse.json({ success: true });
      }

      case "correctShift": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            (permissions.canEditShifts && permissions.canPublishSchedule),
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }
        const before = await readPublishedCellStateForAudit(
          auth.serviceClient,
          data.orgId,
          data.employeeId,
          data.date,
        );
        await correctShiftSnapshot(auth.userClient, {
          orgId: data.orgId,
          employeeId: data.employeeId,
          date: data.date,
          state: data.input,
          expectedVersion: data.expectedVersion,
          reason: data.reason,
        });
        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "shift.corrected",
          resourceType: "shift",
          resourceId: `${data.employeeId}:${data.date}`,
          details: { input: data.input, before, reason: data.reason || null },
        });
        return writeResponse(
          auth.serviceClient,
          data.orgId,
          [{ employeeId: data.employeeId, date: data.date }],
          data.echo,
        );
      }

      case "upsertShift": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditShifts,
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        await upsertShiftCell(auth, data.orgId, data);
        return writeResponse(
          auth.serviceClient,
          data.orgId,
          [{ employeeId: data.employeeId, date: data.date }],
          data.echo,
        );
      }

      case "upsertShifts": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditShifts,
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        // Each cell stands alone: one refused cell must not undo the others,
        // so every outcome is reported rather than the first failure thrown.
        const befores = await readCellStatesForAudit(auth.serviceClient, data.orgId, data.shifts);
        const outcomes = await saveCellsInTurn(
          data.shifts,
          async (cell): Promise<ReturnType<typeof batchCellFailure> | { status: "saved" }> => {
            await upsertShiftCell(auth, data.orgId, cell, {
              before: befores?.get(`${cell.employeeId}_${cell.date}`),
            });
            return { status: "saved" };
          },
          (error) => batchCellFailure(error, data.orgId),
        );

        // Saved cells come back as stored; a conflicted one as the server now holds it.
        const readBack = data.shifts.filter((_cell, index) => outcomes[index]!.status !== "error");
        let rows: Record<string, unknown | null> | null = null;
        if (readBack.length > 0) {
          try {
            rows = await readEchoedCells(auth.serviceClient, data.orgId, readBack, data.echo);
          } catch (error) {
            logger.error({ error, orgId: data.orgId }, "Failed to read back saved schedule cells");
          }
        }

        const results = data.shifts.map((cell, index) => {
          const outcome = outcomes[index]!;
          const where = { employeeId: cell.employeeId, date: cell.date };
          if (outcome.status === "error" || !rows) return { ...where, ...outcome };
          return { ...where, ...outcome, cell: rows[`${cell.employeeId}_${cell.date}`] ?? null };
        });
        return NextResponse.json({ success: true, results });
      }

      case "importPreviousSchedule": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditShifts,
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        assertDateRange(data.sourceStartDate, data.sourceEndDate);
        assertDateRange(data.targetStartDate, data.targetEndDate);

        const { data: rows, error } = await auth.userClient.rpc(
          "import_previous_schedule_outcomes",
          {
            p_org_id: data.orgId,
            p_source_start: data.sourceStartDate,
            p_source_end: data.sourceEndDate,
            p_target_start: data.targetStartDate,
            p_target_end: data.targetEndDate,
            p_dry_run: data.dryRun,
          },
        );
        if (error) {
          throw error;
        }

        const outcomes = (
          (rows ?? []) as Array<{
            emp_id: string;
            source_date: string;
            target_date: string;
            outcome: string;
            reason: string | null;
          }>
        ).map((row) => ({
          employeeId: row.emp_id,
          sourceDate: row.source_date,
          targetDate: row.target_date,
          outcome: row.outcome,
          reason: row.reason,
        }));

        const importedCount = outcomes.filter((row) => row.outcome === "imported").length;
        if (!data.dryRun && importedCount > 0) {
          logScheduleAudit(auth.serviceClient, {
            orgId: data.orgId,
            actorId: auth.actor.id,
            actorEmail: auth.actor.email ?? null,
            action: "schedule.imported",
            resourceType: "schedule",
            resourceId: null,
            details: {
              sourceStartDate: data.sourceStartDate,
              sourceEndDate: data.sourceEndDate,
              startDate: data.targetStartDate,
              endDate: data.targetEndDate,
              importedCount,
            },
          });
        }

        return NextResponse.json({ success: true, outcomes });
      }

      case "deleteShift": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditShifts,
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const before = await readCellStateForAudit(
          auth.serviceClient,
          data.orgId,
          data.employeeId,
          data.date,
        );
        await deleteShiftSnapshot(auth.userClient, {
          orgId: data.orgId,
          employeeId: data.employeeId,
          date: data.date,
          expectedVersion: data.expectedVersion,
        });
        await clearScheduleNotesForCells(auth.serviceClient, data.orgId, auth.actor.id, [
          { employeeId: data.employeeId, date: data.date },
        ]);
        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "shift.deleted",
          resourceType: "shift",
          resourceId: `${data.employeeId}:${data.date}`,
          details: { before },
        });
        return writeResponse(
          auth.serviceClient,
          data.orgId,
          [{ employeeId: data.employeeId, date: data.date }],
          data.echo,
        );
      }

      case "deleteShifts": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditShifts,
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        // Every delete is attempted, a few at a time, and the first failure is
        // what surfaces; either way the client sees an error and refetches.
        const failures = await saveCellsInTurn(
          data.shifts,
          async (shift): Promise<unknown> => {
            const before = await readCellStateForAudit(
              auth.serviceClient,
              data.orgId,
              shift.employeeId,
              shift.date,
            );
            await deleteShiftSnapshot(auth.userClient, {
              orgId: data.orgId,
              employeeId: shift.employeeId,
              date: shift.date,
              expectedVersion: shift.expectedVersion,
            });
            await clearScheduleNotesForCells(auth.serviceClient, data.orgId, auth.actor.id, [
              { employeeId: shift.employeeId, date: shift.date },
            ]);
            logScheduleAudit(auth.serviceClient, {
              orgId: data.orgId,
              actorId: auth.actor.id,
              actorEmail: auth.actor.email ?? null,
              action: "shift.deleted",
              resourceType: "shift",
              resourceId: `${shift.employeeId}:${shift.date}`,
              details: { before },
            });
            return null;
          },
          (error) => error ?? new Error("Delete failed"),
        );
        const failure = failures.find((error) => error != null);
        if (failure) throw failure;
        return NextResponse.json({ success: true, count: data.shifts.length });
      }

      case "upsertShiftTimes": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditShifts,
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        // Two independent reads of the same cell — nothing in the published
        // lookup depends on the draft one, so they go together rather than as
        // two serial round trips.
        const [draftPayload, publishedPayload] = await Promise.all([
          fetchScheduleCellSnapshotPayload(
            auth.serviceClient,
            data.orgId,
            data.employeeId,
            data.date,
            "draft",
          ),
          fetchScheduleCellSnapshotPayload(
            auth.serviceClient,
            data.orgId,
            data.employeeId,
            data.date,
            "published",
          ),
        ]);
        const sourcePayload =
          draftPayload?.state_kind === "worked"
            ? draftPayload
            : publishedPayload?.state_kind === "worked"
              ? publishedPayload
              : null;
        const timesBefore = cellStateFromSnapshotPayload(draftPayload ?? publishedPayload);
        if (!sourcePayload) {
          return NextResponse.json(
            { error: "Add a shift before changing its times." },
            { status: 400 },
          );
        }

        const { error } = await auth.userClient.rpc("write_schedule_cell_snapshot", {
          p_org_id: data.orgId,
          p_emp_id: data.employeeId,
          p_date: data.date,
          p_snapshot_kind: "draft",
          p_state_kind: "worked",
          p_shift_ids: sourcePayload.shift_ids ?? [],
          p_job_ids: sourcePayload.job_ids ?? [],
          p_is_mentored_flags: sourcePayload.is_mentored_flags ?? [],
          // A worked cell's rest-of-day absence (item 45) survives a time edit.
          // Its times are left for the server to fill from the new end (50b):
          // kept as they were, they would overlap a later Worked until.
          p_absence_type_id: sourcePayload.absence_type_id ?? null,
          p_custom_start_time: data.customStartTime,
          p_custom_end_time: data.customEndTime,
          p_series_id: sourcePayload.series_id ?? null,
          p_from_recurring: sourcePayload.from_recurring ?? false,
          p_focus_area_id: sourcePayload.focus_area_id ?? null,
          p_expected_version: data.expectedVersion ?? sourcePayload.version ?? 0,
        });
        if (error) {
          if (error.message?.includes("Optimistic lock failed")) {
            await raiseOptimisticConflict(
              auth.serviceClient,
              data.orgId,
              data.employeeId,
              data.date,
              data.expectedVersion ?? sourcePayload.version ?? 0,
            );
          }
          throw error;
        }

        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "shift.updated",
          resourceType: "shift",
          resourceId: `${data.employeeId}:${data.date}`,
          details: {
            customStartTime: data.customStartTime,
            customEndTime: data.customEndTime,
            before: timesBefore,
            input: timesBefore
              ? {
                  ...timesBefore,
                  customStartTime: data.customStartTime,
                  customEndTime: data.customEndTime,
                }
              : null,
          },
        });
        return writeResponse(
          auth.serviceClient,
          data.orgId,
          [{ employeeId: data.employeeId, date: data.date }],
          data.echo,
        );
      }

      case "moveShift": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditShifts,
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const state = normalizeScheduleInput(data.input);
        const {
          shiftIds,
          jobIds,
          isMentoredFlags,
          absenceTypeId,
          customStartTime,
          customEndTime,
          absenceStartTime,
          absenceEndTime,
        } = getScheduleCellStorage(state);
        const [before, targetBefore] = await Promise.all([
          readCellStateForAudit(auth.serviceClient, data.orgId, data.sourceEmpId, data.sourceDate),
          readCellStateForAudit(auth.serviceClient, data.orgId, data.targetEmpId, data.targetDate),
        ]);
        const { error } = await auth.userClient.rpc("move_shift", {
          p_org_id: data.orgId,
          p_source_emp_id: data.sourceEmpId,
          p_source_date: data.sourceDate,
          p_target_emp_id: data.targetEmpId,
          p_target_date: data.targetDate,
          p_kind: state.kind,
          p_shift_ids: shiftIds,
          p_job_ids: jobIds,
          p_is_mentored_flags: isMentoredFlags,
          p_absence_type_id: absenceTypeId,
          p_custom_start_time: customStartTime,
          p_custom_end_time: customEndTime,
          p_absence_start_time: absenceStartTime,
          p_absence_end_time: absenceEndTime,
          p_drag_mode: data.dragMode ?? "move",
          p_expected_version: data.expectedVersion ?? null,
          p_target_expected_version: data.targetExpectedVersion ?? null,
          p_target_was_empty: data.targetWasEmpty ?? false,
        });
        if (error) {
          if (error.message?.includes("Optimistic lock failed")) {
            throw new OptimisticLockConflictError(
              `${data.sourceEmpId}:${data.sourceDate}`,
              data.expectedVersion ?? 0,
            );
          }
          throw error;
        }

        // Indicators describe the shift that was sitting in a cell, so they
        // never travel with it and never outlive it. The target is always
        // cleared: whatever it holds now, it is not the shift its old notes
        // described, and the arriving shift brings none of its own. The source
        // is cleared only when the shift actually leaves it, which a copy does
        // not do. A swap is a move onto an occupied target, so both ends clear.
        // move_shift itself never touches schedule_notes.
        await clearScheduleNotesForCells(auth.serviceClient, data.orgId, auth.actor.id, [
          ...(data.dragMode === "copy"
            ? []
            : [{ employeeId: data.sourceEmpId, date: data.sourceDate }]),
          { employeeId: data.targetEmpId, date: data.targetDate },
        ]);

        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "shift.moved",
          resourceType: "shift",
          resourceId: `${data.sourceEmpId}:${data.sourceDate}`,
          details: {
            targetEmpId: data.targetEmpId,
            targetDate: data.targetDate,
            dragMode: data.dragMode ?? "move",
            before,
            targetBefore,
            input: state,
          },
        });
        return NextResponse.json({ success: true });
      }

      case "createShiftSeries": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            (permissions.canEditShifts && permissions.canManageShiftSeries),
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const requestedId = crypto.randomUUID();
        const now = new Date().toISOString();
        const normalizedInput = normalizeScheduleInput(data.input, {
          seriesId: requestedId,
          fromRecurring: false,
        });

        if (normalizedInput.kind === "absence" && (normalizedInput.absenceTypeId ?? null) == null) {
          return NextResponse.json(
            { error: "Shift series requires an absence type" },
            { status: 400 },
          );
        }
        if (normalizedInput.kind === "worked" && normalizedInput.segments.length === 0) {
          return NextResponse.json(
            { error: "A repeating shift needs at least one shift." },
            { status: 400 },
          );
        }
        if (seriesHasRestOfDayAbsence(normalizedInput)) {
          return NextResponse.json({ error: SERIES_REST_OF_DAY_ABSENCE_ERROR }, { status: 400 });
        }

        const { data: createdSeriesId, error } = await auth.userClient.rpc("create_shift_series", {
          p_series_id: requestedId,
          p_emp_id: data.employeeId,
          p_org_id: data.orgId,
          p_state: normalizedInput,
          p_frequency: data.frequency,
          p_days_of_week: data.daysOfWeek,
          p_start_date: data.startDate,
          p_end_date: data.endDate,
          p_max_occurrences: data.maxOccurrences,
          p_keep_existing: data.keepExisting ?? false,
          p_origin_date: data.originDate ?? null,
        });
        if (error) {
          throw error;
        }

        const id = typeof createdSeriesId === "string" ? createdSeriesId : requestedId;
        const seriesInput = {
          ...normalizedInput,
          seriesId: id,
        };

        const series: ShiftSeries = {
          id,
          empId: data.employeeId,
          orgId: data.orgId,
          state: seriesInput,
          presentation: null,
          input: seriesInput,
          absenceTypeId:
            seriesInput.kind === "absence" ? (seriesInput.absenceTypeId ?? null) : null,
          shiftLabel: data.shiftLabel,
          frequency: data.frequency as SeriesFrequency,
          daysOfWeek: data.daysOfWeek,
          startDate: data.startDate,
          endDate: data.endDate,
          maxOccurrences: data.maxOccurrences,
          createdAt: now,
          updatedAt: now,
        };

        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "shift_series.created",
          resourceType: "shift_series",
          resourceId: id,
          details: {
            empId: data.employeeId,
            frequency: data.frequency,
            startDate: data.startDate,
            endDate: data.endDate,
            keepExisting: data.keepExisting ?? false,
          },
        });

        return NextResponse.json({
          series,
          daysAway: await countSeriesDaysAway(auth.serviceClient, data.orgId, id),
        });
      }

      case "getShiftSeries": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            (permissions.canEditShifts && permissions.canManageShiftSeries),
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const { data: row, error } = await orgDb(auth.serviceClient, data.orgId)
          .query("shift_series", (rows) =>
            rows.select(
              "id, frequency, days_of_week, start_date, end_date, max_occurrences, state",
            ),
          )
          .eq("id", data.seriesId)
          .is("archived_at", null)
          .maybeSingle();
        if (error) {
          throw error;
        }
        if (!row) {
          return NextResponse.json({ error: "Repeating series not found" }, { status: 404 });
        }

        const occurrences = await fetchAllRows<{
          date: string;
          snapshots: Array<SeriesSnapshotLike & { snapshot_kind: string }> | null;
        }>((from, to) =>
          orgDb(auth.serviceClient, data.orgId)
            .query("schedule_cells", (rows) =>
              rows.select(
                "date, snapshots:schedule_cell_snapshots(snapshot_kind, state_kind, absence_type_id, custom_start_time, custom_end_time, segments:schedule_cell_segments(position, shift_id, job_id, is_mentored, shift_key))",
              ),
            )
            .eq("series_id", data.seriesId)
            .order("date", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        );

        const series: ShiftSeriesPattern = {
          id: row.id,
          frequency: row.frequency as SeriesFrequency,
          daysOfWeek: row.days_of_week,
          startDate: row.start_date,
          endDate: row.end_date,
          maxOccurrences: row.max_occurrences,
          occurrenceDates: occurrences.map((cell) => cell.date),
          // What an editor sees in each cell: its draft, else its published state.
          changedDates: occurrences
            .filter((cell) => {
              const snapshots = cell.snapshots ?? [];
              const current =
                snapshots.find((snapshot) => snapshot.snapshot_kind === "draft") ??
                snapshots.find((snapshot) => snapshot.snapshot_kind === "published");
              return current != null && seriesDayDiffers(row.state as SeriesStateLike, current);
            })
            .map((cell) => cell.date),
          state: row.state as ScheduleCellState,
        };
        return NextResponse.json({ series });
      }

      case "rescheduleShiftSeries": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            (permissions.canEditShifts && permissions.canManageShiftSeries),
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const { data: removed, error } = await auth.userClient.rpc("reschedule_shift_series", {
          p_series_id: data.seriesId,
          p_org_id: data.orgId,
          p_frequency: data.frequency,
          p_days_of_week: data.daysOfWeek,
          p_start_date: data.startDate,
          p_end_date: data.endDate,
          p_max_occurrences: data.maxOccurrences,
          p_keep_existing: data.keepExisting,
          p_reset_occurrences: data.resetOccurrences,
        });
        if (error) {
          throw error;
        }

        const removedCells = (
          (removed ?? []) as Array<{
            removed_emp_id: string;
            removed_date: string;
          }>
        ).map((cell) => ({ employeeId: cell.removed_emp_id, date: cell.removed_date }));
        await clearScheduleNotesForCells(
          auth.serviceClient,
          data.orgId,
          auth.actor.id,
          removedCells,
        );

        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "shift_series.updated",
          resourceType: "shift_series",
          resourceId: data.seriesId,
          details: {
            frequency: data.frequency,
            daysOfWeek: data.daysOfWeek,
            startDate: data.startDate,
            endDate: data.endDate,
            maxOccurrences: data.maxOccurrences,
            keepExisting: data.keepExisting,
            resetOccurrences: data.resetOccurrences,
            shiftsRemoved: removedCells.length,
          },
        });
        return NextResponse.json({
          removedCount: removedCells.length,
          daysAway: await countSeriesDaysAway(auth.serviceClient, data.orgId, data.seriesId),
        });
      }

      case "updateSeriesAllShifts": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            (permissions.canEditShifts && permissions.canManageShiftSeries),
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const normalizedInput = normalizeScheduleInput(data.input, {
          seriesId: data.seriesId,
          fromRecurring: false,
        });
        if (normalizedInput.kind === "worked" && normalizedInput.segments.length === 0) {
          return NextResponse.json(
            { error: "A repeating shift needs at least one shift." },
            { status: 400 },
          );
        }
        if (seriesHasRestOfDayAbsence(normalizedInput)) {
          return NextResponse.json({ error: SERIES_REST_OF_DAY_ABSENCE_ERROR }, { status: 400 });
        }

        const { error } = await auth.userClient.rpc("update_series_all_shifts", {
          p_series_id: data.seriesId,
          p_org_id: data.orgId,
          p_state: normalizedInput,
          p_from_date: data.fromDate ?? null,
          p_to_date: data.toDate ?? null,
        });
        if (error) {
          throw error;
        }

        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "shift_series.updated",
          resourceType: "shift_series",
          resourceId: data.seriesId,
          details: { input: normalizedInput, fromDate: data.fromDate, toDate: data.toDate },
        });
        return writeResponse(
          auth.serviceClient,
          data.orgId,
          data.echoCell ? [data.echoCell] : [],
          data.echoCell ? data.echo : undefined,
        );
      }

      case "deleteShiftSeries": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            (permissions.canEditShifts && permissions.canManageShiftSeries),
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        // Read the series' cells before the RPC removes the rows that identify
        // them, so their notes can be cleared afterwards. delete_shift_series
        // returns only a count, and the echo covers a single cell. Paged: an
        // unpaged read stops at max_rows, which applies to the service role
        // too, and would leave notes on every cell past it.
        const seriesCells = await fetchAllRows<{ emp_id: string; date: string }>((from, to) =>
          orgDb(auth.serviceClient, data.orgId)
            .query("schedule_cells", (rows) => rows.select("emp_id, date"))
            .eq("series_id", data.seriesId)
            .gte("date", data.fromDate ?? "0001-01-01")
            .lte("date", data.toDate ?? "9999-12-31")
            .order("date", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        );

        const { data: deletedCount, error } = await auth.userClient.rpc("delete_shift_series", {
          p_series_id: data.seriesId,
          p_org_id: data.orgId,
          p_from_date: data.fromDate ?? null,
          p_to_date: data.toDate ?? null,
        });
        if (error) {
          throw error;
        }

        await clearScheduleNotesForCells(
          auth.serviceClient,
          data.orgId,
          auth.actor.id,
          seriesCells.map((cell) => ({
            employeeId: cell.emp_id,
            date: cell.date,
          })),
        );

        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "shift_series.archived",
          resourceType: "shift_series",
          resourceId: data.seriesId,
          details: {
            shiftsAffected: Number(deletedCount ?? 0),
            fromDate: data.fromDate,
            toDate: data.toDate,
          },
        });
        const seriesEcho =
          data.echoCell && data.echo
            ? await readEchoedCells(
                auth.serviceClient,
                data.orgId,
                [data.echoCell],
                data.echo,
              ).catch((error) => {
                logger.error(
                  { error, orgId: data.orgId },
                  "Failed to echo cell after series delete",
                );
                return null;
              })
            : null;
        return NextResponse.json({
          deletedCount: Number(deletedCount ?? 0),
          ...(seriesEcho ? { cells: seriesEcho } : {}),
        });
      }

      case "applyRecurringSchedules": {
        // Series and recurring applies write grid cells, so they need Schedule
        // edit as well as their own key. The toolbar already requires both;
        // without this the API alone let a recurring-only admin fill the grid.
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            (permissions.canEditShifts && permissions.canApplyRecurringSchedule),
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        assertDateRange(data.startDate, data.endDate);
        const buildExistingCellsPage = (from: number, to: number) =>
          orgDb(auth.serviceClient, data.orgId)
            .query("schedule_cells", (rows) =>
              rows.select(
                "id, emp_id, date, org_id, version, series_id, from_recurring, created_by, updated_by, created_at, updated_at, snapshots:schedule_cell_snapshots(id, cell_id, org_id, snapshot_kind, state_kind, absence_type_id, custom_start_time, custom_end_time, absence_start_time, absence_end_time, created_at, updated_at, segments:schedule_cell_segments(id, snapshot_id, org_id, position, shift_id, job_id, is_mentored, shift_key, created_at, updated_at))",
              ),
            )
            // A day either side, for an overnight shift that would overlap.
            .gte("date", addDaysToIsoDate(data.startDate, -1))
            .lte("date", addDaysToIsoDate(data.endDate, 1))
            .order("date", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to);

        const [recurringRows, cells, { todayKey, timeZone }, jobsTakingNoNewWork] =
          await Promise.all([
            // Unpaged, people past the row cap would be skipped without a word (F-308).
            // emp_id is a many-to-one foreign key, so the embed is one row, not the
            // array the generated types infer.
            fetchAllRows<RecurringTemplateRow>(
              (from, to) =>
                orgDb(auth.serviceClient, data.orgId)
                  .query("recurring_shifts", (rows) =>
                    rows.select(
                      `${RECURRING_SHIFT_COLS}, employee:employees(status, archived_at, away_until, planned_status, planned_from, planned_until, first_day)`,
                    ),
                  )
                  .is("archived_at", null)
                  .lte("effective_from", data.endDate)
                  .or(`effective_until.is.null,effective_until.gte.${data.startDate}`)
                  .order("id", { ascending: true })
                  .range(from, to) as unknown as PromiseLike<
                  PagedQueryResult<RecurringTemplateRow>
                >,
            ),
            // A single unpaged query here would silently truncate at PostgREST's
            // max_rows cap, causing already-scheduled cells to be treated as
            // empty and overwritten by the recurring fill below.
            fetchAllRows<DbScheduleCell>(buildExistingCellsPage),
            fetchOrgClock(auth.serviceClient, data.orgId),
            fetchJobsTakingNoNewWork(auth.serviceClient, data.orgId),
          ]);
        // The database refuses to schedule someone who has left, or someone
        // Away before their return date, so one such template would otherwise
        // fail the whole apply part way.
        const activeTemplates = recurringRows.filter(
          (row) =>
            row.employee &&
            isSchedulableOn(
              {
                status: row.employee.status,
                archivedAt: row.employee.archived_at,
                awayUntil: row.employee.away_until,
                firstDay: row.employee.first_day,
              },
              data.endDate,
            ),
        );
        // Away until a date (51e) or planned away (51g1): each day is asked.
        const schedulableStateByEmp = new Map(
          activeTemplates.map((row) => [
            row.emp_id,
            {
              status: row.employee?.status ?? "active",
              archivedAt: row.employee?.archived_at ?? null,
              awayUntil: row.employee?.away_until ?? null,
              plannedStatus: row.employee?.planned_status ?? null,
              plannedFrom: row.employee?.planned_from ?? null,
              plannedUntil: row.employee?.planned_until ?? null,
              firstDay: row.employee?.first_day ?? null,
            },
          ]),
        );

        const templatesByEmpAndDay = new Map<string, DbRecurringShift>();
        for (const row of activeTemplates) {
          const key = `${row.emp_id}_${row.day_of_week}`;
          const current = templatesByEmpAndDay.get(key);
          if (!current || row.effective_from > current.effective_from) {
            templatesByEmpAndDay.set(key, row);
          }
        }

        const cellsByKey = new Map<string, DbScheduleCell>();
        for (const cell of cells) {
          cellsByKey.set(`${cell.emp_id}_${cell.date}`, cell);
        }

        const absenceTypeIds = Array.from(
          new Set(
            activeTemplates
              .map((row) =>
                row.state.kind === "absence" ? (row.state.absenceTypeId ?? null) : null,
              )
              .filter((id): id is number => id != null),
          ),
        );
        const { data: absenceRows, error: absenceError } = absenceTypeIds.length
          ? await orgDb(auth.serviceClient, auth.orgId)
              .query("absence_types", (rows) => rows.select("id, name"))
              .in("id", absenceTypeIds)
          : { data: [], error: null };
        if (absenceError) {
          throw absenceError;
        }
        const absenceTypeLabelMap = new Map(
          ((absenceRows ?? []) as Array<{ id: number; name: string }>).map((row) => [
            row.id,
            row.name,
          ]),
        );
        const { assignmentIdByPair, assignmentLabelMap, timeRangesOf } =
          await fetchAssignmentIdAndLabelMaps(auth.serviceClient, data.orgId);

        const generated: Array<{
          empId: string;
          date: string;
          label: string;
          absenceTypeId?: number;
        }> = [];
        const skipped: Array<{ empId: string; date: string }> = [];
        // Days someone scheduled while this ran: theirs stays.
        const occupied: Array<{ empId: string; date: string }> = [];

        const started: Array<{ empId: string; date: string }> = [];
        const now = new Date();
        const filledRanges = new Map<string, TimeRange[]>();
        const rangesOn = (empId: string, dateKey: string): TimeRange[] => {
          const key = `${empId}_${dateKey}`;
          const cell = cellsByKey.get(key);
          return filledRanges.get(key) ?? (cell ? draftTimeRanges(cell, timeRangesOf) : []);
        };

        const writeJobs: Array<() => Promise<void>> = [];

        for (const { dateKey, dayOfWeek } of iterateDateRange(
          new Date(`${data.startDate}T00:00:00`),
          new Date(`${data.endDate}T00:00:00`),
        )) {
          // The database refuses a draft before the organization's today, and
          // writes go in batches, so one past day would part-apply the fill.
          if (isPastDateKey(dateKey, todayKey)) {
            continue;
          }
          for (const template of templatesByEmpAndDay.values()) {
            if (template.day_of_week !== dayOfWeek) {
              continue;
            }
            if (template.effective_from > dateKey) {
              continue;
            }
            if (template.effective_until && template.effective_until < dateKey) {
              continue;
            }
            const schedulableState = schedulableStateByEmp.get(template.emp_id);
            if (schedulableState && !isSchedulableOn(schedulableState, dateKey)) {
              continue;
            }

            const cellKey = `${template.emp_id}_${dateKey}`;
            const existingCell = cellsByKey.get(cellKey);
            if (existingCell && cellBlocksRecurringFill(existingCell)) {
              continue;
            }
            // An archived job, or a shift without a job while they're off, takes
            // no new work; 129 and 130 would refuse it.
            if (
              template.state.kind === "worked" &&
              template.state.segments.some((segment) => jobsTakingNoNewWork.has(segment.jobId))
            ) {
              continue;
            }

            const normalizedInput = normalizeScheduleInput(template.state, {
              seriesId: template.state.seriesId ?? null,
              fromRecurring: true,
            });

            if (normalizedInput.kind === "worked") {
              const day = { empId: template.emp_id, date: dateKey };
              const timeRanges = timeRangesOf(normalizedInput);
              if (hasShiftStartedAtTimeRanges({ shiftDate: dateKey, timeRanges, now, timeZone })) {
                started.push(day);
                continue;
              }
              const beside = {
                prev: rangesOn(template.emp_id, addDaysToIsoDate(dateKey, -1)),
                next: rangesOn(template.emp_id, addDaysToIsoDate(dateKey, 1)),
              };
              if (checkCrossDateOverlaps(timeRanges, beside).length > 0) {
                skipped.push(day);
                continue;
              }
              filledRanges.set(cellKey, timeRanges);
            }

            writeJobs.push(async () => {
              try {
                await writeShiftSnapshot(auth.userClient, {
                  orgId: data.orgId,
                  employeeId: template.emp_id,
                  date: dateKey,
                  state: normalizedInput,
                  expectedVersion: existingCell?.version ?? -1,
                });
              } catch (error) {
                // A double shift's own times can overlap: that day is skipped,
                // not the rest of the fill.
                if (isOverlapConflictError(error)) {
                  skipped.push({ empId: template.emp_id, date: dateKey });
                  return;
                }
                if (error instanceof OptimisticLockConflictError) {
                  occupied.push({ empId: template.emp_id, date: dateKey });
                  return;
                }
                throw error;
              }

              if (normalizedInput.kind === "absence") {
                const absenceTypeId = normalizedInput.absenceTypeId ?? null;
                if (absenceTypeId != null) {
                  generated.push({
                    empId: template.emp_id,
                    date: dateKey,
                    label: absenceTypeLabelMap.get(absenceTypeId) ?? "?",
                    absenceTypeId,
                  });
                }
              } else if (normalizedInput.kind === "worked") {
                const assignmentIds = normalizedInput.segments
                  .map(
                    (segment) =>
                      assignmentIdByPair.get(`${segment.shiftId ?? "null"}:${segment.jobId}`) ??
                      null,
                  )
                  .filter((value): value is number => value != null);
                generated.push({
                  empId: template.emp_id,
                  date: dateKey,
                  label: assignmentIds.map((id) => assignmentLabelMap.get(id) ?? "?").join("/"),
                });
              }
            });
          }
        }

        // Independent per (employee, date) cell — write in bounded concurrent
        // batches instead of one round trip at a time, which serialized what
        // can be hundreds of writes for a large org or date range.
        const WRITE_CONCURRENCY = 8;
        for (let i = 0; i < writeJobs.length; i += WRITE_CONCURRENCY) {
          await Promise.all(writeJobs.slice(i, i + WRITE_CONCURRENCY).map((job) => job()));
        }

        if (generated.length > 0) {
          logScheduleAudit(auth.serviceClient, {
            orgId: data.orgId,
            actorId: auth.actor.id,
            actorEmail: auth.actor.email ?? null,
            action: "recurring_schedule.applied",
            resourceType: "schedule",
            resourceId: null,
            details: {
              startDate: data.startDate,
              endDate: data.endDate,
              generatedCount: generated.length,
            },
          });
        }

        return NextResponse.json({ generated, skipped, occupied, started });
      }

      case "upsertScheduleNote": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditNotes,
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        if (
          !(await cellHasWorkedShift(auth.serviceClient, data.orgId, data.employeeId, data.date))
        ) {
          return NextResponse.json(
            { error: "Add a shift to this day before adding a schedule note." },
            { status: 400 },
          );
        }

        const existingStatus = await readNoteStatus(auth.serviceClient, data);
        // One staff can already see stays seen.
        const status =
          existingStatus === "draft_deleted" || existingStatus === "published"
            ? "published"
            : "draft";
        const { error } = await orgDb(auth.serviceClient, auth.orgId).upsert(
          "schedule_notes",
          {
            emp_id: data.employeeId,
            date: data.date,
            indicator_type_id: data.indicatorTypeId,
            focus_area_id: data.focusAreaId,
            shift_id: data.shift.shiftId,
            job_id: data.shift.jobId,
            status,
            // The service client has no auth.uid() for the audit trigger to
            // stamp, so the author is named here; 065 keeps an existing
            // note's creator on update.
            created_by: auth.actor.id,
            updated_by: auth.actor.id,
          },
          { onConflict: "emp_id,date,indicator_type_id,focus_area_id,shift_id,job_id" },
        );
        if (error?.code === NOTE_SHIFT_MISSING) {
          return NextResponse.json(
            { error: "That shift is no longer in this cell. Reopen it and try again." },
            { status: 400 },
          );
        }
        if (error) {
          throw error;
        }

        // Staged until the schedule publishes, so nobody is told yet.
        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "schedule_note.upserted",
          resourceType: "schedule_note",
          resourceId: `${data.employeeId}_${data.date}`,
          details: {
            indicatorTypeId: data.indicatorTypeId,
            focusAreaId: data.focusAreaId,
            shift: data.shift,
            status,
          },
        });

        return NextResponse.json({ success: true });
      }

      case "deleteScheduleNote": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canEditNotes,
          { actor, gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const existingStatus = await readNoteStatus(auth.serviceClient, data);
        if (existingStatus === null || existingStatus === "draft_deleted") {
          return NextResponse.json({ success: true });
        }

        if (existingStatus === "draft") {
          const { error } = await matchNoteShift(
            orgDb(auth.serviceClient, data.orgId)
              .query("schedule_notes", (rows) => rows.delete())
              .eq("emp_id", data.employeeId)
              .eq("date", data.date)
              .eq("indicator_type_id", data.indicatorTypeId)
              .eq("focus_area_id", data.focusAreaId),
            data.shift,
          );
          if (error) {
            throw error;
          }
        } else {
          const { error } = await matchNoteShift(
            orgDb(auth.serviceClient, data.orgId)
              .query("schedule_notes", (rows) =>
                rows.update({ status: "draft_deleted", updated_by: auth.actor.id }),
              )
              .eq("emp_id", data.employeeId)
              .eq("date", data.date)
              .eq("indicator_type_id", data.indicatorTypeId)
              .eq("focus_area_id", data.focusAreaId),
            data.shift,
          );
          if (error) {
            throw error;
          }
        }

        logScheduleAudit(auth.serviceClient, {
          orgId: data.orgId,
          actorId: auth.actor.id,
          actorEmail: auth.actor.email ?? null,
          action: "schedule_note.deleted",
          resourceType: "schedule_note",
          resourceId: `${data.employeeId}_${data.date}`,
          details: {
            indicatorTypeId: data.indicatorTypeId,
            focusAreaId: data.focusAreaId,
            existingStatus,
          },
        });

        return NextResponse.json({ success: true });
      }
    }
  } catch (error) {
    const refusal = cellWriteRefusal(error);
    if (refusal) {
      return NextResponse.json(
        { error: refusal.error, code: refusal.code },
        { status: refusal.status },
      );
    }

    if (error instanceof CorrectionRefusedError) {
      return NextResponse.json(
        { error: error.message, code: "CORRECTION_REFUSED" },
        { status: error.status },
      );
    }

    if (error instanceof OptimisticLockConflictError) {
      return NextResponse.json(
        {
          error: changedElsewhereMessage("the schedule"),
          code: "OPTIMISTIC_LOCK",
          shiftId: error.shiftId,
          expectedVersion: error.expectedVersion,
          actualVersion: error.actualVersion,
        },
        { status: 409 },
      );
    }

    return apiErrorResponse(error, "Couldn't update the schedule. Try again.");
  }
}
