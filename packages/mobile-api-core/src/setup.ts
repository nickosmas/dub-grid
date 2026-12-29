import type { SupabaseClient } from "@supabase/supabase-js";

type SetupQueryResult = {
  data: unknown[] | null;
  error: unknown;
  count?: number | null;
};

function getSetupQueryError(results: SetupQueryResult[]): unknown {
  return results.find((result) => result.error)?.error ?? null;
}

/**
 * In-process memo holding only `true`, the same policy as the web's
 * `resetOrgSetupCompleteMemo` memo. The check reads seven tables and runs on
 * every mobile request, for an answer that changes a few times in an org's
 * life. `false` is never memoized: incomplete to complete is the transition an
 * admin is waiting on, so an org mid-setup re-checks on every request.
 * Complete to incomplete is bounded by the window, as on the web.
 */
const SETUP_COMPLETE_MEMO_TTL_MS = 60_000;
const setupCompleteMemo = new Map<string, number>();
// The requests a cold start sends together share one read rather than each
// running all seven queries before the memo is filled.
const setupReadsInFlight = new Map<string, Promise<boolean>>();

/** Test seam: clears the in-process setup-complete memo between cases. */
export function resetMobileOrgSetupCompleteMemo(): void {
  setupCompleteMemo.clear();
  setupReadsInFlight.clear();
}

export async function isMobileOrgSetupComplete(
  serviceClient: SupabaseClient,
  orgId: string,
): Promise<boolean> {
  const memoizedUntil = setupCompleteMemo.get(orgId);
  if (memoizedUntil !== undefined && memoizedUntil > Date.now()) {
    return true;
  }

  const inFlight = setupReadsInFlight.get(orgId);
  if (inFlight) return inFlight;
  const read = readMobileOrgSetupComplete(serviceClient, orgId)
    .then((complete) => {
      if (complete) {
        setupCompleteMemo.set(orgId, Date.now() + SETUP_COMPLETE_MEMO_TTL_MS);
      } else {
        setupCompleteMemo.delete(orgId);
      }
      return complete;
    })
    .finally(() => {
      setupReadsInFlight.delete(orgId);
    });
  setupReadsInFlight.set(orgId, read);
  return read;
}

async function readMobileOrgSetupComplete(
  serviceClient: SupabaseClient,
  orgId: string,
): Promise<boolean> {
  const [setupFinishedResult, activeEmployeesResult] = await Promise.all([
    // A Super Admin who has since left still finished it, so archived rows count.
    serviceClient
      .from("organization_memberships")
      .select("user_id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("org_role", "super_admin")
      .not("onboarding_completed_at", "is", null),
    serviceClient
      .from("employees")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("status", "active")
      .is("archived_at", null),
  ]);
  const gateError = getSetupQueryError([setupFinishedResult, activeEmployeesResult]);
  if (gateError) throw gateError;
  if ((activeEmployeesResult.count ?? 0) === 0) return false;
  // Setup is finished once. Archiving a shift, area, role or certification
  // later must never lock a working organization out (F-302).
  if ((setupFinishedResult.count ?? 0) > 0) return true;

  const [
    focusAreasResult,
    shiftCategoriesResult,
    jobsResult,
    certificationsResult,
    orgRolesResult,
    departmentsResult,
  ] = await Promise.all([
    serviceClient.from("focus_areas").select("id, department_id, archived_at").eq("org_id", orgId),
    serviceClient
      .from("shift_categories")
      .select("id, focus_area_id, archived_at")
      .eq("org_id", orgId),
    serviceClient
      .from("jobs")
      .select(
        "id, assignment_mode, show_on_grid, focus_area_ids, department_ids, applicable_shift_ids, archived_at",
      )
      .eq("org_id", orgId),
    serviceClient.from("certifications").select("id, archived_at").eq("org_id", orgId),
    serviceClient.from("organization_roles").select("id, archived_at").eq("org_id", orgId),
    serviceClient.from("departments").select("id, type, archived_at").eq("org_id", orgId),
  ]);

  const error = getSetupQueryError([
    focusAreasResult,
    shiftCategoriesResult,
    jobsResult,
    certificationsResult,
    orgRolesResult,
    departmentsResult,
  ]);
  if (error) {
    throw error;
  }

  const departments = (departmentsResult.data ?? []) as {
    id: number;
    type: string | null;
    archived_at: string | null;
  }[];
  const scheduledDepartmentIds = new Set(
    departments
      .filter((department) => department.type === "scheduled" && !department.archived_at)
      .map((department) => department.id),
  );

  const focusAreas = (focusAreasResult.data ?? []) as {
    id: number;
    department_id: number | null;
    archived_at: string | null;
  }[];
  const activeFocusAreas = focusAreas.filter((focusArea) => !focusArea.archived_at);
  const activeFocusAreaIds = new Set(activeFocusAreas.map((focusArea) => focusArea.id));
  const focusAreasPlaced =
    scheduledDepartmentIds.size > 0 &&
    activeFocusAreas.length > 0 &&
    activeFocusAreas.every(
      (focusArea) =>
        focusArea.department_id != null && scheduledDepartmentIds.has(focusArea.department_id),
    );

  const shiftCategories = (shiftCategoriesResult.data ?? []) as {
    id: number;
    focus_area_id: number | null;
    archived_at: string | null;
  }[];
  const activeShifts = shiftCategories.filter((shift) => !shift.archived_at);
  const shiftsPlaced =
    activeShifts.length > 0 &&
    activeShifts.every(
      (shift) => shift.focus_area_id != null && activeFocusAreaIds.has(shift.focus_area_id),
    );

  const jobs = (jobsResult.data ?? []) as {
    assignment_mode: string | null;
    show_on_grid: boolean | null;
    focus_area_ids: number[] | null;
    department_ids: number[] | null;
    applicable_shift_ids: number[] | null;
    archived_at: string | null;
  }[];
  const visibleJobs = jobs.filter((job) => !job.archived_at && job.show_on_grid !== false);
  const jobsPlaced =
    visibleJobs.length > 0 &&
    visibleJobs.every((job) => {
      if (job.assignment_mode === "shiftless") {
        return true;
      }

      const hasDepartmentPlacement = (job.department_ids ?? []).some((id) =>
        scheduledDepartmentIds.has(id),
      );
      const hasFocusAreaPlacement = (job.focus_area_ids ?? []).some((id) =>
        activeFocusAreaIds.has(id),
      );
      const shiftIds = job.applicable_shift_ids ?? [];
      // Archiving a shift leaves its id on the job, so one active shift is enough.
      const shiftsAreInScope = shiftIds.some((id) => activeShifts.some((shift) => shift.id === id));

      return (hasDepartmentPlacement || hasFocusAreaPlacement) && shiftsAreInScope;
    });

  const certifications = (certificationsResult.data ?? []) as {
    archived_at: string | null;
  }[];
  const orgRoles = (orgRolesResult.data ?? []) as {
    archived_at: string | null;
  }[];

  return (
    focusAreasPlaced &&
    shiftsPlaced &&
    jobsPlaced &&
    certifications.some((certification) => !certification.archived_at) &&
    orgRoles.some((orgRole) => !orgRole.archived_at)
  );
}
