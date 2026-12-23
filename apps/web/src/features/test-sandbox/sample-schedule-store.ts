import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import type { DbCoverageRequirement, DbEmployee } from "@dubgrid/db-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rowToCoverageRequirement, rowToEmployee } from "@/lib/db/mappers";
import { orgDb } from "@/lib/db/org-db";
import { COVERAGE_REQ_COLS, EMPLOYEE_COLS } from "@/lib/db/shared";
import { fetchAssignmentContext } from "@/lib/server/schedule-context";
import { buildSampleSchedule, type SampleSchedule, type SampleShift } from "./sample-schedule";

const INSERT_CHUNK = 500;

interface SampleScheduleTarget {
  sandboxOrgId: string;
  ownerUserId: string;
  /** Who the sample reads as published by. */
  publishedBy: string;
  timeZone: string;
  defaultShiftEnabled: boolean;
}

/** Fills a sandbox just cloned with its sample schedule, published, and one waiting request. */
export async function addSampleSchedule(
  svc: SupabaseClient,
  target: SampleScheduleTarget,
): Promise<void> {
  const db = orgDb(svc, target.sandboxOrgId);
  const [context, employees, requirements] = await Promise.all([
    fetchAssignmentContext(svc, target.sandboxOrgId),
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
  const written = sample.shifts.map((shift) => ({
    shift,
    cellId: crypto.randomUUID(),
    snapshotId: crypto.randomUUID(),
    shiftKey: crypto.randomUUID(),
  }));

  await insertAll(
    svc,
    "schedule_cells",
    written.map(({ shift, cellId }) => ({
      id: cellId,
      org_id: orgId,
      emp_id: shift.employeeId,
      date: shift.dateKey,
      focus_area_id: shift.focusAreaId,
    })),
  );
  await insertAll(
    svc,
    "schedule_cell_snapshots",
    written.map(({ cellId, snapshotId }) => ({
      id: snapshotId,
      cell_id: cellId,
      org_id: orgId,
      snapshot_kind: "published",
      state_kind: "worked",
    })),
  );
  await insertAll(
    svc,
    "schedule_cell_segments",
    written.map(({ shift, snapshotId, shiftKey }) => ({
      snapshot_id: snapshotId,
      org_id: orgId,
      position: 0,
      shift_id: shift.shiftId,
      job_id: shift.jobId,
      shift_key: shiftKey,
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
    written.map(({ shift, shiftKey }) => ({
      publish_history_id: historyId,
      org_id: orgId,
      emp_id: shift.employeeId,
      date: shift.dateKey,
      kind: "new",
      to_state: workedState(shift, shiftKey),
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

/** The state JSON `build_schedule_cell_state_json` writes for one worked shift. */
function workedState(shift: SampleShift, shiftKey?: string) {
  return {
    kind: "worked",
    segments: [
      {
        shiftId: shift.shiftId,
        jobId: shift.jobId,
        position: 0,
        isMentored: false,
        ...(shiftKey ? { shiftKey } : {}),
      },
    ],
    focusAreaId: null,
    absenceTypeId: null,
    customStartTime: null,
    customEndTime: null,
    absenceStartTime: null,
    absenceEndTime: null,
    seriesId: null,
    fromRecurring: false,
  };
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
