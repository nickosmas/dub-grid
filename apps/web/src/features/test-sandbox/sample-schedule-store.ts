import { isOnSchedule, type CoverageRuleConfig } from "@dubgrid/domain";
import { getIsoDateInTimeZone, resolveDayOffAbsenceType } from "@dubgrid/schedule-core";
import type { DbCoverageRequirement, DbEmployee } from "@dubgrid/db-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rowToCoverageRequirement, rowToEmployee } from "@/lib/db/mappers";
import { orgDb } from "@/lib/db/org-db";
import { COVERAGE_REQ_COLS, EMPLOYEE_COLS } from "@/lib/db/shared";
import { fetchAbsenceTypes, fetchAssignmentContext } from "@/lib/server/schedule-context";
import type { LessonId } from "@/features/guides/guides";
import { idleRequirements, planSampleSchedule } from "./sample-plan";
import { addMissingSetup, type SampleSetup } from "./sample-setup";
import {
  askingScheduleRolesOnly,
  type SampleAbsence,
  type SamplePerson,
  type SampleSchedule,
  type SampleShift,
} from "./sample-schedule";

const INSERT_CHUNK = 500;
/** The areas' department, the absences, the shifts and the job each take a read of their own. */
const MAX_SETUP_PASSES = 4;

interface SampleScheduleTarget {
  sandboxOrgId: string;
  ownerUserId: string;
  /** Who the sample reads as published by. */
  publishedBy: string;
  timeZone: string;
  defaultShiftEnabled: boolean;
  coverageRuleConfig: CoverageRuleConfig;
  /** The lessons the owner is offered, by whether they have a row on the schedule. */
  lessonsFor: (isOnSchedule: boolean) => LessonId[];
}

/**
 * Fills a sandbox just cloned with its sample schedule, published, and its
 * waiting requests. Returns the lessons it has no example for, if any.
 */
export async function addSampleSchedule(
  svc: SupabaseClient,
  target: SampleScheduleTarget,
): Promise<LessonId[]> {
  const { sandboxOrgId, ownerUserId } = target;
  let setup = await readSetup(svc, target);
  for (let pass = 0; pass < MAX_SETUP_PASSES; pass += 1) {
    if (!(await addMissingSetup(svc, sandboxOrgId, setup))) break;
    setup = await readSetup(svc, target);
  }

  const owner = setup.people.find(({ userId }) => userId === ownerUserId);
  const lessons = target.lessonsFor(isOnSchedule(owner?.focusAreaIds ?? []));
  const plan = planSampleSchedule(setup, lessons);
  const { sample, teammateIds } = withRealIds(plan.sample, plan.practiceTeammates);

  await addPracticeTeammates(svc, target, plan.practiceTeammates, teammateIds, setup.people.length);
  await insertAll(
    svc,
    "coverage_requirements",
    sample.addedRequirements.map((requirement) => ({
      org_id: sandboxOrgId,
      focus_area_id: requirement.focusAreaId,
      job_id: requirement.jobId,
      preferred_shift_id: requirement.preferredShiftId,
      day_of_week: requirement.dayOfWeek,
      min_staff: requirement.minStaff,
    })),
  );
  if (sample.shifts.length > 0) {
    await publishSample(svc, target, sample);
    await addPickup(svc, sandboxOrgId, sample.pickup);
    await addSwap(svc, sandboxOrgId, sample.swap);
  }
  return plan.missingLessons;
}

/** What the sandbox holds for a schedule to be made from. */
async function readSetup(svc: SupabaseClient, target: SampleScheduleTarget): Promise<SampleSetup> {
  const db = orgDb(svc, target.sandboxOrgId);
  const [context, absenceTypes, employees, requirementRows, scheduleRoles] = await Promise.all([
    fetchAssignmentContext(svc, target.sandboxOrgId),
    fetchAbsenceTypes(svc, target.sandboxOrgId),
    db
      .query("employees", (rows) => rows.select(EMPLOYEE_COLS))
      .order("last_name")
      .order("first_name")
      .order("id"),
    db.query("coverage_requirements", (rows) => rows.select(COVERAGE_REQ_COLS)).order("id"),
    db
      .query("organization_roles", (rows) => rows.select("id"))
      .is("archived_at", null)
      .not("is_schedule_role", "is", false),
  ]);
  if (employees.error) throw employees.error;
  if (requirementRows.error) throw requirementRows.error;
  if (scheduleRoles.error) throw scheduleRoles.error;

  const requirements = ((requirementRows.data ?? []) as unknown as DbCoverageRequirement[])
    .map(rowToCoverageRequirement)
    .map((requirement) => ({
      ...requirement,
      jobId: requirement.jobId ?? 0,
      preferredShiftId: requirement.preferredShiftId ?? null,
    }));
  // They ask for nobody on any day, and would stand in the way of one that does.
  const idle = idleRequirements(requirements);
  if (idle.length > 0) {
    const { error } = await db
      .query("coverage_requirements", (rows) => rows.delete())
      .in(
        "id",
        idle.map(({ id }) => id),
      );
    if (error) throw error;
  }

  return {
    todayKey: getIsoDateInTimeZone(new Date(), target.timeZone),
    ownerUserId: target.ownerUserId,
    people: ((employees.data ?? []) as unknown as DbEmployee[]).map(rowToEmployee),
    assignments: context.assignments,
    shiftCategories: context.shiftCategories,
    focusAreas: context.focusAreas,
    jobs: askingScheduleRolesOnly(
      context.jobs,
      new Set(((scheduleRoles.data ?? []) as unknown as { id: number }[]).map(({ id }) => id)),
    ),
    requirements: requirements.filter((requirement) => !idle.includes(requirement)),
    absenceTypes,
    dayOffAbsenceTypeId:
      resolveDayOffAbsenceType(target.coverageRuleConfig, absenceTypes)?.absenceType.id ?? null,
    defaultShiftEnabled: target.defaultShiftEnabled,
  };
}

/** The sample with ids the database takes in place of the plan's own for practice teammates. */
function withRealIds(sample: SampleSchedule, practiceTeammates: SamplePerson[]) {
  const teammateIds = new Map(practiceTeammates.map(({ id }) => [id, crypto.randomUUID()]));
  const idOf = (id: string) => teammateIds.get(id) ?? id;
  const real = <Row extends { employeeId: string }>(row: Row): Row => ({
    ...row,
    employeeId: idOf(row.employeeId),
  });
  const { pickup, swap } = sample;
  return {
    teammateIds,
    sample: {
      ...sample,
      shifts: sample.shifts.map(real),
      absences: sample.absences.map(real),
      pickup: pickup && { shift: real(pickup.shift), claimerId: idOf(pickup.claimerId) },
      swap: swap && { theirs: real(swap.theirs), owners: real(swap.owners) },
    },
  };
}

async function addPracticeTeammates(
  svc: SupabaseClient,
  target: SampleScheduleTarget,
  teammates: SamplePerson[],
  ids: Map<string, string>,
  staffCount: number,
): Promise<void> {
  await insertAll(
    svc,
    "employees",
    teammates.map((teammate, index) => ({
      id: ids.get(teammate.id),
      org_id: target.sandboxOrgId,
      first_name: "Practice",
      last_name: index === 0 ? "Teammate" : `Teammate ${index + 1}`,
      seniority: staffCount + index + 1,
      focus_area_ids: teammate.focusAreaIds,
      role_ids: teammate.roleIds,
      certification_id: teammate.certificationId,
    })),
  );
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
