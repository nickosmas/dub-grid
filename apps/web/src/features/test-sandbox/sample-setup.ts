import type { SupabaseClient } from "@supabase/supabase-js";
import { orgDb } from "@/lib/db/org-db";
import { findOwner, type SampleScheduleInput } from "./sample-schedule";
import { missingSetup } from "./sample-plan";

const BASIC_SHIFTS = [
  { name: "Day Shift", abbr: "D", start_time: "07:00", end_time: "15:00", color: "#A5F3FC" },
  { name: "Evening Shift", abbr: "E", start_time: "15:00", end_time: "23:00", color: "#FDE68A" },
];
const BASIC_ABSENCES = [
  { name: "Sick", label: "S", color: "#FECDD3", text_color: "#9F1239" },
  { name: "Vacation", label: "V", color: "#A5F3FC", text_color: "#155E75" },
];

export interface SampleSetup extends SampleScheduleInput {
  focusAreas: Array<{ id: number; name: string; archivedAt?: string | null }>;
}

/** The name itself, or a practice one when the organization uses it for something else. */
const unusedName = (name: string, used: string[]) =>
  used.includes(name) ? `Practice ${name}` : name;

/**
 * Adds to a sandbox the least a schedule needs, where the organization hasn't
 * set it up yet: a department for its areas, an area, two shifts, a job anyone
 * can do and two absences.
 * Returns whether it added anything, since each part can call for the next.
 */
export async function addMissingSetup(
  svc: SupabaseClient,
  sandboxOrgId: string,
  setup: SampleSetup,
): Promise<boolean> {
  const db = orgDb(svc, sandboxOrgId);
  if (await placeAreas(svc, sandboxOrgId)) return true;

  const hasReason = setup.absenceTypes.some(
    (type) => !type.archivedAt && type.id !== setup.dayOffAbsenceTypeId,
  );
  if (!hasReason) {
    const labels = setup.absenceTypes.map(({ label }) => label);
    const { error } = await db.insert(
      "absence_types",
      BASIC_ABSENCES.map((absence, index) => ({
        ...absence,
        label: unusedName(absence.label, labels),
        sort_order: setup.absenceTypes.length + index,
      })),
    );
    if (error) throw error;
    return true;
  }

  const missing = missingSetup(setup);
  if (missing === "shifts") {
    const areaId =
      findOwner(setup)?.focusAreaIds[0] ??
      setup.focusAreas.find(({ archivedAt }) => !archivedAt)?.id ??
      (await addPracticeArea(svc, sandboxOrgId));
    const names = setup.shiftCategories
      .filter(({ focusAreaId }) => focusAreaId === areaId)
      .map(({ name }) => name);
    const { error } = await db.insert(
      "shift_categories",
      BASIC_SHIFTS.map((shift, index) => ({
        ...shift,
        name: unusedName(shift.name, names),
        focus_area_id: areaId,
        sort_order: setup.shiftCategories.length + index,
      })),
    );
    if (error) throw error;
    return true;
  }
  if (missing === "job") {
    const { error } = await db.insert("jobs", {
      name: unusedName(
        "Staff",
        setup.jobs.map(({ name }) => name),
      ),
      abbr: "STA",
      // A job hidden on the grid isn't offered by the shift picker.
      show_on_grid: true,
      sort_order: setup.jobs.length,
    });
    if (error) throw error;
    return true;
  }
  return false;
}

/**
 * Puts areas that have no scheduled department in one. The schedule only has
 * sections for areas that do, and won't open for staff who have no section.
 */
async function placeAreas(svc: SupabaseClient, sandboxOrgId: string): Promise<boolean> {
  const db = orgDb(svc, sandboxOrgId);
  const [areas, departments] = await Promise.all([
    db.query("focus_areas", (rows) => rows.select("id, department_id")).is("archived_at", null),
    readScheduledDepartments(svc, sandboxOrgId),
  ]);
  if (areas.error) throw areas.error;
  const unplaced = ((areas.data ?? []) as Array<{ id: number; department_id: number | null }>)
    .filter(({ department_id }) => department_id === null || !departments.includes(department_id))
    .map(({ id }) => id);
  if (unplaced.length === 0) return false;

  const departmentId = await scheduledDepartment(svc, sandboxOrgId);
  const { error } = await db
    .query("focus_areas", (rows) => rows.update({ department_id: departmentId }))
    .in("id", unplaced);
  if (error) throw error;
  return true;
}

async function readScheduledDepartments(
  svc: SupabaseClient,
  sandboxOrgId: string,
): Promise<number[]> {
  const { data, error } = await orgDb(svc, sandboxOrgId)
    .query("departments", (rows) => rows.select("id"))
    .eq("type", "scheduled")
    .is("archived_at", null)
    .order("sort_order")
    .order("id");
  if (error) throw error;
  return ((data ?? []) as Array<{ id: number }>).map(({ id }) => id);
}

/** The first department that is scheduled, or a practice one when none is. */
async function scheduledDepartment(svc: SupabaseClient, sandboxOrgId: string): Promise<number> {
  const [first] = await readScheduledDepartments(svc, sandboxOrgId);
  if (first !== undefined) return first;
  const { data, error } = await orgDb(svc, sandboxOrgId)
    .insert("departments", { name: "Practice Department", abbr: "PD", type: "scheduled" })
    .select("id")
    .single();
  if (error) throw error;
  return Number(data.id);
}

async function addPracticeArea(svc: SupabaseClient, sandboxOrgId: string): Promise<number> {
  const { data, error } = await orgDb(svc, sandboxOrgId)
    .insert("focus_areas", {
      name: "Practice Area",
      department_id: await scheduledDepartment(svc, sandboxOrgId),
    })
    .select("id")
    .single();
  if (error) throw error;
  return Number(data.id);
}
