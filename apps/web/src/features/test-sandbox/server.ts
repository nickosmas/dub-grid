import { fetchInternalUserIds } from "@dubgrid/data-access";
import { buildPermissionContext } from "@dubgrid/authz";
import type { CoverageRuleConfig } from "@dubgrid/domain";
import { normalizeCoverageRuleConfig } from "@dubgrid/schedule-core";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { orgDb } from "@/lib/db/org-db";
import type { SandboxAccess } from "@/lib/sandbox-access";
import { guidesFor, isLesson, type LessonId } from "@/features/guides/guides";
import { addSampleSchedule } from "./sample-schedule-store";

const MAX_SLUG_ATTEMPTS = 5;

// Strip auto-managed and audit columns when cloning a row.
const STRIP_FIELDS = new Set([
  "id",
  "org_id",
  "created_at",
  "updated_at",
  "created_by",
  "updated_by",
]);

function randomSandboxSlug(): string {
  const random = Math.random().toString(36).slice(2, 10);
  const stamp = Date.now().toString(36).slice(-6);
  return `sandbox-${stamp}${random}`;
}

/**
 * What a teammate's record carries into the sandbox of someone who can't see
 * contact details. A list of what is kept, so a private column added later
 * stays out until someone decides otherwise.
 */
const COLLEAGUE_FIELDS = new Set([
  "employee_number",
  "first_name",
  "last_name",
  "seniority",
  "certification_id",
  "role_ids",
  "focus_area_ids",
  "employment_type",
  "status",
  "department_ids",
  "dept_admin_ids",
  "away_until",
  "away_absence_type_id",
  "first_day",
  "avatar_color",
]);

const NO_PLANNED_STATUS = {
  planned_status: null,
  planned_from: null,
  planned_until: null,
  planned_absence_type_id: null,
  planned_note: null,
  planned_by: null,
};

/**
 * The owner is always at work in their own copy: before their first day, while
 * Away or with leave planned, they would have no shifts to practice with.
 */
const AT_WORK = { status: "active", away_until: null, away_absence_type_id: null, first_day: null };

interface Remapping {
  col: string;
  map: Map<number, number>;
  isArray?: boolean;
  /**
   * The column is NOT NULL: a row whose reference has no counterpart in the
   * sandbox (it points at an archived row, which is not cloned) is skipped
   * rather than inserted with a null that the database refuses.
   */
  required?: boolean;
}

interface CloneOptions {
  skipRow?: (row: Record<string, unknown>) => boolean;
  /** Turns a row ready to insert into what the sandbox gets. Every row needs the same keys. */
  shapeRow?: (
    row: Record<string, unknown>,
    source: Record<string, unknown>,
  ) => Record<string, unknown>;
}

/**
 * Read every non-archived row of `table` belonging to `sourceOrgId`,
 * remap any FK columns through the supplied id maps, strip audit columns,
 * and insert into `sandboxOrgId`. Returns a map of source row
 * id → new row id so downstream tables can resolve their own FK refs.
 */
async function cloneOrgTable(
  svc: SupabaseClient,
  table: string,
  sourceOrgId: string,
  sandboxOrgId: string,
  remappings: Remapping[] = [],
  options: CloneOptions = {},
): Promise<Map<number, number>> {
  const { data: rows, error } = await svc.from(table).select("*").eq("org_id", sourceOrgId);
  if (error) throw error;
  if (!rows || rows.length === 0) return new Map();

  // Deterministic order so the new rows come back in the same order we
  // sent them — PostgREST returns inserts in input order, which lets us
  // build the id remap by index.
  const liveRows = rows.filter(
    (row) =>
      row.archived_at == null &&
      row.status !== "removed" &&
      !options.skipRow?.(row) &&
      remappings.every((r) => !r.required || (row[r.col] != null && r.map.has(Number(row[r.col])))),
  );
  if (liveRows.length === 0) return new Map();
  liveRows.sort((a, b) => Number(a.id) - Number(b.id));

  const newRows = liveRows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      if (STRIP_FIELDS.has(key)) continue;
      out[key] = value;
    }
    for (const r of remappings) {
      const val = out[r.col];
      if (val == null) continue;
      if (r.isArray) {
        out[r.col] = (val as number[])
          .map((srcId) => r.map.get(srcId))
          .filter((v): v is number => v != null);
      } else {
        const mapped = r.map.get(val as number);
        out[r.col] = mapped ?? null;
      }
    }
    out.org_id = sandboxOrgId;
    return options.shapeRow?.(out, row) ?? out;
  });

  const { data: inserted, error: insErr } = await svc.from(table).insert(newRows).select("id");
  if (insErr) throw insErr;

  const map = new Map<number, number>();
  if (inserted) {
    for (let i = 0; i < liveRows.length; i += 1) {
      map.set(Number(liveRows[i].id), Number(inserted[i].id));
    }
  }
  return map;
}

/**
 * Clones org-scoped config + employees from a source org into a sandbox.
 * Schedule data (cells, recurring shifts, requests, notes) is never copied:
 * the sandbox gets a sample schedule of its own (`addSampleSchedule`).
 */
async function cloneOrgIntoSandbox(
  svc: SupabaseClient,
  sourceOrgId: string,
  sandboxOrgId: string,
  owner: { userId: string; access: SandboxAccess },
): Promise<{ absenceMap: Map<number, number> }> {
  // Phase 1 — truly independent tables (only FK is org_id)
  const [departmentMap, absenceMap] = await Promise.all([
    cloneOrgTable(svc, "departments", sourceOrgId, sandboxOrgId),
    cloneOrgTable(svc, "absence_types", sourceOrgId, sandboxOrgId),
    cloneOrgTable(svc, "indicator_types", sourceOrgId, sandboxOrgId),
  ]);

  // The owner joins with the access they really have. Before their staff
  // record, as in any organization; after departments, which it names.
  await addOwnerMembership(svc, sourceOrgId, sandboxOrgId, owner, departmentMap);

  // Phase 2 — depend on departments. Certifications and roles carry
  // department_ids referencing the source organization's departments, so
  // without remapping the cloned rows would point back at the source org.
  const [focusAreaMap, certificationMap] = await Promise.all([
    cloneOrgTable(svc, "focus_areas", sourceOrgId, sandboxOrgId, [
      { col: "department_id", map: departmentMap },
    ]),
    cloneOrgTable(svc, "certifications", sourceOrgId, sandboxOrgId, [
      { col: "department_ids", map: departmentMap, isArray: true },
    ]),
  ]);

  // Roles carry required_certification_ids, so they clone after certifications
  // rather than beside them: cloning in the same phase would copy the source
  // org's certification ids verbatim and leave every gated role unassignable.
  const roleMap = await cloneOrgTable(svc, "organization_roles", sourceOrgId, sandboxOrgId, [
    { col: "department_ids", map: departmentMap, isArray: true },
    { col: "required_certification_ids", map: certificationMap, isArray: true },
  ]);

  // Phase 3 — shift categories depend on focus areas
  const shiftCategoryMap = await cloneOrgTable(svc, "shift_categories", sourceOrgId, sandboxOrgId, [
    { col: "focus_area_id", map: focusAreaMap },
  ]);

  // Phase 4 — jobs depend on focus areas, shift categories, departments,
  // roles, and certifications.
  const jobMap = await cloneOrgTable(svc, "jobs", sourceOrgId, sandboxOrgId, [
    { col: "focus_area_ids", map: focusAreaMap, isArray: true },
    { col: "applicable_shift_ids", map: shiftCategoryMap, isArray: true },
    { col: "department_ids", map: departmentMap, isArray: true },
    { col: "eligible_role_ids", map: roleMap, isArray: true },
    { col: "required_certification_ids", map: certificationMap, isArray: true },
  ]);

  // Phase 4b: rows keyed on jobs. Coverage targets drive the grid's coverage
  // row and the dashboard; per-job shift times and colours change what every
  // cell shows. Without them the sandbox looked like an unconfigured org.
  await Promise.all([
    cloneOrgTable(svc, "coverage_requirements", sourceOrgId, sandboxOrgId, [
      { col: "focus_area_id", map: focusAreaMap, required: true },
      { col: "job_id", map: jobMap, required: true },
      { col: "preferred_shift_id", map: shiftCategoryMap },
    ]),
    cloneOrgTable(svc, "job_shift_overrides", sourceOrgId, sandboxOrgId, [
      { col: "job_id", map: jobMap, required: true },
      { col: "shift_id", map: shiftCategoryMap, required: true },
    ]),
  ]);

  // Phase 5 — employees. Everyone but the owner is detached from their
  // account: they're test data, and nothing here may reach them. The owner
  // keeps theirs, so they have their own shifts and requests to practice with.
  // Internal (QA) accounts stay out: once user_id is stripped, nothing could
  // hide them from the sandbox the way the real organization does.
  const internalUserIds = new Set(await fetchInternalUserIds(svc));
  await cloneOrgTable(
    svc,
    "employees",
    sourceOrgId,
    sandboxOrgId,
    [
      { col: "certification_id", map: certificationMap },
      { col: "away_absence_type_id", map: absenceMap },
      { col: "planned_absence_type_id", map: absenceMap },
      { col: "focus_area_ids", map: focusAreaMap, isArray: true },
      { col: "department_ids", map: departmentMap, isArray: true },
      { col: "dept_admin_ids", map: departmentMap, isArray: true },
      { col: "role_ids", map: roleMap, isArray: true },
    ],
    {
      skipRow: (row) =>
        typeof row.user_id === "string" &&
        row.user_id !== owner.userId &&
        internalUserIds.has(row.user_id),
      shapeRow: (row, source) =>
        shapeEmployee(row, {
          isOwner: source.user_id === owner.userId,
          showsPrivateDetails: canSeePrivateDetails(owner.access),
        }),
    },
  );
  return { absenceMap };
}

/** The saved day off absence names a source row, so the sandbox needs its own copy's. */
async function copyDayOffChoice(
  svc: SupabaseClient,
  sandboxOrgId: string,
  sourceConfig: CoverageRuleConfig,
  absenceMap: Map<number, number>,
): Promise<CoverageRuleConfig> {
  const sourceId = sourceConfig.dayOffAbsenceTypeId;
  if (sourceId == null) return sourceConfig;
  const config = { ...sourceConfig, dayOffAbsenceTypeId: absenceMap.get(sourceId) };
  const { error } = await svc
    .from("organizations")
    .update({ coverage_rule_config: config })
    .eq("id", sandboxOrgId);
  if (error) throw error;
  return config;
}

/** The owner when they publish schedules; otherwise whoever last published theirs. */
async function findSamplePublisher(
  svc: SupabaseClient,
  sourceOrgId: string,
  ownerUserId: string,
  access: SandboxAccess,
): Promise<string> {
  const permissions = buildPermissionContext(access.orgRole, null, access.adminPermissions);
  if (permissions.isSuperAdmin || permissions.canPublishSchedule) return ownerUserId;
  const { data, error } = await orgDb(svc, sourceOrgId)
    .query("publish_history", (rows) => rows.select("published_by"))
    .order("published_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data?.published_by as string | undefined) ?? ownerUserId;
}

/** The same answer People gives: who sees a teammate's contact details in the organization itself. */
function canSeePrivateDetails(access: SandboxAccess): boolean {
  const permissions = buildPermissionContext(access.orgRole, null, access.adminPermissions);
  return permissions.isSuperAdmin || permissions.canViewEmployeeDetails;
}

/** The lessons Learn DubGrid offers someone with this access. */
export function lessonsOffered(access: SandboxAccess, isOnSchedule: boolean): LessonId[] {
  const topics = guidesFor({
    ...buildPermissionContext(access.orgRole, null, access.adminPermissions),
    isOnSchedule,
    canOpenDashboard: false,
    canOpenReports: false,
    canOpenSettings: false,
    canOpenSandbox: true,
    isInSandbox: true,
    isPhone: false,
    hiddenLessons: [],
  });
  return topics
    .flatMap(({ groups }) => groups.flatMap(({ guides }) => guides.map(({ id }) => id)))
    .filter(isLesson);
}

function shapeEmployee(
  row: Record<string, unknown>,
  viewer: { isOwner: boolean; showsPrivateDetails: boolean },
): Record<string, unknown> {
  // version is server-managed, so its default kicks in.
  const { version: _version, user_id: userId, ...details } = row;
  if (viewer.isOwner && viewer.showsPrivateDetails) {
    // A last day planned for them would otherwise lock them out of their own copy.
    return { ...details, ...NO_PLANNED_STATUS, ...AT_WORK, user_id: userId };
  }
  const kept = viewer.showsPrivateDetails
    ? details
    : {
        ...Object.fromEntries(Object.entries(details).filter(([key]) => COLLEAGUE_FIELDS.has(key))),
        org_id: details.org_id,
        email: viewer.isOwner ? details.email : "",
        phone: viewer.isOwner ? details.phone : "",
      };
  return viewer.isOwner ? { ...kept, ...AT_WORK, user_id: userId } : { ...kept, user_id: null };
}

async function addOwnerMembership(
  svc: SupabaseClient,
  sourceOrgId: string,
  sandboxOrgId: string,
  owner: { userId: string; access: SandboxAccess },
  departmentMap: Map<number, number>,
): Promise<void> {
  const { data: source, error: sourceError } = await orgDb(svc, sourceOrgId)
    .query("organization_memberships", (rows) => rows.select("department_ids, dept_admin_ids"))
    .eq("user_id", owner.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (sourceError) throw sourceError;

  const mapIds = (ids: unknown) =>
    ((ids as number[] | null | undefined) ?? [])
      .map((id) => departmentMap.get(id))
      .filter((id): id is number => id != null);
  const { error } = await svc.from("organization_memberships").insert({
    user_id: owner.userId,
    org_id: sandboxOrgId,
    org_role: owner.access.orgRole,
    admin_permissions: owner.access.adminPermissions,
    department_ids: mapIds(source?.department_ids),
    dept_admin_ids: mapIds(source?.dept_admin_ids),
    onboarding_completed_at: new Date().toISOString(),
  });
  if (error) throw error;
}

/**
 * Returns the active sandbox org owned by this user and auth session, if any.
 * A different browser session never inherits the existing temporary tenant.
 */
export async function findActiveSandboxForUser(
  serviceClient: SupabaseClient,
  userId: string,
  sessionId: string,
): Promise<{ id: string; slug: string | null; sourceOrgId: string | null } | null> {
  const { data, error } = await serviceClient
    .from("organizations")
    .select("id, slug, sandbox_source_org_id")
    .eq("workspace_kind", "sandbox")
    .eq("sandbox_owner_user_id", userId)
    .eq("sandbox_owner_session_id", sessionId)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id as string,
    slug: (data.slug as string | null) ?? null,
    sourceOrgId: (data.sandbox_source_org_id as string | null) ?? null,
  };
}

/**
 * A sandbox this person still has open in a different auth session (another
 * window, browser or device). Enter asks before replacing it rather than
 * discarding someone's work in a window they may still be using.
 */
export async function findSandboxFromOtherSession(
  serviceClient: SupabaseClient,
  userId: string,
  sessionId: string,
): Promise<{ id: string; startedAt: string | null } | null> {
  const { data, error } = await serviceClient
    .from("organizations")
    .select("id, created_at")
    .eq("workspace_kind", "sandbox")
    .eq("sandbox_owner_user_id", userId)
    .neq("sandbox_owner_session_id", sessionId)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { id: data.id as string, startedAt: (data.created_at as string | null) ?? null };
}

/**
 * Inserts a sandbox under a slug of its own. A request that raced this one may
 * have made it first, and then that one is the answer, already filled.
 */
export async function insertSandboxOrganization(
  serviceClient: SupabaseClient,
  input: { ownerUserId: string; sessionId: string; values: Record<string, unknown> },
): Promise<{ id: string; slug: string; reused: boolean }> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const slug = randomSandboxSlug();
    const { data, error } = await serviceClient
      .from("organizations")
      .insert({
        ...input.values,
        slug,
        workspace_kind: "sandbox",
        sandbox_owner_user_id: input.ownerUserId,
        sandbox_owner_session_id: input.sessionId,
        // Sandboxes are exempt from billing gates, so never inherit
        // subscription state from the source.
        subscription_status: "active",
        trial_ends_at: null,
      })
      .select("id, slug")
      .maybeSingle();
    if (!error && data) {
      return { id: data.id as string, slug: (data.slug as string | null) ?? slug, reused: false };
    }
    if (error && error.code !== "23505") throw error;
    // Two constraints can raise 23505 here: the slug's (retry with a new slug)
    // or organizations_one_active_sandbox_per_user, where a concurrent enter or
    // reset won the race and retrying can't help.
    if (error?.message?.includes("organizations_one_active_sandbox_per_user")) {
      const winner = await findActiveSandboxForUser(
        serviceClient,
        input.ownerUserId,
        input.sessionId,
      );
      if (winner) return { id: winner.id, slug: winner.slug ?? "", reused: true };
    }
    lastError = error;
  }
  throw lastError ?? new Error("Could not allocate a sandbox organization.");
}

/**
 * Create a fresh sandbox organization owned by `actor`, seeded with a clone
 * of the source org's config (focus areas, departments, jobs, shift
 * categories, certifications, roles, absence types, indicator types) and
 * its employees. Returns the new sandbox's id + slug, and any lesson its
 * sample schedule has no example for.
 */
export async function createSandboxForUser(input: {
  serviceClient: SupabaseClient;
  actor: User;
  sessionId: string;
  sourceOrgId: string;
  /** From `getTestSandboxAccess`: what the actor may do in the source organization. */
  access: SandboxAccess;
}): Promise<{ id: string; slug: string; missingLessons: LessonId[] }> {
  const { serviceClient, actor, sessionId, sourceOrgId, access } = input;

  // Copy as much of the source org row as we can so the sandbox feels
  // identical to the real organization. Anything Stripe-, suspension-, or
  // sandbox-specific is replaced below.
  const { data: sourceOrg, error: sourceErr } = await serviceClient
    .from("organizations")
    .select(
      "name, address, address_line_1, address_line_2, address_city, address_state, address_postal_code, address_country, phone, employee_count, logo_url, app_name, meta_description, theme_config, landing_page_config, focus_area_label, certification_label, role_label, department_label, shift_display_mode, show_shift_detail_hover_cards, use_compact_role_certification_labels, open_shift_visibility, staff_see_shift_changes, staff_see_publisher, staff_see_absence_names, timezone, pay_period_start_date, data_retention_days, enforce_conflict_prevention, default_shift_enabled, coverage_rule_config, feature_overrides",
    )
    .eq("id", sourceOrgId)
    .maybeSingle();
  if (sourceErr) throw sourceErr;

  const created = await insertSandboxOrganization(serviceClient, {
    ownerUserId: actor.id,
    sessionId,
    values: {
      name: sourceOrg?.name ? `${sourceOrg.name} (Practice Mode)` : "Practice Mode",
      sandbox_source_org_id: sourceOrgId,
      // Display + label clones
      focus_area_label: sourceOrg?.focus_area_label ?? null,
      certification_label: sourceOrg?.certification_label ?? null,
      role_label: sourceOrg?.role_label ?? null,
      department_label: sourceOrg?.department_label ?? null,
      shift_display_mode: sourceOrg?.shift_display_mode ?? "code",
      show_shift_detail_hover_cards: sourceOrg?.show_shift_detail_hover_cards ?? true,
      use_compact_role_certification_labels:
        sourceOrg?.use_compact_role_certification_labels ?? false,
      ...(sourceOrg?.open_shift_visibility
        ? { open_shift_visibility: sourceOrg.open_shift_visibility }
        : {}),
      staff_see_shift_changes: sourceOrg?.staff_see_shift_changes ?? true,
      staff_see_publisher: sourceOrg?.staff_see_publisher ?? true,
      staff_see_absence_names: sourceOrg?.staff_see_absence_names ?? true,
      timezone: sourceOrg?.timezone ?? "UTC",
      pay_period_start_date: sourceOrg?.pay_period_start_date ?? null,
      // Address + contact (so the sandbox feels like a real org)
      address: sourceOrg?.address ?? "",
      address_line_1: sourceOrg?.address_line_1 ?? "",
      address_line_2: sourceOrg?.address_line_2 ?? "",
      address_city: sourceOrg?.address_city ?? "",
      address_state: sourceOrg?.address_state ?? "",
      address_postal_code: sourceOrg?.address_postal_code ?? "",
      address_country: sourceOrg?.address_country ?? "",
      phone: sourceOrg?.phone ?? "",
      employee_count: sourceOrg?.employee_count ?? null,
      // Branding + presentation
      logo_url: sourceOrg?.logo_url ?? null,
      app_name: sourceOrg?.app_name ?? null,
      meta_description: sourceOrg?.meta_description ?? null,
      theme_config: sourceOrg?.theme_config ?? {},
      landing_page_config: sourceOrg?.landing_page_config ?? {},
      // Operational config
      data_retention_days: sourceOrg?.data_retention_days ?? 365,
      enforce_conflict_prevention: sourceOrg?.enforce_conflict_prevention ?? false,
      default_shift_enabled: sourceOrg?.default_shift_enabled ?? true,
      coverage_rule_config: sourceOrg?.coverage_rule_config ?? {
        mentoredCoverageCreditPercent: 100,
      },
      feature_overrides: sourceOrg?.feature_overrides ?? {},
    },
  });
  const createdOrgId = created.id;
  if (created.reused) return { id: created.id, slug: created.slug, missingLessons: [] };

  let missingLessons: LessonId[];
  try {
    // Clone the source org's structural config and people, the actor among them.
    const { absenceMap } = await cloneOrgIntoSandbox(serviceClient, sourceOrgId, createdOrgId, {
      userId: actor.id,
      access,
    });
    const coverageRuleConfig = await copyDayOffChoice(
      serviceClient,
      createdOrgId,
      normalizeCoverageRuleConfig(sourceOrg?.coverage_rule_config),
      absenceMap,
    );
    missingLessons = await addSampleSchedule(serviceClient, {
      sandboxOrgId: createdOrgId,
      ownerUserId: actor.id,
      publishedBy: await findSamplePublisher(serviceClient, sourceOrgId, actor.id, access),
      timeZone: sourceOrg?.timezone ?? "UTC",
      defaultShiftEnabled: sourceOrg?.default_shift_enabled ?? true,
      coverageRuleConfig,
      lessonsFor: (isOnSchedule) => lessonsOffered(access, isOnSchedule),
    });
  } catch (err) {
    // Best-effort cleanup — if any step after the org insert fails, drop
    // the half-built sandbox so the user isn't left with a broken row.
    await serviceClient.from("organizations").delete().eq("id", createdOrgId);
    throw err;
  }

  return { id: createdOrgId, slug: created.slug, missingLessons };
}

/**
 * Hard-delete every sandbox org owned by `actor`, before Enter or Reset
 * clones a new one: a person holds one live sandbox at a time
 * (`organizations_one_active_sandbox_per_user`). Enter asks first when that
 * sandbox belongs to another session. FK cascades take care of memberships,
 * focus areas, departments, schedule rows, etc.
 */
export async function deleteSandboxForUser(input: {
  serviceClient: SupabaseClient;
  actor: User;
}): Promise<{ deletedCount: number }> {
  const { data: owned, error } = await input.serviceClient
    .from("organizations")
    .select("id")
    .eq("workspace_kind", "sandbox")
    .eq("sandbox_owner_user_id", input.actor.id);
  if (error) throw error;
  if (!owned || owned.length === 0) return { deletedCount: 0 };

  const ids = owned.map((row) => row.id as string);
  const { error: deleteError } = await input.serviceClient
    .from("organizations")
    .delete()
    .in("id", ids);
  if (deleteError) throw deleteError;
  return { deletedCount: ids.length };
}

/**
 * Exit: removes this session's sandbox and any whose session has ended, never
 * one still open in another live session. Exit also runs at sign-in after a
 * second factor and on an organization switch, where deleting every sandbox
 * the person owns ended work open on another device (F-267).
 */
export async function deleteSessionSandboxes(input: {
  serviceClient: SupabaseClient;
  actor: User;
  sessionId: string;
}): Promise<void> {
  const { error } = await input.serviceClient
    .from("organizations")
    .delete()
    .eq("workspace_kind", "sandbox")
    .eq("sandbox_owner_user_id", input.actor.id)
    .eq("sandbox_owner_session_id", input.sessionId);
  if (error) throw error;
  await deleteEndedSessionSandboxes(input.serviceClient, input.actor.id);
}

/**
 * Removes this person's sandboxes whose auth session has ended (migration 136),
 * leaving one still open in a live session. Run at sign-in in place of deleting
 * every sandbox, which discarded work open on another device without warning.
 */
export async function deleteEndedSessionSandboxes(
  serviceClient: SupabaseClient,
  userId: string,
): Promise<number> {
  const { data, error } = await serviceClient.rpc("delete_ended_session_sandboxes", {
    p_user_id: userId,
  });
  if (error) throw error;
  return typeof data === "number" ? data : 0;
}
