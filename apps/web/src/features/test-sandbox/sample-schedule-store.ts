import type { CoverageRuleConfig } from "@dubgrid/domain";
import { getIsoDateInTimeZone, resolveDayOffAbsenceType } from "@dubgrid/schedule-core";
import type { DbCoverageRequirement, DbEmployee } from "@dubgrid/db-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rowToCoverageRequirement, rowToEmployee } from "@/lib/db/mappers";
import { orgDb } from "@/lib/db/org-db";
import { COVERAGE_REQ_COLS, EMPLOYEE_COLS } from "@/lib/db/shared";
import { fetchAbsenceTypes, fetchAssignmentContext } from "@/lib/server/schedule-context";
import {
  buildSampleSchedule,
  type SampleAbsence,
  type SampleSchedule,
  type SampleShift,
} from "./sample-schedule";

const INSERT_CHUNK = 500;

interface SampleScheduleTarget {
  sandboxOrgId: string;
  ownerUserId: string;
  /** Who the sample reads as published by. */
  publishedBy: string;
  timeZone: string;
  defaultShiftEnabled: boolean;
  coverageRuleConfig: CoverageRuleConfig;
}

/** Fills a sandbox just cloned with its sample schedule, published, and its waiting requests. */
export async function addSampleSchedule(
  svc: SupabaseClient,
  target: SampleScheduleTarget,
): Promise<void> {
  const db = orgDb(svc, target.sandboxOrgId);
  const [context, absenceTypes, employees, requirements] = await Promise.all([
    fetchAssignmentContext(svc, target.sandboxOrgId),
    fetchAbsenceTypes(svc, target.sandboxOrgId),
    db
      .query("employees", (rows) => rows.select(EMPLOYEE_COLS))
      .order("last_name")
      .order("first_name")
      .order("id"),
    db.query("coverage_requirements", (rows) => rows.select(COVERAGE_REQ_COLS)).order("id"),
  ]);
  if (employees.error) throw employees.error;
  if (requirements.error) throw requirements.error;

  const sample = buildSampleSchedule({
    todayKey: getIsoDateInTimeZone(new Date(), target.timeZone),
    ownerUserId: target.ownerUserId,
    people: ((employees.data ?? []) as unknown as DbEmployee[]).map(rowToEmployee),
    assignments: context.assignments,
    shiftCategories: context.shiftCategories,
    jobs: context.jobs,
    requirements: ((requirements.data ?? []) as unknown as DbCoverageRequirement[])
      .map(rowToCoverageRequirement)
      .map((requirement) => ({
        ...requirement,
        jobId: requirement.jobId ?? 0,
        preferredShiftId: requirement.preferredShiftId ?? null,
      })),
    absenceTypes,
    dayOffAbsenceTypeId:
      resolveDayOffAbsenceType(target.coverageRuleConfig, absenceTypes)?.absenceType.id ?? null,
    defaultShiftEnabled: target.defaultShiftEnabled,
  });

  await insertAll(
    svc,
    "coverage_requirements",
    sample.addedRequirements.map((requirement) => ({
      org_id: target.sandboxOrgId,
      focus_area_id: requirement.focusAreaId,
      job_id: requirement.jobId,
      preferred_shift_id: requirement.preferredShiftId,
      day_of_week: requirement.dayOfWeek,
      min_staff: requirement.minStaff,
    })),
  );
  if (sample.shifts.length === 0) return;
  await publishSample(svc, target, sample);
  await addPickup(svc, target.sandboxOrgId, sample.pickup);
  await addSwap(svc, target.sandboxOrgId, sample.swap);
}

/**
 * Writes the rows a publish leaves behind. Not `publish_schedule`: it needs an
 * owner who may publish, and it leaves days before today alone.
 */
async function publishSample(
  svc: SupabaseClient,
  target: SampleScheduleTarget,
  sample: SampleSchedule,
): Promise<void> {
  const orgId = target.sandboxOrgId;
  const newRow = () => ({ cellId: crypto.randomUUID(), snapshotId: crypto.randomUUID() });
  const shifts = sample.shifts.map((shift) => {
    const shiftKey = crypto.randomUUID();
    return {
      ...newRow(),
      ...shift,
      absenceTypeId: null,
      shiftKey,
      state: workedState(shift, shiftKey),
    };
  });
  const absences = sample.absences.map((absence) => ({
    ...newRow(),
    ...absence,
    focusAreaId: null,
    state: absenceState(absence),
  }));
  const written = [...shifts, ...absences];

  await insertAll(
    svc,
    "schedule_cells",
    written.map((cell) => ({
      id: cell.cellId,
      org_id: orgId,
      emp_id: cell.employeeId,
      date: cell.dateKey,
      focus_area_id: cell.focusAreaId,
    })),
  );
  await insertAll(
    svc,
    "schedule_cell_snapshots",
    written.map((cell) => ({
      id: cell.snapshotId,
      cell_id: cell.cellId,
      org_id: orgId,
      snapshot_kind: "published",
      state_kind: cell.state.kind,
      absence_type_id: cell.absenceTypeId,
    })),
  );
  await insertAll(
    svc,
    "schedule_cell_segments",
    shifts.map((shift) => ({
      snapshot_id: shift.snapshotId,
      org_id: orgId,
      position: 0,
      shift_id: shift.shiftId,
      job_id: shift.jobId,
      shift_key: shift.shiftKey,
    })),
  );

  const historyId = crypto.randomUUID();
  await insertAll(svc, "publish_history", [
    {
      id: historyId,
      org_id: orgId,
      published_by: target.publishedBy,
      start_date: sample.startDate,
      end_date: sample.endDate,
      change_count: written.length,
    },
  ]);
  await insertAll(
    svc,
    "schedule_publish_changes",
    written.map((cell) => ({
      publish_history_id: historyId,
      org_id: orgId,
      emp_id: cell.employeeId,
      date: cell.dateKey,
      kind: "new",
      to_state: cell.state,
    })),
  );
}

async function addPickup(
  svc: SupabaseClient,
  orgId: string,
  pickup: SampleSchedule["pickup"],
): Promise<void> {
  if (!pickup) return;
  await insertAll(svc, "shift_requests", [
    {
      org_id: orgId,
      type: "pickup",
      status: "pending_approval",
      requester_emp_id: pickup.shift.employeeId,
      requester_shift_date: pickup.shift.dateKey,
      requester_state: workedState(pickup.shift),
      target_emp_id: pickup.claimerId,
      target_shift_date: pickup.shift.dateKey,
    },
  ]);
}

async function addSwap(
  svc: SupabaseClient,
  orgId: string,
  swap: SampleSchedule["swap"],
): Promise<void> {
  if (!swap) return;
  await insertAll(svc, "shift_requests", [
    {
      org_id: orgId,
      type: "swap",
      status: "open",
      requester_emp_id: swap.theirs.employeeId,
      requester_shift_date: swap.theirs.dateKey,
      requester_state: workedState(swap.theirs),
      target_emp_id: swap.owners.employeeId,
      target_shift_date: swap.owners.dateKey,
      target_state: workedState(swap.owners),
    },
  ]);
}

const EMPTY_STATE = {
  focusAreaId: null,
  absenceTypeId: null as number | null,
  customStartTime: null,
  customEndTime: null,
  absenceStartTime: null,
  absenceEndTime: null,
  seriesId: null,
  fromRecurring: false,
};

/** The state JSON `build_schedule_cell_state_json` writes for one worked shift. */
function workedState(shift: SampleShift, shiftKey?: string) {
  const segment = { shiftId: shift.shiftId, jobId: shift.jobId, position: 0, isMentored: false };
  return {
    ...EMPTY_STATE,
    kind: "worked",
    segments: [{ ...segment, ...(shiftKey ? { shiftKey } : {}) }],
  };
}

/** The same, for a whole-day absence. */
function absenceState({ absenceTypeId }: SampleAbsence) {
  return { ...EMPTY_STATE, kind: "absence", segments: [], absenceTypeId };
}

async function insertAll(
  svc: SupabaseClient,
  table: string,
  rows: Array<{ org_id: string } & Record<string, unknown>>,
): Promise<void> {
  for (let from = 0; from < rows.length; from += INSERT_CHUNK) {
    const { error } = await svc.from(table).insert(rows.slice(from, from + INSERT_CHUNK));
    if (error) throw error;
  }
}
