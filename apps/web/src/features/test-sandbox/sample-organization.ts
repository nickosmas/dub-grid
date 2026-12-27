import type { SupabaseClient, User } from "@supabase/supabase-js";
import { orgDb, type TenantTable } from "@/lib/db/org-db";
import type { SandboxAccess } from "@/lib/sandbox-access";
import type { LessonId } from "@/features/guides/guides";
import {
  SAMPLE_ABSENCES,
  SAMPLE_AREAS,
  SAMPLE_CERTIFICATIONS,
  SAMPLE_NOTES,
  SAMPLE_ORGANIZATION,
  SAMPLE_ROLES,
  samplePeople,
} from "./sample-organization-data";
import { addSampleSchedule } from "./sample-schedule-store";
import { insertSandboxOrganization, lessonsOffered } from "./server";

const SUPER_ADMIN: SandboxAccess = { orgRole: "super_admin", adminPermissions: null };

/**
 * Makes the sample organization a DubGrid team member learns the app in: made
 * up from the built-in data alone, with them as its Super Admin and one of its
 * staff. Nothing is read from any organization.
 */
export async function createSampleOrganization(input: {
  serviceClient: SupabaseClient;
  actor: User;
  sessionId: string;
}): Promise<{ id: string; slug: string; missingLessons: LessonId[] }> {
  const { serviceClient, actor, sessionId } = input;
  const created = await insertSandboxOrganization(serviceClient, {
    ownerUserId: actor.id,
    sessionId,
    values: { ...SAMPLE_ORGANIZATION, sandbox_is_sample: true },
  });
  if (created.reused) return { id: created.id, slug: created.slug, missingLessons: [] };

  try {
    await addMember(serviceClient, created.id, actor.id);
    await addSetupAndStaff(serviceClient, created.id, actor.id);
    const missingLessons = await addSampleSchedule(serviceClient, {
      sandboxOrgId: created.id,
      ownerUserId: actor.id,
      publishedBy: actor.id,
      timeZone: SAMPLE_ORGANIZATION.timezone,
      defaultShiftEnabled: SAMPLE_ORGANIZATION.default_shift_enabled,
      coverageRuleConfig: SAMPLE_ORGANIZATION.coverage_rule_config,
      lessonsFor: (isOnSchedule) => lessonsOffered(SUPER_ADMIN, isOnSchedule),
    });
    return { id: created.id, slug: created.slug, missingLessons };
  } catch (error) {
    await serviceClient.from("organizations").delete().eq("id", created.id);
    throw error;
  }
}

async function addMember(svc: SupabaseClient, orgId: string, userId: string): Promise<void> {
  const { error } = await svc.from("organization_memberships").insert({
    user_id: userId,
    org_id: orgId,
    org_role: SUPER_ADMIN.orgRole,
    admin_permissions: null,
    onboarding_completed_at: new Date().toISOString(),
  });
  if (error) throw error;
}

/** Inserts rows and answers with their new ids, in the same order. */
async function insertRows(
  svc: SupabaseClient,
  orgId: string,
  table: TenantTable,
  rows: Record<string, unknown>[],
): Promise<number[]> {
  const { data, error } = await orgDb(svc, orgId).insert(table, rows).select("id");
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{ id: number }>).map(({ id }) => Number(id));
}

const inOrder = <Row extends object>(rows: readonly Row[]) =>
  rows.map((row, index) => ({ ...row, sort_order: index }));

async function addSetupAndStaff(
  svc: SupabaseClient,
  orgId: string,
  ownerUserId: string,
): Promise<void> {
  const [departments, profile] = await Promise.all([
    insertRows(svc, orgId, "departments", [
      { name: "Nursing", abbr: "NUR", type: "scheduled", sort_order: 0 },
      { name: "Administration", abbr: "ADM", type: "management", sort_order: 1 },
    ]),
    svc.from("profiles").select("first_name, last_name").eq("id", ownerUserId).maybeSingle(),
    insertRows(svc, orgId, "absence_types", inOrder(SAMPLE_ABSENCES)),
    insertRows(svc, orgId, "indicator_types", inOrder(SAMPLE_NOTES)),
  ]);
  if (profile.error) throw profile.error;
  const nursing = departments.slice(0, 1);

  const [areas, certifications, roles] = await Promise.all([
    insertRows(
      svc,
      orgId,
      "focus_areas",
      inOrder(SAMPLE_AREAS.map(({ name, color }) => ({ name, color, department_id: nursing[0] }))),
    ),
    insertRows(
      svc,
      orgId,
      "certifications",
      inOrder(SAMPLE_CERTIFICATIONS.map((row) => ({ ...row, department_ids: nursing }))),
    ),
    insertRows(
      svc,
      orgId,
      "organization_roles",
      inOrder(SAMPLE_ROLES.map((row) => ({ ...row, department_ids: nursing }))),
    ),
  ]);

  const areaOfShift = SAMPLE_AREAS.flatMap(({ shifts }, area) => shifts.map(() => area));
  const shifts = await insertRows(
    svc,
    orgId,
    "shift_categories",
    inOrder(
      SAMPLE_AREAS.flatMap((area, index) =>
        area.shifts.map(({ minStaff: _minStaff, ...shift }) => ({
          ...shift,
          focus_area_id: areas[index],
        })),
      ),
    ),
  );
  const [job] = await insertRows(svc, orgId, "jobs", [
    {
      name: "Staff",
      abbr: "STA",
      show_on_grid: true,
      focus_area_ids: areas,
      department_ids: nursing,
      applicable_shift_ids: shifts,
      sort_order: 0,
    },
  ]);
  const minStaff = SAMPLE_AREAS.flatMap((area) => area.shifts.map((shift) => shift.minStaff));
  await insertRows(
    svc,
    orgId,
    "coverage_requirements",
    shifts.map((shiftId, index) => ({
      focus_area_id: areas[areaOfShift[index]!],
      job_id: job,
      preferred_shift_id: shiftId,
      day_of_week: null,
      min_staff: minStaff[index],
    })),
  );

  const owner = {
    firstName: (profile.data?.first_name as string | null) || "DubGrid",
    lastName: (profile.data?.last_name as string | null) || "Team",
  };
  const { error } = await svc.from("employees").insert(
    samplePeople(owner).map((person, index) => ({
      org_id: orgId,
      user_id: person.isOwner ? ownerUserId : null,
      first_name: person.firstName,
      last_name: person.lastName,
      // The database keeps the team member's own row on their account's email.
      email: person.isOwner ? null : person.email,
      phone: person.phone,
      seniority: index + 1,
      employment_type: person.isPartTime ? "part_time" : "full_time",
      focus_area_ids: person.areas.map((area) => areas[area]),
      certification_id: certifications[person.certification],
      role_ids: person.role === null ? [] : [roles[person.role]],
    })),
  );
  if (error) throw error;
}
