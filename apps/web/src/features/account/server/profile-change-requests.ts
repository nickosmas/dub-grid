import { isTestSandbox } from "./test-sandbox-account";
import { auditOrigin } from "@/lib/audit/origin";
import { orgDb } from "@/lib/db/org-db";
import "server-only";

import { z } from "zod";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Employee } from "@dubgrid/domain";
import {
  describePeopleRequestSentence,
  peopleRequestHref,
  peopleRequestNote,
} from "@dubgrid/domain";
import { buildPermissionContext } from "@dubgrid/authz";
import { endAccessInOrganization } from "@/features/employees/server/offboard-access";
import {
  applyStatusChange,
  type StatusChangeContext,
} from "@/features/employees/server/status-change";
import { fetchLinkedEmployeeForUser } from "@/features/mobile/server";
import { deleteUserAccountWithCleanup } from "@/features/account/server/account-deletion";
import { cacheDel, CacheKey } from "@/lib/cache";
import { mapInBatches } from "@/lib/async-batch";
import { chunkIds } from "@/features/notifications/server/contact-eligibility";
import { sendNotificationsToMany } from "@/features/notifications/server";
import { validateStaffOrgReferences } from "@/lib/staff-validation";
import { EMPLOYEE_COLS } from "@/lib/db/shared";
import { rowToEmployee } from "@/lib/db/mappers";
import {
  hiddenAlertStamp,
  loadAlertPreferences,
  showsInApp,
} from "@/features/notifications/server/alert-preferences";
import logger from "@/lib/logger";
import type { DbEmployee } from "@/lib/db/types";
import type { AdminPermissions, OrganizationRole } from "@/types";
import { belongsElsewhere } from "@/features/employees/server/shared-membership";
import { readPlatformLead } from "@/lib/platform-team";

export const profileRequestedChangesSchema = z
  .object({
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    employmentType: z.enum(["full_time", "part_time"]).optional(),
    certificationId: z.number().int().nullable().optional(),
    focusAreaIds: z.array(z.number().int()).min(1).optional(),
    roleIds: z.array(z.number().int()).optional(),
    departmentIds: z.array(z.number().int()).optional(),
  })
  .strict();

export const createProfileChangeRequestSchema = z
  .object({
    orgId: z.guid(),
    type: z.enum(["profile_update", "account_deletion"]),
    requestedChanges: profileRequestedChangesSchema.optional(),
    requestNote: z.string().trim().max(1000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.type === "profile_update" && Object.keys(value.requestedChanges ?? {}).length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Profile update requests must include at least one change",
        path: ["requestedChanges"],
      });
    }
  });

export const resolveProfileChangeRequestSchema = z.object({
  action: z.enum(["approve", "reject"]),
  resolverNote: z.string().trim().max(1000).optional(),
});

export type ProfileRequestedChanges = z.infer<typeof profileRequestedChangesSchema>;
export type ProfileChangeRequestType = "profile_update" | "account_deletion";
export type ProfileChangeRequestStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface ProfileChangeRequestRecord {
  id: string;
  orgId: string;
  requesterUserId: string | null;
  requesterEmployeeId: string | null;
  requesterEmployeeVersion: number | null;
  requesterName: string;
  requesterEmail: string | null;
  type: ProfileChangeRequestType;
  status: ProfileChangeRequestStatus;
  requestedChanges: ProfileRequestedChanges;
  currentValues: Record<string, unknown>;
  requestNote: string;
  resolverUserId: string | null;
  /** Who answered it; the DubGrid team reads as "DubGrid", never by name. */
  resolverName?: string | null;
  resolverNote: string;
  resolvedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

const PROFILE_CHANGE_REQUEST_COLS =
  "id, org_id, requester_user_id, requester_employee_id, requester_employee_version, requester_name, requester_email, request_type, status, requested_changes, current_values, request_note, resolver_user_id, resolver_note, resolved_at, cancelled_at, created_at, updated_at, version";

function mapProfileChangeRequest(row: Record<string, unknown>): ProfileChangeRequestRecord {
  return {
    id: row.id as string,
    orgId: row.org_id as string,
    requesterUserId: (row.requester_user_id as string | null) ?? null,
    requesterEmployeeId: (row.requester_employee_id as string | null) ?? null,
    requesterEmployeeVersion: (row.requester_employee_version as number | null | undefined) ?? null,
    requesterName: (row.requester_name as string | null) ?? "",
    requesterEmail: (row.requester_email as string | null) ?? null,
    type: row.request_type as ProfileChangeRequestType,
    status: row.status as ProfileChangeRequestStatus,
    requestedChanges: profileRequestedChangesSchema.parse(
      (row.requested_changes as Record<string, unknown> | null) ?? {},
    ),
    currentValues: (row.current_values as Record<string, unknown> | null) ?? {},
    requestNote: (row.request_note as string | null) ?? "",
    resolverUserId: (row.resolver_user_id as string | null) ?? null,
    resolverNote: (row.resolver_note as string | null) ?? "",
    resolvedAt: (row.resolved_at as string | null) ?? null,
    cancelledAt: (row.cancelled_at as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    version: (row.version as number | null | undefined) ?? 0,
  };
}

function getEmployeeDisplayName(employee: Employee | null): string {
  if (!employee) return "";
  return [employee.firstName, employee.lastName].filter(Boolean).join(" ").trim();
}

function buildCurrentValues(employee: Employee | null): Record<string, unknown> {
  if (!employee) {
    return {};
  }

  return {
    firstName: employee.firstName,
    lastName: employee.lastName,
    employmentType: employee.employmentType,
    certificationId: employee.certificationId,
    focusAreaIds: employee.focusAreaIds,
    roleIds: employee.roleIds,
    departmentIds: employee.departmentIds,
    phone: employee.phone,
    version: employee.version,
  };
}

async function assertActiveMembership(
  serviceClient: SupabaseClient,
  userId: string,
  orgId: string,
) {
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("organization_memberships", (rows) => rows.select("org_role, admin_permissions"))
    .eq("user_id", userId)
    .is("archived_at", null)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data as { org_role: OrganizationRole; admin_permissions: AdminPermissions | null } | null;
}

export async function listOwnProfileChangeRequests(input: {
  serviceClient: SupabaseClient;
  userId: string;
  orgId: string;
}): Promise<ProfileChangeRequestRecord[]> {
  const { data, error } = await orgDb(input.serviceClient, input.orgId)
    .query("profile_change_requests", (rows) => rows.select(PROFILE_CHANGE_REQUEST_COLS))
    .eq("requester_user_id", input.userId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return mapReadableRequests((data ?? []) as Record<string, unknown>[]);
}

export async function listAdminProfileChangeRequests(input: {
  serviceClient: SupabaseClient;
  orgId: string;
  /** "past" is every answered or canceled one. */
  status?: ProfileChangeRequestStatus | "past";
  /** One person's requests, for their staff page. */
  requesterEmployeeId?: string;
  /** Account deletions are a super admin's call; other managers never see them. */
  includeAccountDeletion: boolean;
}): Promise<ProfileChangeRequestRecord[]> {
  let query = orgDb(input.serviceClient, input.orgId)
    .query("profile_change_requests", (rows) => rows.select(PROFILE_CHANGE_REQUEST_COLS))
    .order("created_at", { ascending: false });

  if (input.status === "past") {
    query = query.neq("status", "pending");
  } else if (input.status) {
    query = query.eq("status", input.status);
  }
  if (input.requesterEmployeeId) {
    query = query.eq("requester_employee_id", input.requesterEmployeeId);
  }
  if (!input.includeAccountDeletion) {
    query = query.eq("request_type", "profile_update");
  }

  const { data, error } = await query;
  if (error) throw error;
  return withResolverNames(
    input.serviceClient,
    input.orgId,
    await withLivePeople(
      input.serviceClient,
      input.orgId,
      mapReadableRequests((data ?? []) as Record<string, unknown>[]),
    ),
  );
}

/**
 * Who answered, by account. Someone who was never in the organization is on
 * the DubGrid team, and customers read only the team's name.
 */
async function fetchResolverNames(
  serviceClient: SupabaseClient,
  orgId: string,
  ids: string[],
): Promise<Map<string, string | null>> {
  const chunks = await Promise.all(
    chunkIds(ids).map(async (chunk) => {
      const [members, profiles] = await Promise.all([
        orgDb(serviceClient, orgId)
          .query("organization_memberships", (rows) => rows.select("user_id"))
          .in("user_id", chunk),
        serviceClient.from("profiles").select("id, first_name, last_name").in("id", chunk),
      ]);
      if (members.error) throw members.error;
      if (profiles.error) throw profiles.error;
      const memberIds = new Set((members.data ?? []).map((row) => row.user_id as string));
      return (profiles.data ?? []).map((profile): [string, string | null] => [
        profile.id as string,
        memberIds.has(profile.id as string)
          ? [profile.first_name, profile.last_name].filter(Boolean).join(" ") || null
          : "DubGrid",
      ]);
    }),
  );
  return new Map(chunks.flat());
}

async function withResolverNames(
  serviceClient: SupabaseClient,
  orgId: string,
  requests: ProfileChangeRequestRecord[],
): Promise<ProfileChangeRequestRecord[]> {
  const ids = [...new Set(requests.flatMap((request) => request.resolverUserId ?? []))];
  if (ids.length === 0) return requests;
  const names = await fetchResolverNames(serviceClient, orgId, ids);
  return requests.map((request) => ({
    ...request,
    resolverName: request.resolverUserId ? (names.get(request.resolverUserId) ?? null) : null,
  }));
}

/** Leaves out a request whose changes can't be read, so one bad row never empties a list. */
function mapReadableRequests(rows: Record<string, unknown>[]): ProfileChangeRequestRecord[] {
  return rows.flatMap((row) => {
    try {
      return [mapProfileChangeRequest(row)];
    } catch (error) {
      logger.error({ error, requestId: row.id }, "Skipped an unreadable profile change request");
      return [];
    }
  });
}

/**
 * Waiting requests with who asked and what they have now read from their own
 * records, since a request row can carry whatever its sender wrote (F-366). A
 * decided request keeps what it held when it was answered.
 */
async function withLivePeople(
  serviceClient: SupabaseClient,
  orgId: string,
  requests: ProfileChangeRequestRecord[],
): Promise<ProfileChangeRequestRecord[]> {
  const askerIds = [
    ...new Set(
      requests.flatMap((request) =>
        request.status === "pending" && request.requesterUserId ? [request.requesterUserId] : [],
      ),
    ),
  ];
  if (askerIds.length === 0) return requests;

  const chunks = await Promise.all(
    chunkIds(askerIds).map(async (ids) => {
      const [employees, profiles] = await Promise.all([
        orgDb(serviceClient, orgId)
          .query("employees", (rows) => rows.select(EMPLOYEE_COLS))
          .in("user_id", ids),
        serviceClient.from("profiles").select("id, first_name, last_name").in("id", ids),
      ]);
      if (employees.error) throw employees.error;
      if (profiles.error) throw profiles.error;
      return {
        employees: ((employees.data ?? []) as unknown as DbEmployee[]).map(rowToEmployee),
        profiles: (profiles.data ?? []) as {
          id: string;
          first_name: string | null;
          last_name: string | null;
        }[],
      };
    }),
  );
  const employeeByUser = new Map(
    chunks.flatMap((chunk) => chunk.employees).map((employee) => [employee.userId, employee]),
  );
  const profileById = new Map(
    chunks.flatMap((chunk) => chunk.profiles).map((profile) => [profile.id, profile]),
  );

  // A staff record holds the sign-in email; without one, only the account does.
  const accountEmails = new Map(
    await mapInBatches(
      askerIds.filter((id) => !employeeByUser.has(id)),
      10,
      async (id): Promise<[string, string | null]> => {
        const { data } = await serviceClient.auth.admin.getUserById(id);
        return [id, data.user?.email ?? null];
      },
    ),
  );

  return requests.map((request) => {
    if (request.status !== "pending" || !request.requesterUserId) return request;
    const employee = employeeByUser.get(request.requesterUserId) ?? null;
    const profile = profileById.get(request.requesterUserId);
    return {
      ...request,
      requesterName:
        getEmployeeDisplayName(employee) ||
        [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") ||
        "A member",
      requesterEmail: employee?.email || accountEmails.get(request.requesterUserId) || null,
      currentValues: buildCurrentValues(employee),
    };
  });
}

/** Refuses areas, roles, departments and certifications a direct staff edit would refuse. */
async function assertValidStaffReferences(
  serviceClient: SupabaseClient,
  orgId: string,
  employee: Employee,
  changes: ProfileRequestedChanges,
): Promise<void> {
  const errors = await validateStaffOrgReferences(serviceClient, orgId, {
    certificationId: changes.certificationId,
    currentCertificationId: employee.certificationId,
    current: employee,
    departmentIds: changes.departmentIds,
    focusAreaIds: changes.focusAreaIds,
    // A new certification can leave them unqualified for the roles they hold.
    roleIds:
      changes.roleIds ?? (changes.certificationId !== undefined ? employee.roleIds : undefined),
  });
  const message = Object.values(errors)[0];
  if (message) throw new Error(message);
}

async function fetchProfileChangeRequestReviewerIds(input: {
  serviceClient: SupabaseClient;
  orgId: string;
  requesterUserId: string;
  type: ProfileChangeRequestType;
}): Promise<string[]> {
  const { data, error } = await orgDb(input.serviceClient, input.orgId)
    .query("organization_memberships", (rows) =>
      rows.select("user_id, org_role, admin_permissions"),
    )
    .is("archived_at", null);

  if (error) {
    throw error;
  }

  const reviewerIds = new Set<string>();
  for (const row of (data ?? []) as Array<{
    user_id: string;
    org_role: OrganizationRole;
    admin_permissions: AdminPermissions | null;
  }>) {
    if (row.user_id === input.requesterUserId) {
      continue;
    }

    const permissions = buildPermissionContext(row.org_role, input.orgId, row.admin_permissions);
    if (canDecideProfileChangeRequest(permissions, input.type)) {
      reviewerIds.add(row.user_id);
    }
  }

  return [...reviewerIds];
}

/**
 * Build a human-readable summary of what a profile-update request is
 * asking to change. Returns a discriminated title (e.g. "Name change") and
 * a list of human-readable change descriptions for the message body.
 */
function summarizeProfileChange(
  type: ProfileChangeRequestType,
  requestedChanges: ProfileRequestedChanges,
  currentValues: Record<string, unknown>,
): {
  shortLabel: string;
  changes: Array<{ field: string; from?: string; to?: string }>;
} {
  if (type === "account_deletion") {
    return { shortLabel: "account deletion", changes: [] };
  }
  const changes: Array<{ field: string; from?: string; to?: string }> = [];

  if (requestedChanges.firstName !== undefined || requestedChanges.lastName !== undefined) {
    const currentFirst = String(currentValues.firstName ?? "");
    const currentLast = String(currentValues.lastName ?? "");
    const nextFirst = requestedChanges.firstName ?? currentFirst;
    const nextLast = requestedChanges.lastName ?? currentLast;
    changes.push({
      field: "Name",
      from: `${currentFirst} ${currentLast}`.trim() || undefined,
      to: `${nextFirst} ${nextLast}`.trim() || undefined,
    });
  }
  if (requestedChanges.employmentType !== undefined) {
    const friendly = (v: string) =>
      v === "full_time" ? "Full-time" : v === "part_time" ? "Part-time" : v;
    changes.push({
      field: "Employment type",
      from:
        typeof currentValues.employmentType === "string"
          ? friendly(currentValues.employmentType)
          : undefined,
      to: friendly(requestedChanges.employmentType),
    });
  }
  if (requestedChanges.certificationId !== undefined) {
    changes.push({ field: "Certification" });
  }
  if (requestedChanges.focusAreaIds !== undefined) {
    changes.push({ field: "Schedule areas" });
  }
  if (requestedChanges.roleIds !== undefined) {
    changes.push({ field: "Roles" });
  }
  if (requestedChanges.departmentIds !== undefined) {
    changes.push({ field: "Departments" });
  }

  // Discriminated short label — most-specific wins.
  let shortLabel: string;
  if (changes.length === 1) {
    shortLabel = `${changes[0]!.field.toLowerCase()} change`;
  } else if (changes.length > 1) {
    shortLabel = "profile change";
  } else {
    shortLabel = "profile change";
  }
  return { shortLabel, changes };
}

function capitalizeFirst(value: string): string {
  return value.length > 0 ? `${value.slice(0, 1).toUpperCase()}${value.slice(1)}` : value;
}

function describeChangeDetails(
  changes: ReturnType<typeof summarizeProfileChange>["changes"],
): Record<string, string> {
  return Object.fromEntries(
    changes.flatMap(({ field, from, to }) => (to ? [[field, from ? `${from} → ${to}` : to]] : [])),
  );
}

async function notifyProfileChangeRequestReviewers(input: {
  serviceClient: SupabaseClient;
  request: ProfileChangeRequestRecord;
}): Promise<void> {
  if (!input.request.requesterUserId) {
    return;
  }

  try {
    const reviewerIds = await fetchProfileChangeRequestReviewerIds({
      serviceClient: input.serviceClient,
      orgId: input.request.orgId,
      requesterUserId: input.request.requesterUserId,
      type: input.request.type,
    });
    if (reviewerIds.length === 0) {
      return;
    }

    const { shortLabel, changes } = summarizeProfileChange(
      input.request.type,
      input.request.requestedChanges,
      input.request.currentValues,
    );
    const requesterName = input.request.requesterName || "A teammate";
    const metadata = {
      requestId: input.request.id,
      requestedBy: requesterName,
      ...describeChangeDetails(changes),
      ...(peopleRequestNote(input.request) ? { note: input.request.requestNote } : {}),
      actionUrl: peopleRequestHref(input.request.id),
      actionLabel: "Open request",
    };
    const title = capitalizeFirst(`${shortLabel} request`);
    const message = `${requesterName} ${describePeopleRequestSentence(input.request)}.`;

    // Pushed as well as listed: someone is waiting on the answer.
    await sendNotificationsToMany(
      input.request.orgId,
      "system",
      reviewerIds.map((userId) => ({ userId, title, message, metadata })),
      { category: "account", push: true, email: false },
    );
  } catch (error) {
    logger.error(
      { error, requestId: input.request.id, orgId: input.request.orgId },
      "Failed to notify profile change request reviewers",
    );
  }
}

export async function createProfileChangeRequest(input: {
  serviceClient: SupabaseClient;
  user: User;
  orgId: string;
  type: ProfileChangeRequestType;
  requestedChanges?: ProfileRequestedChanges;
  requestNote?: string;
}): Promise<ProfileChangeRequestRecord> {
  const membership = await assertActiveMembership(input.serviceClient, input.user.id, input.orgId);
  if (!membership) {
    throw new Error("You are not an active member of this organization.");
  }
  const permissions = buildPermissionContext(
    membership.org_role,
    input.orgId,
    membership.admin_permissions,
  );
  if (input.type === "profile_update" && permissions.canManageEmployees) {
    throw new Error("You can edit profile details directly.");
  }
  if (input.type === "account_deletion" && permissions.isSuperAdmin) {
    throw new Error("You can delete your account directly from your profile.");
  }

  const linkedEmployee = await fetchLinkedEmployeeForUser(
    input.serviceClient,
    input.orgId,
    input.user.id,
  );
  if (input.type === "profile_update" && !linkedEmployee) {
    throw new Error("This account is not linked to a staff profile.");
  }

  if (input.type === "profile_update" && linkedEmployee) {
    await assertValidStaffReferences(
      input.serviceClient,
      input.orgId,
      linkedEmployee,
      input.requestedChanges ?? {},
    );
  }

  const { data: existing, error: existingError } = await orgDb(input.serviceClient, input.orgId)
    .query("profile_change_requests", (rows) => rows.select("id"))
    .eq("requester_user_id", input.user.id)
    .eq("request_type", input.type)
    .eq("status", "pending")
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing) {
    throw new Error("You already have a pending request of this type.");
  }

  const { data, error } = await orgDb(input.serviceClient, input.orgId)
    .insert("profile_change_requests", {
      requester_user_id: input.user.id,
      requester_employee_id: linkedEmployee?.id ?? null,
      requester_employee_version: linkedEmployee?.version ?? null,
      requester_name:
        getEmployeeDisplayName(linkedEmployee) || input.user.email?.split("@")[0] || "User",
      requester_email: input.user.email ?? null,
      request_type: input.type,
      requested_changes: input.type === "profile_update" ? (input.requestedChanges ?? {}) : {},
      current_values: buildCurrentValues(linkedEmployee),
      request_note: input.requestNote?.trim() ?? "",
    })
    .select(PROFILE_CHANGE_REQUEST_COLS)
    .single();

  if (error) throw error;
  const request = mapProfileChangeRequest(data as Record<string, unknown>);
  await notifyProfileChangeRequestReviewers({
    serviceClient: input.serviceClient,
    request,
  });
  return request;
}

export async function cancelOwnProfileChangeRequest(input: {
  serviceClient: SupabaseClient;
  userId: string;
  requestId: string;
}): Promise<ProfileChangeRequestRecord> {
  const now = new Date().toISOString();
  // eslint-disable-next-line design/no-raw-tenant-query -- a person cancels only their own request
  const { data, error } = await input.serviceClient
    .from("profile_change_requests")
    .update({
      status: "cancelled",
      cancelled_at: now,
      updated_at: now,
      version: 1,
    })
    .eq("id", input.requestId)
    .eq("requester_user_id", input.userId)
    .eq("status", "pending")
    .select(PROFILE_CHANGE_REQUEST_COLS)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new Error("Pending request not found.");
  }
  return mapProfileChangeRequest(data as Record<string, unknown>);
}

export async function fetchProfileChangeRequestForResolution(
  serviceClient: SupabaseClient,
  orgId: string,
  requestId: string,
): Promise<ProfileChangeRequestRecord> {
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("profile_change_requests", (rows) => rows.select(PROFILE_CHANGE_REQUEST_COLS))
    .eq("id", requestId)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new Error("Request not found.");
  }
  return mapProfileChangeRequest(data as Record<string, unknown>);
}

async function applyProfileUpdateRequest(input: {
  serviceClient: SupabaseClient;
  request: ProfileChangeRequestRecord;
  actorId: string;
  actorEmail: string | null;
}) {
  const request = input.request;
  if (!request.requesterEmployeeId) {
    throw new Error("This request is not linked to a staff profile.");
  }

  const { data: currentRow, error: currentError } = await orgDb(input.serviceClient, request.orgId)
    .query("employees", (rows) => rows.select(EMPLOYEE_COLS))
    .eq("id", request.requesterEmployeeId)
    .maybeSingle();
  if (currentError) throw currentError;
  if (!currentRow) {
    throw new Error("The linked staff profile no longer exists.");
  }

  const currentEmployee = rowToEmployee(currentRow as DbEmployee);
  if (
    request.requesterEmployeeVersion != null &&
    currentEmployee.version !== request.requesterEmployeeVersion
  ) {
    throw new Error("Their profile changed after they asked. Check it again before approving.");
  }

  const changes = request.requestedChanges;
  await assertValidStaffReferences(input.serviceClient, request.orgId, currentEmployee, changes);
  const update: Record<string, unknown> = {
    updated_by: input.actorId,
    updated_at: new Date().toISOString(),
  };
  if (changes.firstName !== undefined) update.first_name = changes.firstName.trim();
  if (changes.lastName !== undefined) update.last_name = changes.lastName.trim();
  if (changes.employmentType !== undefined) update.employment_type = changes.employmentType;
  if (changes.certificationId !== undefined) update.certification_id = changes.certificationId;
  if (changes.focusAreaIds !== undefined) update.focus_area_ids = changes.focusAreaIds;
  if (changes.roleIds !== undefined) update.role_ids = changes.roleIds;
  if (changes.departmentIds !== undefined) update.department_ids = changes.departmentIds;

  const { data: saved, error: employeeError } = await orgDb(input.serviceClient, request.orgId)
    .query("employees", (rows) => rows.update(update))
    .eq("id", request.requesterEmployeeId)
    .eq("version", currentEmployee.version)
    .select("id");
  if (employeeError) throw employeeError;
  if ((saved ?? []).length === 0) {
    throw new Error("Their profile changed after they asked. Check it again before approving.");
  }

  if (
    currentEmployee.userId &&
    (changes.firstName !== undefined || changes.lastName !== undefined) &&
    !(await isTestSandbox(input.serviceClient, request.orgId))
  ) {
    const { error: profileError } = await input.serviceClient
      .from("profiles")
      .update({
        first_name: changes.firstName ?? currentEmployee.firstName,
        last_name: changes.lastName ?? currentEmployee.lastName,
        updated_at: new Date().toISOString(),
      })
      .eq("id", currentEmployee.userId);
    if (profileError) throw profileError;
  }

  await Promise.all([
    cacheDel(CacheKey.orgDirectory(request.orgId), CacheKey.tenantStats()),
    input.serviceClient.from("audit_log").insert({
      ...(await auditOrigin()),
      org_id: request.orgId,
      actor_id: input.actorId,
      actor_email: input.actorEmail,
      action: "employee.updated",
      resource_type: "employee",
      resource_id: request.requesterEmployeeId,
      details: {
        source: "profile_change_request",
        requestId: request.id,
        changedFields: Object.keys(changes),
      },
    }),
  ]);
}

/**
 * One organization's Super Admin can't end a sign-in another organization relies
 * on, so an approval there ends this organization's part: they're offboarded the
 * usual way, and the account stays for the others.
 */
async function offboardHereOnly(input: {
  serviceClient: SupabaseClient;
  orgId: string;
  actor: User;
  userId: string;
}): Promise<void> {
  const { serviceClient, orgId, actor, userId } = input;
  const employee = await fetchLinkedEmployeeForUser(serviceClient, orgId, userId);
  if (!employee) {
    await endAccessInOrganization(serviceClient, {
      orgId,
      userId,
      actorId: actor.id,
      at: new Date().toISOString(),
    });
    return;
  }
  if (employee.status === "removed") return;

  // Only a Super Admin or Gridmaster reaches this, which the caller has checked.
  const result = await applyStatusChange(
    {
      serviceClient: serviceClient as StatusChangeContext["serviceClient"],
      orgId,
      actor: { id: actor.id, email: actor.email, isGridmaster: false, isSuperAdmin: true },
      request: { ipAddress: null, userAgent: null },
    },
    {
      empId: employee.id,
      action: "remove",
      expectedVersion: employee.version,
      note: "Account deletion requested. The account is used in another organization, so it stays.",
      returnDate: null,
      startDate: null,
      lastDay: null,
    },
  );
  if (result.status >= 400) {
    throw new Error(String(result.body.error ?? "Couldn't offboard them. Try again."));
  }
}

export async function resolveProfileChangeRequest(input: {
  serviceClient: SupabaseClient;
  actor: User;
  orgId: string;
  requestId: string;
  action: "approve" | "reject";
  resolverNote?: string;
  request?: ProfileChangeRequestRecord;
}): Promise<ProfileChangeRequestRecord> {
  const request =
    input.request ??
    (await fetchProfileChangeRequestForResolution(
      input.serviceClient,
      input.orgId,
      input.requestId,
    ));
  if (request.id !== input.requestId || request.orgId !== input.orgId) {
    throw new Error("Request not found.");
  }
  if (request.status !== "pending") {
    throw new Error("Only pending requests can be resolved.");
  }
  // Someone made a manager while their own request waits still can't answer it.
  if (request.requesterUserId === input.actor.id) {
    throw new Error("Unauthorized: you can't answer your own request.");
  }
  if (
    request.type === "account_deletion" &&
    !(await canDeleteAccountDirectly({
      serviceClient: input.serviceClient,
      actorId: input.actor.id,
      orgId: input.orgId,
    }))
  ) {
    throw new Error("Unauthorized: only a super admin can decide an account deletion.");
  }

  // Claimed before anything is applied, so two people answering at once can't
  // both act, and a decline can't land on a change already made.
  const now = new Date().toISOString();
  const { data, error } = await orgDb(input.serviceClient, input.orgId)
    .query("profile_change_requests", (rows) =>
      rows.update({
        status: input.action === "approve" ? "approved" : "rejected",
        resolver_user_id: input.actor.id,
        resolver_note: input.resolverNote?.trim() ?? "",
        resolved_at: now,
        updated_at: now,
        version: request.version + 1,
      }),
    )
    .eq("id", request.id)
    .eq("status", "pending")
    .select(PROFILE_CHANGE_REQUEST_COLS)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new Error("Request changed before it could be resolved.");
  }

  if (input.action === "approve") {
    try {
      if (request.type === "profile_update") {
        await applyProfileUpdateRequest({
          serviceClient: input.serviceClient,
          request,
          actorId: input.actor.id,
          actorEmail: input.actor.email ?? null,
        });
      } else {
        if (!request.requesterUserId) {
          throw new Error("This account deletion request no longer has a user.");
        }
        if (await belongsElsewhere(input.serviceClient, request.requesterUserId, input.orgId)) {
          await offboardHereOnly({
            serviceClient: input.serviceClient,
            orgId: input.orgId,
            actor: input.actor,
            userId: request.requesterUserId,
          });
        } else {
          await deleteUserAccountWithCleanup({
            serviceClient: input.serviceClient,
            userId: request.requesterUserId,
            actorId: input.actor.id,
            actorEmail: input.actor.email ?? null,
            reason: "admin_approved_request",
            requestId: request.id,
          });
        }
      }
    } catch (applyError) {
      // Nothing was approved: it goes back to waiting for an answer.
      const { error: reopenError } = await orgDb(input.serviceClient, input.orgId)
        .query("profile_change_requests", (rows) =>
          rows.update({
            status: "pending",
            resolver_user_id: null,
            resolver_note: "",
            resolved_at: null,
            version: request.version + 2,
          }),
        )
        .eq("id", request.id)
        .eq("version", request.version + 1);
      if (reopenError) {
        logger.error({ error: reopenError, requestId: request.id }, "Couldn't reopen a request");
      }
      throw applyError;
    }
  }

  // An approved deletion leaves no account to tell.
  const isDeleted = request.type === "account_deletion" && input.action === "approve";
  if (request.requesterUserId && !isDeleted) {
    // Resolve a human-readable description of the field(s) the admin acted on.
    const { shortLabel, changes } = summarizeProfileChange(
      request.type,
      request.requestedChanges,
      request.currentValues,
    );
    // The answer already stands, so a name that can't be read never fails it.
    const names = await fetchResolverNames(input.serviceClient, input.orgId, [
      input.actor.id,
    ]).catch((error: unknown) => {
      logger.error(
        { error, requestId: request.id },
        "Couldn't read who answered an account request",
      );
      return new Map<string, string | null>();
    });
    const resolverName = names.get(input.actor.id) ?? "An administrator";
    const verb = input.action === "approve" ? "approved" : "declined";

    let message: string;
    if (changes.length === 1) {
      const c = changes[0]!;
      if (c.from && c.to && input.action === "approve") {
        message = `${resolverName} ${verb} your ${shortLabel}: "${c.from}" → "${c.to}".`;
      } else if (c.to) {
        message = `${resolverName} ${verb} your ${shortLabel} to "${c.to}".`;
      } else {
        message = `${resolverName} ${verb} your ${shortLabel}.`;
      }
    } else if (changes.length > 1) {
      const fields = changes.map((c) => c.field.toLowerCase()).join(", ");
      message = `${resolverName} ${verb} your profile change (${fields}).`;
    } else {
      message = `${resolverName} ${verb} your ${shortLabel} request.`;
    }

    const changeDetails = describeChangeDetails(changes);

    const title = capitalizeFirst(
      `${shortLabel} ${input.action === "approve" ? "approved" : "declined"}`,
    );

    const prefs = await loadAlertPreferences(input.serviceClient, [request.requesterUserId]);
    await input.serviceClient.from("notifications").insert({
      user_id: request.requesterUserId,
      org_id: request.orgId,
      type: "system",
      channel: "in_app",
      category: "account",
      title,
      message,
      metadata: {
        reviewedBy: resolverName,
        ...changeDetails,
        ...(input.resolverNote?.trim() ? { adminNote: input.resolverNote.trim() } : {}),
      },
      ...hiddenAlertStamp(showsInApp(prefs, request.requesterUserId, "account")),
    });
  }

  return mapProfileChangeRequest(data as Record<string, unknown>);
}

/**
 * Profile updates are any people manager's call; account deletion is a super
 * admin's (or the platform's). Gridmasters and super admins hold every
 * permission, so the second test is the narrower one.
 */
function canDecideProfileChangeRequest(
  permissions: ReturnType<typeof buildPermissionContext>,
  type: ProfileChangeRequestType,
): boolean {
  return type === "account_deletion"
    ? permissions.isGridmaster || permissions.isSuperAdmin
    : permissions.isGridmaster || permissions.isSuperAdmin || permissions.canManageEmployees;
}

async function resolveActorPermissions(input: {
  serviceClient: SupabaseClient;
  actorId: string;
  orgId: string;
}): Promise<ReturnType<typeof buildPermissionContext>> {
  const [{ data: membership }, lead] = await Promise.all([
    orgDb(input.serviceClient, input.orgId)
      .query("organization_memberships", (rows) => rows.select("org_role, admin_permissions"))
      .eq("user_id", input.actorId)
      .is("archived_at", null)
      .maybeSingle(),
    readPlatformLead(input.serviceClient, input.actorId),
  ]);
  const role = lead ? "gridmaster" : ((membership?.org_role as OrganizationRole | null) ?? "user");
  return buildPermissionContext(
    role,
    input.orgId,
    (membership?.admin_permissions as AdminPermissions | null) ?? null,
  );
}

/** Whether the actor edits staff profiles directly instead of requesting a change. */
export async function canManageProfileChangeRequests(input: {
  serviceClient: SupabaseClient;
  actorId: string;
  orgId: string;
}): Promise<boolean> {
  return canDecideProfileChangeRequest(await resolveActorPermissions(input), "profile_update");
}

/** Whether the actor deletes or erases their own account without a request. */
export async function canDeleteAccountDirectly(input: {
  serviceClient: SupabaseClient;
  actorId: string;
  orgId: string;
}): Promise<boolean> {
  return canDecideProfileChangeRequest(await resolveActorPermissions(input), "account_deletion");
}
