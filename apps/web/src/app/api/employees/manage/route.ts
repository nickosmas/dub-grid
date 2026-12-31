import { redirectBodyOrgIds } from "@/app/api/shared/redirect-org-ids";
import { auditOrigin } from "@/lib/audit/origin";
import { orgDb } from "@/lib/db/org-db";
import { NextRequest, NextResponse, after } from "next/server";
import {
  AWAY_WHILE_SUSPENDED_CODE,
  AWAY_WHILE_SUSPENDED_MESSAGE,
  changedElsewhereMessage,
  canMarkInactive,
  FIRST_DAY_INVALID_CODE,
  FIRST_DAY_INVALID_MESSAGE,
  isValidFirstDay,
  NOT_ON_SCHEDULE_CODE,
  NOT_ON_SCHEDULE_MESSAGE,
  withoutColleagueStatus,
} from "@dubgrid/domain";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DbEmployee, DbInvitation, DbScheduleCell } from "@dubgrid/db-types";
import { API_ERRORS } from "@dubgrid/client-errors";
import type { PlatformPermission } from "@dubgrid/authz";
import { scheduleCellStateSchema } from "@dubgrid/contracts";
import type { Employee } from "@/types";
import {
  fetchHiddenPeople,
  fetchHiddenStaffIds,
  requireOrgPermissions,
  resolveEffectiveOrgId,
} from "@/app/api/shared/permissions";
import { withoutHiddenStaff } from "@dubgrid/data-access";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import { refuseRunawayUse } from "@/lib/busy-route-limit";
import { validateCsrfOrigin } from "@/lib/csrf";
import { fetchAssignmentIdByPairMap, fetchShiftChangeResolvers } from "@/app/api/shared/schedule";
import {
  mapNormalizedScheduleCellRowToScheduleEntry,
  redactDraftForViewer,
} from "@/lib/schedule-cells";
import { maskCellRowAbsences, resolveAbsenceNameMask } from "@/lib/server/absence-visibility";
import { employeeToRow, rowToEmployee, rowToInvitation } from "@/lib/db/mappers";
import { EMPLOYEE_COLS, fetchAllRows } from "@/lib/db/shared";
import { getEmployeeContactConflict } from "@/lib/employee-contact-conflicts";
import {
  getLoginEmailChange,
  LINKED_EMAIL_OWNER_ONLY_MESSAGE,
  LINKED_EMAIL_REQUIRED_MESSAGE,
} from "@/features/employees/server/login-email";
import { fetchOrgToday } from "@/features/employees/server/org-today";
import {
  clearFocusAreaShiftsAfterSave,
  planFocusAreaShifts,
  type FocusAreaShiftsPlan,
} from "@/features/employees/server/focus-area-shifts";
import { apiErrorResponse } from "@/lib/error-handling";
import logger from "@/lib/logger";
import { readJsonBody } from "@/lib/request-body";
import {
  buildStaffValidationErrorResponse,
  employeeEmploymentTypeSchema,
  getStaffFieldErrorsFromZod,
  normalizeStaffTextFields,
  validateStaffOrgReferences,
} from "@/lib/staff-validation";
import {
  optionalStaffEmailSchema,
  optionalUsPhoneSchema,
  staffNameSchema,
  staffNotesSchema,
} from "@dubgrid/contracts";
import {
  fetchMobileManagementMembershipRowsByUserIds,
  fetchMobilePendingInvitationRowByEmployeeId,
} from "@dubgrid/data-access";
import { dispatchNotificationEvent } from "@/features/notifications/server/events";
import { reorderSeniority } from "@/features/employees/server/reorder-seniority";
import { insertEmployees, MAX_EMPLOYEE_BATCH } from "@/features/employees/server/insert-employees";
import { enrichAuditRows } from "@/lib/audit/enrich";
import { forOrganizationReaders } from "@/lib/audit/support-access";
import { withShiftChanges } from "@/lib/audit/shift-changes";
import { fetchNoteTypeNames } from "@/lib/audit/note-names";
import {
  buildEmployeeActivityRows,
  fetchEmployeeAuditRows,
  fetchEmployeeRoleChanges,
  type EmployeeActivitySubject,
  type EmployeeInvitationRow,
} from "@/lib/audit/employee-activity";
import { mirrorManagerRenameToAccount } from "@/features/employees/server/account-name";

export const dynamic = "force-dynamic";

function getRequestIp(req: NextRequest): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  return forwarded.split(",")[0]?.trim() || null;
}

type OrgPermissionPredicate = Parameters<typeof requireOrgPermissions>[2];

function requireEmployeeSetupPermissions(
  req: NextRequest,
  orgId: string,
  isAllowed: OrgPermissionPredicate,
  platformPermission?: PlatformPermission,
) {
  return requireOrgPermissions(req, orgId, isAllowed, {
    allowDuringSetup: true,
    platformPermission,
  });
}

// Mirrors the role_change_log read policy: super admins and admins of the org.
// Admins additionally need the per-person details permission the page itself
// requires, so the timeline never shows more than the profile around it.
const canViewEmployeeActivity: OrgPermissionPredicate = (permissions) =>
  permissions.isGridmaster ||
  permissions.isSuperAdmin ||
  (permissions.role === "admin" && permissions.canViewEmployeeDetails);

const employeeStatusSchema = z.enum(["active", "inactive", "removed"]);
const mapEntrySchema = z.array(z.tuple([z.number().int(), z.string()]));

const employeeSchema = z.object({
  id: z.guid(),
  firstName: staffNameSchema,
  lastName: staffNameSchema,
  employmentType: employeeEmploymentTypeSchema,
  status: employeeStatusSchema,
  statusChangedAt: z.string().datetime({ offset: true }).nullable(),
  statusNote: z.string(),
  certificationId: z.number().int().nullable(),
  roleIds: z.array(z.number().int()),
  seniority: z.number().int(),
  focusAreaIds: z.array(z.number().int()),
  phone: optionalUsPhoneSchema,
  email: optionalStaffEmailSchema,
  contactNotes: staffNotesSchema,
  archivedAt: z.string().datetime({ offset: true }).nullable().optional(),
  userId: z.guid().nullable(),
  departmentIds: z.array(z.number().int()),
  deptAdminIds: z.array(z.number().int()),
  version: z.number().int().nonnegative(),
  /** Their first day (51g4); left out, a save keeps the one they have. */
  firstDay: z.string().date().nullable().optional(),
});

/** A new or changed first day must be from today up to a year ahead (51g4). */
async function refuseInvalidFirstDay(
  serviceClient: SupabaseClient,
  orgId: string,
  firstDay: string | null | undefined,
): Promise<NextResponse | null> {
  if (!firstDay || isValidFirstDay(firstDay, await fetchOrgToday(serviceClient, orgId))) {
    return null;
  }
  return NextResponse.json(
    { error: FIRST_DAY_INVALID_MESSAGE, code: FIRST_DAY_INVALID_CODE },
    { status: 400 },
  );
}

const employeeCreateSchema = employeeSchema.omit({ id: true });

const MAX_REORDER_ROWS = 2000;
// Parallel writes per round; enough to save a large roster quickly without
// opening hundreds of connections at once.
const REORDER_WRITE_CHUNK = 25;

const requestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("fetchEmployees"),
    orgId: z.guid(),
    statuses: z.array(employeeStatusSchema).optional(),
  }),
  z.object({
    action: z.literal("insertEmployee"),
    orgId: z.guid(),
    employee: employeeCreateSchema,
  }),
  z.object({
    action: z.literal("updateEmployee"),
    orgId: z.guid(),
    employee: employeeSchema,
    expectedVersion: z.number().int().nonnegative().optional(),
    /** What to do with their upcoming shifts in focus areas they come off (51i). */
    focusAreaShifts: z.enum(["clear", "keep"]).optional(),
  }),
  z.object({
    action: z.literal("insertEmployees"),
    orgId: z.guid(),
    employees: z
      .array(employeeCreateSchema.omit({ seniority: true }))
      .min(1)
      .max(MAX_EMPLOYEE_BATCH),
  }),
  z.object({
    action: z.literal("reorderSeniority"),
    orgId: z.guid(),
    /** Only the people whose place changed, each at the version the manager saw. */
    order: z
      .array(
        z.object({
          id: z.guid(),
          seniority: z.number().int(),
          version: z.number().int().nonnegative(),
        }),
      )
      .min(1)
      .max(MAX_REORDER_ROWS),
  }),
  z.object({
    action: z.literal("fetchEmployeeById"),
    orgId: z.guid(),
    employeeId: z.guid(),
  }),
  z.object({
    action: z.literal("fetchEmployeeByUserId"),
    orgId: z.guid(),
    userId: z.guid(),
  }),
  z.object({
    action: z.literal("fetchEmployeeShifts"),
    orgId: z.guid(),
    employeeId: z.guid(),
    assignmentLabels: mapEntrySchema,
    absenceTypeLabels: mapEntrySchema.optional(),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
  }),
  z.object({
    action: z.literal("fetchEmployeeHasStarted"),
    orgId: z.guid(),
    employeeId: z.guid(),
  }),
  z.object({
    action: z.literal("fetchEmployeeInvitations"),
    orgId: z.guid(),
    employeeId: z.guid(),
  }),
  z.object({
    action: z.literal("fetchEmployeeActivity"),
    orgId: z.guid(),
    employeeId: z.guid(),
  }),
]);

const MAX_RANGE_DAYS = 366;

/**
 * A person joined on the day their membership was created, which for an
 * invited person is the day they accepted. Read by organization rather than by
 * an in() list of user ids, which a large roster would push past URL limits.
 */
async function attachJoinedDates(
  serviceClient: SupabaseClient,
  orgId: string,
  employees: Employee[],
): Promise<Employee[]> {
  const joinedByUserId = new Map<string, string>();
  if (employees.some((employee) => employee.userId)) {
    const memberships = await fetchAllRows<{ user_id: string; joined_at: string }>((from, to) =>
      orgDb(serviceClient, orgId)
        .query("organization_memberships", (rows) => rows.select("user_id, joined_at"))
        .order("user_id")
        .range(from, to),
    );
    for (const membership of memberships) {
      joinedByUserId.set(membership.user_id, membership.joined_at);
    }
  }
  return employees.map((employee) => ({
    ...employee,
    joinedAt: (employee.userId && joinedByUserId.get(employee.userId)) || null,
  }));
}

/** The single-person form of `attachJoinedDates`: one membership read. */
async function attachJoinedDate(
  serviceClient: SupabaseClient,
  orgId: string,
  employee: Employee,
): Promise<Employee> {
  if (!employee.userId) return { ...employee, joinedAt: null };
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("organization_memberships", (rows) => rows.select("joined_at"))
    .eq("user_id", employee.userId)
    .maybeSingle();
  if (error) throw error;
  return { ...employee, joinedAt: (data as { joined_at: string } | null)?.joined_at ?? null };
}

// View-only callers (canViewStaff but neither canViewEmployeeDetails nor
// canManageEmployees, and not super_admin/gridmaster) get the same masked
// payload the mobile person endpoint returns to non-managers.
function isEmployeeDetailViewer(permissions: {
  isGridmaster: boolean;
  isSuperAdmin: boolean;
  canViewEmployeeDetails: boolean;
  canManageEmployees: boolean;
}): boolean {
  return (
    permissions.isGridmaster ||
    permissions.isSuperAdmin ||
    permissions.canViewEmployeeDetails ||
    permissions.canManageEmployees
  );
}

// Management users appear in everyone's directory, but their profile data is
// reserved for staff managers (mirrors the mobile person endpoint and the
// Members/Management list gate).
function canViewManagementProfiles(permissions: {
  isGridmaster: boolean;
  isSuperAdmin: boolean;
  canManageEmployees: boolean;
}): boolean {
  return permissions.isGridmaster || permissions.isSuperAdmin || permissions.canManageEmployees;
}

async function isManagementEmployee(
  serviceClient: SupabaseClient,
  orgId: string,
  employee: Pick<Employee, "id" | "userId">,
): Promise<boolean> {
  if (employee.userId) {
    const memberships = await fetchMobileManagementMembershipRowsByUserIds(serviceClient, orgId, [
      employee.userId,
    ]);
    if (memberships.some((membership) => membership.department_ids.length > 0)) {
      return true;
    }
  }

  const pendingInvitation = await fetchMobilePendingInvitationRowByEmployeeId(
    serviceClient,
    orgId,
    employee.id,
  );
  return (pendingInvitation?.department_ids ?? []).length > 0;
}

function maskEmployeeForViewer(employee: Employee, callerUserId: string): Employee {
  // Preserve userId on the caller's own row so the dashboard / schedule can
  // still locate it (the caller already knows their own auth id; suppressing
  // it here just breaks self-lookup). Other rows get the link nulled so
  // view-only callers can't map an employee → an auth account.
  const isSelf = employee.userId === callerUserId;
  return {
    // A colleague's status (Away, suspended, leaving, starting) is for the
    // people who act on it; your own row keeps yours.
    ...(isSelf ? employee : withoutColleagueStatus(employee)),
    contactNotes: "",
    statusNote: "",
    deptAdminIds: [],
    userId: isSelf ? employee.userId : null,
    // A coworker's email and phone are personal contact details, not roster
    // facts: care staff are invited on personal addresses and personal mobiles.
    // Withholding them from view-only callers matches what the mobile people
    // endpoint has always done (packages/mobile-api-core/src/read.ts). Your own
    // row keeps them, for the same reason userId survives above.
    email: isSelf ? employee.email : "",
    phone: isSelf ? employee.phone : "",
    // A joined date says the person has an account, which the nulled userId
    // above exists to withhold.
    joinedAt: isSelf ? employee.joinedAt : null,
    // HR facts for staff managers only (owner, 2026-11-14). Undefined leaves
    // them out of the JSON rather than sending a value to mistake for theirs.
    employeeNumber: isSelf ? employee.employeeNumber : undefined,
    employmentType: isSelf ? employee.employmentType : undefined,
  };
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

type EmployeeProfileFields = Pick<
  Employee,
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "contactNotes"
  | "employmentType"
  | "certificationId"
  | "seniority"
  | "roleIds"
  | "focusAreaIds"
  | "departmentIds"
  | "deptAdminIds"
>;

function diffEmployeeProfileFields(
  before: EmployeeProfileFields,
  after: EmployeeProfileFields,
): string[] {
  const fields: string[] = [];
  if (before.firstName !== after.firstName) fields.push("firstName");
  if (before.lastName !== after.lastName) fields.push("lastName");
  if (before.email !== after.email) fields.push("email");
  if (before.phone !== after.phone) fields.push("phone");
  if (before.contactNotes !== after.contactNotes) fields.push("contactNotes");
  if (before.employmentType !== after.employmentType) fields.push("employmentType");
  if (before.certificationId !== after.certificationId) fields.push("certification");
  if (before.seniority !== after.seniority) fields.push("seniority");
  if (JSON.stringify([...before.roleIds].sort()) !== JSON.stringify([...after.roleIds].sort()))
    fields.push("roles");
  if (
    JSON.stringify([...before.focusAreaIds].sort()) !==
    JSON.stringify([...after.focusAreaIds].sort())
  )
    fields.push("focusAreas");
  if (
    JSON.stringify([...before.departmentIds].sort()) !==
    JSON.stringify([...after.departmentIds].sort())
  )
    fields.push("departments");
  if (
    JSON.stringify([...before.deptAdminIds].sort()) !==
    JSON.stringify([...after.deptAdminIds].sort())
  )
    fields.push("departmentAdmin");
  return fields;
}

type EmployeeAuditReferenceLabels = {
  certifications: Map<number, string>;
  departments: Map<number, string>;
  focusAreas: Map<number, string>;
  roles: Map<number, string>;
};

async function fetchEmployeeAuditReferenceLabels(
  serviceClient: SupabaseClient,
  orgId: string,
  before: EmployeeProfileFields,
  after: EmployeeProfileFields,
  changedFields: string[],
): Promise<EmployeeAuditReferenceLabels> {
  const ids = {
    certifications: changedFields.includes("certification")
      ? [before.certificationId, after.certificationId].filter((id): id is number => id !== null)
      : [],
    departments: changedFields.some(
      (field) => field === "departments" || field === "departmentAdmin",
    )
      ? [
          ...before.departmentIds,
          ...before.deptAdminIds,
          ...after.departmentIds,
          ...after.deptAdminIds,
        ]
      : [],
    focusAreas: changedFields.includes("focusAreas")
      ? [...before.focusAreaIds, ...after.focusAreaIds]
      : [],
    roles: changedFields.includes("roles") ? [...before.roleIds, ...after.roleIds] : [],
  };

  const fetchLabels = async (
    table: "certifications" | "departments" | "focus_areas" | "organization_roles",
    tableIds: number[],
  ) => {
    if (tableIds.length === 0) return new Map<number, string>();
    const { data, error } = await orgDb(serviceClient, orgId)
      .query(table, (rows) => rows.select("id, name"))
      .in("id", [...new Set(tableIds)]);
    if (error) throw error;
    return new Map((data ?? []).map((row) => [row.id as number, row.name as string] as const));
  };

  const [certifications, departments, focusAreas, roles] = await Promise.all([
    fetchLabels("certifications", ids.certifications),
    fetchLabels("departments", ids.departments),
    fetchLabels("focus_areas", ids.focusAreas),
    fetchLabels("organization_roles", ids.roles),
  ]);
  return { certifications, departments, focusAreas, roles };
}

function employeeAuditReferenceValues(
  before: EmployeeProfileFields,
  after: EmployeeProfileFields,
  labels: EmployeeAuditReferenceLabels,
  changedFields: string[],
): { from: Record<string, unknown>; to: Record<string, unknown> } {
  const from: Record<string, unknown> = {};
  const to: Record<string, unknown> = {};
  const names = (ids: number[], labelsById: Map<number, string>) =>
    ids.map((id) => labelsById.get(id) ?? "Unavailable reference");

  if (changedFields.includes("certification")) {
    from.certification =
      before.certificationId === null
        ? null
        : (labels.certifications.get(before.certificationId) ?? "Unavailable reference");
    to.certification =
      after.certificationId === null
        ? null
        : (labels.certifications.get(after.certificationId) ?? "Unavailable reference");
  }
  if (changedFields.includes("roles")) {
    from.roles = names(before.roleIds, labels.roles);
    to.roles = names(after.roleIds, labels.roles);
  }
  if (changedFields.includes("focusAreas")) {
    from.focusAreas = names(before.focusAreaIds, labels.focusAreas);
    to.focusAreas = names(after.focusAreaIds, labels.focusAreas);
  }
  if (changedFields.includes("departments")) {
    from.departments = names(before.departmentIds, labels.departments);
    to.departments = names(after.departmentIds, labels.departments);
  }
  if (changedFields.includes("departmentAdmin")) {
    from.departmentAdmin = names(before.deptAdminIds, labels.departments);
    to.departmentAdmin = names(after.deptAdminIds, labels.departments);
  }
  return { from, to };
}

async function fetchLatestEmployee(
  serviceClient: SupabaseClient,
  orgId: string,
  employeeId: string,
): Promise<Employee | null> {
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("employees", (rows) => rows.select(EMPLOYEE_COLS))
    .eq("id", employeeId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data ? rowToEmployee(data as DbEmployee) : null;
}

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
    return buildStaffValidationErrorResponse(getStaffFieldErrorsFromZod(parsed.error));
  }

  const data = parsed.data;

  // Redirect body.orgId to the sandbox if the caller is in sandbox
  // mode. Without this, the per-case auth checks below validate against
  // the sandbox while the downstream queries (`.eq("org_id", data.orgId)`,
  // `employeeToRow(..., data.orgId)`, etc.) target the real organization —
  // the same data-leak class fixed in /api/settings/config.
  {
    const auth = await requireAuthenticatedUser(req);
    if (!("response" in auth)) {
      const refusal = await refuseRunawayUse("employees-manage", auth.user.id);
      if (refusal) return refusal;
      redirectBodyOrgIds(data, await resolveEffectiveOrgId(req, auth.user.id, data.orgId));
    }
  }

  try {
    switch (data.action) {
      case "fetchEmployees": {
        const auth = await requireEmployeeSetupPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            permissions.canViewStaff ||
            permissions.canManageEmployees,
          "people.record.read",
        );
        if ("response" in auth) {
          return auth.response;
        }

        const isManager = isEmployeeDetailViewer(auth.permissions);
        const includesTerminated = data.statuses?.includes("removed");
        const hiddenUserIds = await fetchHiddenPeople(auth);

        // A single unpaged query here would silently truncate at PostgREST's
        // max_rows cap (200 OK, rows just missing) once an org has more
        // employees than the configured limit — "removed" (terminated) rows
        // accumulate forever and never get deleted, so a long-running org can
        // realistically cross that cap. fetchAllRows paginates past it
        // regardless of what the cap is set to. Each page must build a FRESH
        // query (Supabase builders are single-use once awaited).
        const buildPage = (from: number, to: number) => {
          let query = orgDb(auth.serviceClient, data.orgId).query("employees", (rows) =>
            rows.select(EMPLOYEE_COLS),
          );
          if (!includesTerminated) {
            query = query.is("archived_at", null);
          }
          if (data.statuses && data.statuses.length > 0) {
            query = query.in("status", data.statuses);
          }
          // View-only callers see everyone on staff, Away included (shown to
          // them as Active), matching the mobile /people endpoint.
          if (!isManager) {
            query = query.in("status", ["active", "inactive"]);
          }
          return withoutHiddenStaff(query, hiddenUserIds)
            .order("seniority")
            .order("id")
            .range(from, to);
        };

        const rows = await fetchAllRows<DbEmployee>(buildPage);

        const mapped = await attachJoinedDates(
          auth.serviceClient,
          data.orgId,
          rows.map(rowToEmployee),
        );
        return NextResponse.json({
          employees: isManager
            ? mapped
            : mapped.map((e) => maskEmployeeForViewer(e, auth.actor.id)),
        });
      }

      case "insertEmployee": {
        const auth = await requireEmployeeSetupPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canManageEmployees,
        );
        if ("response" in auth) {
          return auth.response;
        }

        const referenceErrors = await validateStaffOrgReferences(auth.serviceClient, data.orgId, {
          certificationId: data.employee.certificationId,
          departmentIds: data.employee.departmentIds,
          deptAdminIds: data.employee.deptAdminIds,
          focusAreaIds: data.employee.focusAreaIds,
          requireFocusArea: true,
          roleIds: data.employee.roleIds,
        });
        if (Object.keys(referenceErrors).length > 0) {
          return buildStaffValidationErrorResponse(referenceErrors);
        }
        const firstDayRefusal = await refuseInvalidFirstDay(
          auth.serviceClient,
          data.orgId,
          data.employee.firstDay,
        );
        if (firstDayRefusal) return firstDayRefusal;

        const { data: row, error } = await orgDb(auth.serviceClient, data.orgId)
          .insert("employees", employeeToRow(data.employee, data.orgId))
          .select(EMPLOYEE_COLS)
          .single();
        if (error) {
          throw error;
        }

        const insertedRow = row as DbEmployee;
        after(() =>
          dispatchNotificationEvent(auth.actor.id, {
            action: "employee_created",
            orgId: data.orgId,
            empId: insertedRow.id,
          }),
        );

        const { error: createAuditError } = await auth.serviceClient.from("audit_log").insert({
          ...(await auditOrigin()),
          org_id: data.orgId,
          actor_id: auth.actor.id,
          actor_email: auth.actor.email ?? null,
          action: "employee.created",
          resource_type: "employee",
          resource_id: insertedRow.id,
          details: {
            firstName: data.employee.firstName,
            lastName: data.employee.lastName,
            ...(data.employee.firstDay ? { firstDay: data.employee.firstDay } : {}),
          },
          ip_address: getRequestIp(req),
          user_agent: req.headers.get("user-agent"),
        });
        if (createAuditError) {
          logger.error(
            { error: createAuditError, orgId: data.orgId, empId: insertedRow.id },
            "Employee create audit log write failed",
          );
        }

        return NextResponse.json({
          employee: rowToEmployee(insertedRow),
        });
      }

      case "insertEmployees": {
        const auth = await requireEmployeeSetupPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canManageEmployees,
          "organizations.manage",
        );
        if ("response" in auth) {
          return auth.response;
        }

        const outcome = await insertEmployees({
          serviceClient: auth.serviceClient,
          orgId: data.orgId,
          actor: auth.actor,
          employees: data.employees,
          ip: getRequestIp(req),
          userAgent: req.headers.get("user-agent"),
        });
        return "response" in outcome ? outcome.response : NextResponse.json(outcome);
      }

      case "updateEmployee": {
        const auth = await requireEmployeeSetupPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canManageEmployees,
          "people.record.manage",
        );
        if ("response" in auth) {
          return auth.response;
        }

        // The stored row says who this person is linked to. `userId` in the
        // body is the client's copy and could name any account on the platform.
        const previousRow = await fetchLatestEmployee(
          auth.serviceClient,
          data.orgId,
          data.employee.id,
        );
        const linkedUserId = previousRow?.userId ?? null;

        // Someone with management access doesn't need at least one focus
        // area to fall back on — they can come off the schedule entirely and
        // keep managing. Only require it when they have no management
        // department assignment of their own.
        const managementMembership = linkedUserId
          ? await fetchMobileManagementMembershipRowsByUserIds(auth.serviceClient, data.orgId, [
              linkedUserId,
            ])
          : [];
        const hasManagementAccess = (managementMembership[0]?.department_ids?.length ?? 0) > 0;

        const referenceErrors = await validateStaffOrgReferences(auth.serviceClient, data.orgId, {
          certificationId: data.employee.certificationId,
          departmentIds: data.employee.departmentIds,
          deptAdminIds: data.employee.deptAdminIds,
          focusAreaIds: data.employee.focusAreaIds,
          requireFocusArea: !hasManagementAccess,
          roleIds: data.employee.roleIds,
          currentCertificationId: previousRow?.certificationId,
          current: previousRow ?? undefined,
        });
        if (Object.keys(referenceErrors).length > 0) {
          return buildStaffValidationErrorResponse(referenceErrors);
        }

        const normalizedFields = normalizeStaffTextFields({
          firstName: data.employee.firstName,
          lastName: data.employee.lastName,
          optionalEmail: data.employee.email,
          phone: data.employee.phone,
          contactNotes: data.employee.contactNotes,
        });

        const nextEmployee = {
          ...data.employee,
          userId: linkedUserId,
          firstName: normalizedFields.firstName ?? data.employee.firstName,
          lastName: normalizedFields.lastName ?? data.employee.lastName,
          phone: normalizedFields.phone ?? data.employee.phone,
          email: normalizedFields.optionalEmail ?? data.employee.email,
          contactNotes: normalizedFields.contactNotes ?? data.employee.contactNotes,
        };

        const changedProfileFields = previousRow
          ? diffEmployeeProfileFields(previousRow, nextEmployee)
          : [];
        const firstDayChanged =
          nextEmployee.firstDay !== undefined &&
          (nextEmployee.firstDay ?? null) !== (previousRow?.firstDay ?? null);
        if (firstDayChanged) {
          const firstDayRefusal = await refuseInvalidFirstDay(
            auth.serviceClient,
            data.orgId,
            nextEmployee.firstDay,
          );
          if (firstDayRefusal) return firstDayRefusal;
        }

        if (
          nextEmployee.status === "inactive" &&
          previousRow?.status !== "inactive" &&
          !canMarkInactive(nextEmployee.focusAreaIds)
        ) {
          return NextResponse.json(
            { error: NOT_ON_SCHEDULE_MESSAGE, code: NOT_ON_SCHEDULE_CODE },
            { status: 400 },
          );
        }

        // Leaving Active ends a suspension in the database (109), as on the status route.
        if (
          nextEmployee.status === "inactive" &&
          previousRow?.status === "active" &&
          previousRow.suspendedAt
        ) {
          return NextResponse.json(
            { error: AWAY_WHILE_SUSPENDED_MESSAGE, code: AWAY_WHILE_SUSPENDED_CODE },
            { status: 400 },
          );
        }

        // Asked before anything is written, the login email change included.
        const focusAreaShiftsPlan: FocusAreaShiftsPlan = previousRow
          ? await planFocusAreaShifts(auth.serviceClient, {
              orgId: data.orgId,
              employeeId: nextEmployee.id,
              before: previousRow.focusAreaIds,
              after: nextEmployee.focusAreaIds,
              decision: data.focusAreaShifts,
            })
          : { clear: [] };
        if (focusAreaShiftsPlan.refuse) {
          return NextResponse.json(focusAreaShiftsPlan.refuse, { status: 409 });
        }

        // The staff email is the sign-in email, and whoever sets it can reset
        // the password. So it changes only on the person's own profile, where
        // both addresses confirm, or through support: never from a staff record.
        if (linkedUserId && !nextEmployee.email?.trim()) {
          return buildStaffValidationErrorResponse({ email: LINKED_EMAIL_REQUIRED_MESSAGE });
        }
        if (
          getLoginEmailChange({
            userId: linkedUserId,
            previousEmail: previousRow?.email,
            nextEmail: nextEmployee.email,
          })
        ) {
          return buildStaffValidationErrorResponse({ email: LINKED_EMAIL_OWNER_ONLY_MESSAGE });
        }
        const expectedVersion = data.expectedVersion ?? nextEmployee.version;
        const referenceAuditValues =
          previousRow && changedProfileFields.length > 0
            ? employeeAuditReferenceValues(
                previousRow,
                nextEmployee,
                await fetchEmployeeAuditReferenceLabels(
                  auth.serviceClient,
                  data.orgId,
                  previousRow,
                  nextEmployee,
                  changedProfileFields,
                ),
                changedProfileFields,
              )
            : { from: {}, to: {} };

        const query = orgDb(auth.serviceClient, data.orgId)
          .query("employees", (rows) =>
            rows.update({
              ...employeeToRow(nextEmployee, data.orgId),
              version: expectedVersion + 1,
            }),
          )
          .eq("id", nextEmployee.id)
          .eq("version", expectedVersion);

        const { data: updatedRow, error } = await query.select(EMPLOYEE_COLS).maybeSingle();
        if (error) {
          throw error;
        }

        if (!updatedRow) {
          const latestEmployee = await fetchLatestEmployee(
            auth.serviceClient,
            data.orgId,
            nextEmployee.id,
          );
          return NextResponse.json(
            {
              error: changedElsewhereMessage("their details"),
              code: "EMPLOYEE_CONFLICT",
              employee: latestEmployee,
            },
            { status: 409 },
          );
        }

        await mirrorManagerRenameToAccount(auth.serviceClient, {
          userId: linkedUserId,
          orgId: data.orgId,
          firstName: nextEmployee.firstName,
          lastName: nextEmployee.lastName,
        });

        if (previousRow) {
          if (previousRow.status !== nextEmployee.status) {
            after(() =>
              dispatchNotificationEvent(auth.actor.id, {
                action: "employee_status_changed",
                orgId: data.orgId,
                empId: nextEmployee.id,
                fromStatus: previousRow.status,
                toStatus: nextEmployee.status,
              }),
            );
          }
          // Seniority and contact notes are kept by managers and hidden from the
          // person, so neither ever alerts them.
          const alertFields = changedProfileFields.filter(
            (field) => field !== "seniority" && field !== "contactNotes",
          );
          if (alertFields.length > 0) {
            after(() =>
              dispatchNotificationEvent(auth.actor.id, {
                action: "employee_profile_changed",
                orgId: data.orgId,
                empId: nextEmployee.id,
                fields: alertFields,
              }),
            );
          }

          const statusChanged = previousRow.status !== nextEmployee.status;
          const changedFields = [
            ...changedProfileFields,
            ...(statusChanged ? ["status"] : []),
            ...(firstDayChanged ? ["firstDay"] : []),
          ];

          if (changedFields.length > 0) {
            const from: Record<string, unknown> = { ...referenceAuditValues.from };
            const to: Record<string, unknown> = { ...referenceAuditValues.to };
            if (changedFields.includes("firstName")) {
              from.firstName = previousRow.firstName;
              to.firstName = nextEmployee.firstName;
            }
            if (changedFields.includes("lastName")) {
              from.lastName = previousRow.lastName;
              to.lastName = nextEmployee.lastName;
            }
            if (changedFields.includes("email")) {
              from.email = previousRow.email;
              to.email = nextEmployee.email;
            }
            if (changedFields.includes("phone")) {
              from.phone = previousRow.phone;
              to.phone = nextEmployee.phone;
            }
            if (changedFields.includes("contactNotes")) {
              from.contactNotes = previousRow.contactNotes;
              to.contactNotes = nextEmployee.contactNotes;
            }
            if (changedFields.includes("employmentType")) {
              from.employmentType = previousRow.employmentType;
              to.employmentType = nextEmployee.employmentType;
            }
            if (changedFields.includes("seniority")) {
              from.seniority = previousRow.seniority;
              to.seniority = nextEmployee.seniority;
            }
            if (statusChanged) {
              from.status = previousRow.status;
              to.status = nextEmployee.status;
            }
            if (firstDayChanged) {
              from.firstDay = previousRow.firstDay ?? null;
              to.firstDay = nextEmployee.firstDay ?? null;
            }

            const { error: updateAuditError } = await auth.serviceClient.from("audit_log").insert({
              ...(await auditOrigin()),
              org_id: data.orgId,
              actor_id: auth.actor.id,
              actor_email: auth.actor.email ?? null,
              action: "employee.updated",
              resource_type: "employee",
              resource_id: nextEmployee.id,
              details: {
                firstName: nextEmployee.firstName,
                lastName: nextEmployee.lastName,
                changedFields,
                from,
                to,
              },
              ip_address: getRequestIp(req),
              user_agent: req.headers.get("user-agent"),
            });
            if (updateAuditError) {
              logger.error(
                { error: updateAuditError, orgId: data.orgId, empId: nextEmployee.id },
                "Employee update audit log write failed",
              );
            }
          }
        }

        // After the update's own audit row, so the activity log reads in order.
        const focusAreaShiftsResult = await clearFocusAreaShiftsAfterSave(auth.serviceClient, {
          orgId: data.orgId,
          employeeId: nextEmployee.id,
          firstName: nextEmployee.firstName,
          lastName: nextEmployee.lastName,
          areas: focusAreaShiftsPlan.clear,
          actor: { id: auth.actor.id, email: auth.actor.email ?? null },
          ipAddress: getRequestIp(req),
          userAgent: req.headers.get("user-agent"),
        });

        return NextResponse.json({
          employee: rowToEmployee(updatedRow as DbEmployee),
          ...(focusAreaShiftsResult.notCleared
            ? { focusAreaShiftsNotCleared: focusAreaShiftsResult.notCleared }
            : {}),
        });
      }

      case "reorderSeniority": {
        const auth = await requireEmployeeSetupPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canManageEmployees,
        );
        if ("response" in auth) {
          return auth.response;
        }

        const result = await reorderSeniority(auth.serviceClient, data.orgId, data.order);
        if (result.kind === "conflict") {
          return NextResponse.json(
            { error: changedElsewhereMessage("the order"), code: "EMPLOYEE_CONFLICT" },
            { status: 409 },
          );
        }
        if (result.kind === "missing") {
          return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
        }

        // One row per person, as a single save writes; the activity log
        // shows the run as one entry. A seniority change sends no alert: it
        // is the order managers keep, not something about the person.
        const origin = await auditOrigin();
        const { error: reorderAuditError } = await auth.serviceClient.from("audit_log").insert(
          result.changed.map(({ before, after }) => ({
            ...origin,
            org_id: data.orgId,
            actor_id: auth.actor.id,
            actor_email: auth.actor.email ?? null,
            action: "employee.updated",
            resource_type: "employee",
            resource_id: after.id,
            details: {
              firstName: after.firstName,
              lastName: after.lastName,
              changedFields: ["seniority"],
              from: { seniority: before.seniority },
              to: { seniority: after.seniority },
            },
            ip_address: getRequestIp(req),
            user_agent: req.headers.get("user-agent"),
          })),
        );
        if (reorderAuditError) {
          logger.error(
            { error: reorderAuditError, orgId: data.orgId },
            "Seniority reorder audit log write failed",
          );
        }

        return NextResponse.json({ employees: result.changed.map(({ after }) => after) });
      }

      case "fetchEmployeeById": {
        const auth = await requireEmployeeSetupPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            permissions.canViewEmployeeDetails ||
            permissions.canManageEmployees ||
            permissions.canViewStaff,
        );
        if ("response" in auth) {
          return auth.response;
        }

        const latest = await fetchLatestEmployee(auth.serviceClient, data.orgId, data.employeeId);
        const employee = latest
          ? await attachJoinedDate(auth.serviceClient, data.orgId, latest)
          : null;

        // An Admin's basic profile is anyone's to see; their full record
        // stays with staff managers.
        const basicProfileOnly =
          !isEmployeeDetailViewer(auth.permissions) ||
          (employee != null &&
            employee.userId !== auth.actor.id &&
            !canViewManagementProfiles(auth.permissions) &&
            (await isManagementEmployee(auth.serviceClient, data.orgId, employee)));

        if (basicProfileOnly) {
          // Mirror the mobile person endpoint: view-only callers see anyone
          // still on staff, with sensitive fields stripped.
          if (!employee || employee.status === "removed") {
            return NextResponse.json({ employee: null });
          }
          return NextResponse.json({
            employee: maskEmployeeForViewer(employee, auth.actor.id),
          });
        }

        return NextResponse.json({ employee });
      }

      case "fetchEmployeeByUserId": {
        const auth = await requireEmployeeSetupPermissions(req, data.orgId, () => true);
        if ("response" in auth) {
          return auth.response;
        }

        const canReadOtherEmployees =
          auth.permissions.isGridmaster ||
          auth.permissions.isSuperAdmin ||
          auth.permissions.canViewEmployeeDetails ||
          auth.permissions.canManageEmployees;
        if (!canReadOtherEmployees && auth.actor.id !== data.userId) {
          return NextResponse.json(
            { error: API_ERRORS.CANNOT_VIEW_EMPLOYEE_DETAILS },
            { status: 403 },
          );
        }

        const { data: row, error } = await orgDb(auth.serviceClient, data.orgId)
          .query("employees", (rows) => rows.select(EMPLOYEE_COLS))
          .eq("user_id", data.userId)
          .maybeSingle();
        if (error) {
          throw error;
        }

        const employee = row ? rowToEmployee(row as DbEmployee) : null;

        if (
          employee &&
          auth.actor.id !== data.userId &&
          !canViewManagementProfiles(auth.permissions) &&
          (await isManagementEmployee(auth.serviceClient, data.orgId, employee))
        ) {
          // An Admin's basic profile, as fetchEmployeeById gives it.
          return NextResponse.json({
            employee:
              employee.status === "removed" ? null : maskEmployeeForViewer(employee, auth.actor.id),
          });
        }

        return NextResponse.json({ employee });
      }

      case "fetchEmployeeHasStarted": {
        const auth = await requireEmployeeSetupPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster || permissions.isSuperAdmin || permissions.canManageEmployees,
          "people.record.read",
        );
        if ("response" in auth) {
          return auth.response;
        }

        // Started means a worked shift on or before today; an absence alone doesn't count.
        const { data: worked, error: workedError } = await orgDb(auth.serviceClient, data.orgId)
          .query("schedule_cells", (rows) =>
            rows.select(
              "id, snapshots:schedule_cell_snapshots!inner(segments:schedule_cell_segments!inner(id))",
            ),
          )
          .eq("emp_id", data.employeeId)
          .lte("date", await fetchOrgToday(auth.serviceClient, data.orgId))
          .limit(1);
        if (workedError) throw workedError;
        return NextResponse.json({ started: (worked ?? []).length > 0 });
      }

      case "fetchEmployeeShifts": {
        const auth = await requireEmployeeSetupPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            permissions.canViewEmployeeDetails ||
            permissions.canManageEmployees,
        );
        if ("response" in auth) {
          return auth.response;
        }

        assertDateRange(data.startDate, data.endDate);
        // Someone the viewer is not shown has no shifts as far as they can tell.
        if ((await fetchHiddenStaffIds(auth)).has(data.employeeId)) {
          return NextResponse.json({ shifts: {} });
        }
        const assignmentLabelMap = new Map<number, string>(data.assignmentLabels);
        const absenceTypeMap = new Map<number, string>(data.absenceTypeLabels ?? []);
        // As the schedule itself decides it: drafts are for whoever edits shifts.
        const isScheduler = auth.permissions.canEditShifts;
        const [assignmentIdByPair, absenceMask] = await Promise.all([
          fetchAssignmentIdByPairMap(auth.serviceClient, data.orgId),
          resolveAbsenceNameMask(auth.serviceClient, data.orgId, {
            showAbsenceNames: auth.scheduleVisibility.showAbsenceNames,
            userId: auth.actor.id,
          }),
        ]);

        let query = orgDb(auth.serviceClient, data.orgId)
          .query("schedule_cells", (rows) =>
            rows.select(
              "id, emp_id, date, org_id, version, series_id, from_recurring, created_by, updated_by, created_at, updated_at, snapshots:schedule_cell_snapshots(id, cell_id, org_id, snapshot_kind, state_kind, absence_type_id, custom_start_time, custom_end_time, created_at, updated_at, segments:schedule_cell_segments(id, snapshot_id, org_id, position, shift_id, job_id, is_mentored, shift_key, created_at, updated_at))",
            ),
          )
          .eq("emp_id", data.employeeId)
          .order("date", { ascending: false });
        if (data.startDate) {
          query = query.gte("date", data.startDate);
        }
        if (data.endDate) {
          query = query.lte("date", data.endDate);
        }
        if (!isScheduler) {
          query = query.eq("snapshots.snapshot_kind", "published");
        }

        const { data: rows, error } = await query;
        if (error) {
          throw error;
        }

        const shifts: Record<string, unknown> = {};
        for (const row of (rows ?? []) as DbScheduleCell[]) {
          const entry = mapNormalizedScheduleCellRowToScheduleEntry(
            maskCellRowAbsences(absenceMask, row),
            { isScheduler, assignmentLabelMap, assignmentIdByPair, absenceTypeMap },
          );
          if (entry) {
            shifts[`${row.emp_id}_${row.date}`] = isScheduler ? entry : redactDraftForViewer(entry);
          }
        }

        return NextResponse.json({ shifts });
      }

      case "fetchEmployeeInvitations": {
        const auth = await requireEmployeeSetupPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            permissions.canViewEmployeeDetails ||
            permissions.canManageEmployees,
        );
        if ("response" in auth) {
          return auth.response;
        }

        const { data: rows, error } = await orgDb(auth.serviceClient, data.orgId)
          .query("invitations", (rows) =>
            rows.select(
              "id, org_id, invited_by, email, role_to_assign, expires_at, accepted_at, revoked_at, created_at, updated_at, employee_id, first_name, last_name, phone, department_ids, dept_admin_ids",
            ),
          )
          .eq("employee_id", data.employeeId)
          .order("created_at", { ascending: false });
        if (error) {
          throw error;
        }

        return NextResponse.json({
          invitations: ((rows ?? []) as DbInvitation[]).map(rowToInvitation),
        });
      }

      case "fetchEmployeeActivity": {
        const auth = await requireEmployeeSetupPermissions(
          req,
          data.orgId,
          canViewEmployeeActivity,
        );
        if ("response" in auth) {
          return auth.response;
        }

        const { data: employeeRow, error: employeeError } = await orgDb(
          auth.serviceClient,
          auth.orgId,
        )
          .query("employees", (rows) => rows.select("id, org_id, user_id, created_at, created_by"))
          .eq("id", data.employeeId)
          .maybeSingle();
        if (employeeError) {
          throw employeeError;
        }
        if (!employeeRow) {
          return NextResponse.json({ entries: [] });
        }
        const employee = employeeRow as EmployeeActivitySubject;

        const { data: invitationRows, error: invitationError } = await orgDb(
          auth.serviceClient,
          auth.orgId,
        )
          .query("invitations", (rows) =>
            rows.select(
              "id, org_id, invited_by, email, role_to_assign, expires_at, accepted_at, revoked_at, created_at",
            ),
          )
          .eq("employee_id", employee.id);
        if (invitationError) {
          throw invitationError;
        }
        const invitations = (invitationRows ?? []) as EmployeeInvitationRow[];

        const [auditRows, roleChanges] = await Promise.all([
          fetchEmployeeAuditRows(
            auth.serviceClient,
            auth.orgId,
            employee,
            invitations.map((invitation) => invitation.id),
          ),
          fetchEmployeeRoleChanges(auth.serviceClient, auth.orgId, employee.user_id),
        ]);

        const rows = buildEmployeeActivityRows({ employee, auditRows, roleChanges, invitations });
        const entries = await withShiftChanges(
          await enrichAuditRows<string>(
            auth.serviceClient,
            rows.map((row) => ({ ...row, id: String(row.id) })),
          ),
          (orgId) => fetchShiftChangeResolvers(auth.serviceClient, orgId),
          (orgId) => fetchNoteTypeNames(auth.serviceClient, orgId),
        );

        return NextResponse.json({
          entries: auth.permissions.isGridmaster
            ? entries
            : await forOrganizationReaders(auth.serviceClient, entries, auth.actor.id),
        });
      }
    }
  } catch (error) {
    const contactConflict = getEmployeeContactConflict(error);
    if (contactConflict) {
      return NextResponse.json(contactConflict, { status: 409 });
    }

    return apiErrorResponse(error, "Couldn't save that. Try again.");
  }
}
