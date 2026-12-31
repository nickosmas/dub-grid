"use client";

import type { FollowUp, NoteAbout, NoteInput, NotesPage } from "@/features/gridmaster/notes";
import type { ProblemsReport } from "@/features/gridmaster/problems";
import type { MessageInput, PlatformMessage } from "@/features/gridmaster/messages";
import type { HoldSubject, LegalHold } from "@/features/gridmaster/legal-holds";
import type { DataRequest, DataRequestKind } from "@/features/gridmaster/data-requests";
import type { BillingPolicy, BillingPolicyOverrides } from "@dubgrid/domain";
import type { PlatformSuccession, SuccessionAction } from "../succession";
import type { PlatformTeamAction, PlatformTeamMember } from "@/features/gridmaster/team";
import type {
  OrganizationCounts,
  OrganizationName,
  PlatformOrganizationDetail,
  PlatformOrganizationSummary,
} from "@/features/gridmaster/organization-summary";
import type { BillingHistoryReport } from "@/features/gridmaster/billing-history";
import type {
  AuditLogEntry,
  FullAuditLogEntry,
  ImpersonationHistoryEntry,
  Organization,
  AssignableOrganizationRole,
  DraftKind,
  EmployeeActivityEntry,
  GridmasterAuditExportResult,
  GridmasterBillingOrgSummary,
  GridmasterBillingSummary,
  GridmasterComplianceSummary,
  GridmasterOrgHealthSummary,
  GridmasterOverview,
  GridmasterSecuritySummary,
  GridmasterUserSession,
  PlatformFeatureFlag,
  PlatformUser,
} from "@/types";
import type { DeletedAccount } from "../deleted-accounts";
import type { DeletedOrganization, DeletedOrganizationSummary } from "../deleted-organizations";
import type { EmailResult, GridmasterEmailPage } from "../emails";
import type { PlatformJobRun, PlatformJobStatus } from "../platform-jobs";
import { formatClientErrorMessage } from "@/lib/client-facing";
import type { ActivityListItem } from "@/lib/audit/grouping";
import type { OrganizationViewRole } from "@/lib/organization-view-cookie";
import type {
  GridmasterPersonNotifications,
  GridmasterPersonRecord,
  GridmasterPersonSchedule,
  GridmasterStaffSearchResult,
} from "../person-record";

export interface GridmasterInvitationRecord {
  id: string;
  org_id: string;
  email: string;
  role_to_assign: string;
  invited_by?: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  updated_at: string | null;
  employee_id?: string | null;
}

export interface GridmasterReadOnlyShiftRow {
  empId: string;
  empName: string;
  date: string;
  assignments: string[];
  assignmentDetails: Array<{
    id: number;
    label: string;
    name: string;
    color: string | null;
    border: string | null;
    text: string | null;
    shiftId: number | null;
    jobId: number | null;
    focusAreaName: string | null;
    defaultStartTime: string | null;
    defaultEndTime: string | null;
    isShiftless: boolean;
    isShiftOnly: boolean;
    focusAreaId: number | null;
    coverageStatus: {
      actual: number;
      required: number;
      isMet: boolean;
    } | null;
  }>;
  requestIndicators: Array<{
    id: string;
    type: string;
    status: string;
    relation: "requester" | "target";
  }>;
  absenceLabel: string | null;
  /** The absence's full name; the label may be a short code. */
  absenceName?: string | null;
  focusAreaName: string | null;
  isDraft: boolean;
  draftKind: DraftKind;
}

export interface TenantStats {
  orgId: string;
  userCount: number;
  employeeCount: number;
}

export interface GridmasterDashboardData {
  organizations: Organization[];
  platformUserCount: number;
  stats: TenantStats[];
}

export interface StartImpersonationResult {
  sessionId: string;
  expiresAt: string;
}

export interface GridmasterOrganizationSetupInput {
  name: string;
  addressLine1: string;
  addressLine2: string;
  addressCity: string;
  addressState: string;
  addressPostalCode: string;
  addressCountry: string;
  phone: string;
  timezone: string;
  focusAreaLabel: string;
  certificationLabel: string;
  roleLabel: string;
  shiftDisplayMode: "code" | "name";
  superAdminFirstName: string;
  superAdminLastName: string;
  superAdminEmail: string;
  superAdminPhone: string;
}

export type GridmasterSuperAdminSetupResult =
  | { kind: "none" }
  | { kind: "assigned"; displayName: string }
  | { kind: "invited"; displayName: string }
  | { kind: "invite-error"; displayName: string; message: string };

function resolveClientUrl(path: string): string {
  if (/^https?:\/\//.test(path)) {
    return path;
  }
  if (typeof window !== "undefined" && window.location?.origin) {
    return new URL(path, window.location.origin).toString();
  }
  return path;
}

async function requestGridmasterJson<T>(
  input: string,
  init?: RequestInit,
  fallbackMessage = "Gridmaster request failed.",
): Promise<T> {
  const response = await fetch(resolveClientUrl(input), init);
  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json")
    ? ((await response.json()) as Record<string, unknown>)
    : null;

  if (!response.ok) {
    throw Object.assign(new Error(formatClientErrorMessage(body?.error, fallbackMessage)), {
      status: response.status,
      code: body?.code,
      method: body?.method,
    });
  }

  return body as T;
}

export function fetchGridmasterUsers(): Promise<{
  users: PlatformUser[];
  /** Whether accounts nobody can use are deleted once they are due. */
  deletesUnused: boolean;
}> {
  return requestGridmasterJson("/api/gridmaster/users");
}

export function fetchDeletedOrganizations(): Promise<{
  organizations: DeletedOrganizationSummary[];
}> {
  return requestGridmasterJson("/api/gridmaster/organizations/deleted");
}

export function fetchDeletedOrganization(
  orgId: string,
): Promise<{ organization: DeletedOrganization }> {
  return requestGridmasterJson(`/api/gridmaster/organizations/deleted?orgId=${orgId}`);
}

export function fetchDeletedAccounts(): Promise<{ accounts: DeletedAccount[] }> {
  return requestGridmasterJson("/api/gridmaster/users/deleted");
}

/** Deletes accounts nobody can use. One that came into use since is left alone. */
export function deleteUnusedAccounts(
  userIds: string[],
  reason: string,
  accessToken: string,
): Promise<{ deleted: string[]; inUse: string[]; onHold: string[]; failed: string[] }> {
  return requestGridmasterJson("/api/gridmaster/users/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ userIds, reason }),
  });
}

export function fetchPlatformTeam(): Promise<{ members: PlatformTeamMember[] }> {
  return requestGridmasterJson("/api/gridmaster/team");
}

export function fetchPlatformSuccession(): Promise<{ succession: PlatformSuccession | null }> {
  return requestGridmasterJson("/api/gridmaster/succession");
}

export function changePlatformSuccession(
  input: SuccessionAction,
  accessToken?: string,
): Promise<{ success: true }> {
  return requestGridmasterJson("/api/gridmaster/succession", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(input),
  });
}

export function changePlatformTeam(
  input: PlatformTeamAction,
  accessToken?: string,
): Promise<{ success: true; userId?: string; accountCreated?: boolean; emailSent?: boolean }> {
  return requestGridmasterJson("/api/gridmaster/team", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(input),
  });
}

/** Organizations by name and whether each is open, for the roles that don't get the dashboard. */
export function fetchPlatformOrganizations(): Promise<{
  organizations: PlatformOrganizationSummary[];
}> {
  return requestGridmasterJson("/api/gridmaster/organizations");
}

export function fetchOrganizationNames(): Promise<{ organizations: OrganizationName[] }> {
  return requestGridmasterJson("/api/gridmaster/organizations/names");
}

/** A list's own filters, so each organization's count matches the rows it opens. */
export type OrganizationCountsQuery =
  | {
      of: "activity";
      startDate: string;
      endDate: string;
      actionPrefixes?: string[];
      resourceType?: string;
    }
  | { of: "sessions"; platform?: "web" | "ios" | "android" | "unknown" }
  | { of: "impersonation" }
  | { of: "views" }
  | { of: "emails"; result?: EmailResult; search?: string };

export function fetchOrganizationCounts(
  query: OrganizationCountsQuery,
): Promise<OrganizationCounts> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value?.length) params.set(key, String(value));
  }
  return requestGridmasterJson(`/api/gridmaster/organizations/counts?${params}`);
}

export function fetchPlatformOrganization(orgId: string): Promise<PlatformOrganizationDetail> {
  return requestGridmasterJson(`/api/gridmaster/organizations?orgId=${encodeURIComponent(orgId)}`);
}

export function promoteGridmasterAccount(
  email: string,
  accessToken?: string,
): Promise<{ success: true; userId: string | null }> {
  return requestGridmasterJson("/api/gridmaster/accounts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ action: "promote", email }),
  });
}

export function demoteGridmasterAccount(
  input: {
    userId: string;
    orgId: string;
    orgRole: AssignableOrganizationRole;
  },
  accessToken?: string,
): Promise<{ success: true }> {
  return requestGridmasterJson("/api/gridmaster/accounts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ action: "demote", ...input }),
  });
}

export function updateGridmasterAccountActivation(
  input: {
    userId: string;
    deactivate: boolean;
  },
  accessToken?: string,
): Promise<{ success: true }> {
  return requestGridmasterJson("/api/gridmaster/accounts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ action: "setActivation", ...input }),
  });
}

export function updateGridmasterUserActivation(
  input: {
    userId: string;
    orgId: string;
    deactivate: boolean;
  },
  accessToken?: string,
): Promise<{ success: true }> {
  return requestGridmasterJson("/api/gridmaster/users", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(input),
  });
}

export type GridmasterPersonTarget =
  { kind: "user"; userId: string } | { kind: "staff"; employeeId: string };

export function fetchGridmasterPerson(
  target: GridmasterPersonTarget,
): Promise<{ person: GridmasterPersonRecord }> {
  const path =
    target.kind === "user"
      ? `/api/gridmaster/users/${encodeURIComponent(target.userId)}`
      : `/api/gridmaster/staff/${encodeURIComponent(target.employeeId)}`;
  return requestGridmasterJson(path);
}

export function fetchGridmasterStaffActivity(
  employeeId: string,
  range: { from: string; to: string },
): Promise<{ schedule: GridmasterPersonSchedule }> {
  return requestGridmasterJson(
    `/api/gridmaster/staff/${encodeURIComponent(employeeId)}/activity?${new URLSearchParams(range)}`,
    undefined,
    "Couldn't load this schedule.",
  );
}

export function fetchGridmasterPersonNotifications(
  userId: string,
): Promise<{ notifications: GridmasterPersonNotifications }> {
  return requestGridmasterJson(
    `/api/gridmaster/users/${encodeURIComponent(userId)}/notifications`,
    undefined,
    "Couldn't load notifications.",
  );
}

export interface GridmasterPersonHistory {
  entries: EmployeeActivityEntry[];
  truncated: boolean;
}

function personHistoryPath(target: GridmasterPersonTarget): string {
  return target.kind === "user"
    ? `/api/gridmaster/users/${encodeURIComponent(target.userId)}/history`
    : `/api/gridmaster/staff/${encodeURIComponent(target.employeeId)}/history`;
}

export function fetchGridmasterPersonHistory(
  target: GridmasterPersonTarget,
): Promise<GridmasterPersonHistory> {
  return requestGridmasterJson(personHistoryPath(target), undefined, "Couldn't load this history.");
}

export interface GridmasterPersonHistoryExport extends GridmasterPersonHistory {
  exportedAt: string;
  rowCount: number;
}

export function exportGridmasterPersonHistory(
  target: GridmasterPersonTarget,
  accessToken?: string,
): Promise<GridmasterPersonHistoryExport> {
  return requestGridmasterJson(
    `${personHistoryPath(target)}/export`,
    {
      method: "POST",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    },
    "Couldn't export this history.",
  );
}

export function forceLogoutGridmasterUser(
  userId: string,
  accessToken?: string,
): Promise<{ success: true }> {
  return requestGridmasterJson(`/api/gridmaster/users/${encodeURIComponent(userId)}/force-logout`, {
    method: "POST",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
}

export function sendGridmasterPasswordReset(
  email: string,
  accessToken?: string,
): Promise<{ success: true }> {
  return requestGridmasterJson(
    "/api/gridmaster/password-reset",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ email }),
    },
    "Couldn't send that password reset.",
  );
}

export function terminateGridmasterUser(
  userId: string,
  reason: string,
  accessToken?: string,
): Promise<{ success: true; sessionsEnded: boolean }> {
  return requestGridmasterJson(`/api/gridmaster/users/${encodeURIComponent(userId)}/terminate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ reason }),
  });
}

function patchGridmasterPerson(
  userId: string,
  body: Record<string, unknown>,
  accessToken?: string,
): Promise<{ success: true }> {
  return requestGridmasterJson(`/api/gridmaster/users/${encodeURIComponent(userId)}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

export function searchGridmasterStaff(
  query: string,
): Promise<{ staff: GridmasterStaffSearchResult[] }> {
  return requestGridmasterJson("/api/gridmaster/staff", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: query }),
  });
}

export function updateGridmasterPersonName(
  userId: string,
  name: { firstName: string; lastName: string },
  accessToken?: string,
): Promise<{ success: true }> {
  return patchGridmasterPerson(userId, { action: "editName", ...name }, accessToken);
}

export function changeGridmasterPersonEmail(
  userId: string,
  email: string,
  accessToken?: string,
): Promise<{ success: true }> {
  return patchGridmasterPerson(userId, { action: "changeEmail", email }, accessToken);
}

export function resetGridmasterPersonTwoFactor(
  userId: string,
  reason: string,
  accessToken?: string,
): Promise<{ success: true; factorsRemoved: number }> {
  return requestGridmasterJson(
    `/api/gridmaster/users/${encodeURIComponent(userId)}/two-factor-reset`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ reason }),
    },
  );
}

/** Marks an account internal (hidden from clients) or a client account again. */
export function setGridmasterPersonInternal(
  userId: string,
  input: { isInternal: boolean; reason: string },
  accessToken?: string,
): Promise<{ success: true; isInternal: boolean }> {
  return requestGridmasterJson(`/api/gridmaster/users/${encodeURIComponent(userId)}/internal`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(input),
  });
}

export type GridmasterPersonSecurityAction =
  | { action: "endSession"; sessionId: string }
  | { action: "forgetDevice"; deviceId: string }
  | { action: "disablePushDevice"; deviceId: string }
  | { action: "revokeCalendarFeed"; feedId: string }
  | { action: "clearLoginLock" };

export function runGridmasterPersonSecurityAction(
  userId: string,
  input: GridmasterPersonSecurityAction,
  accessToken?: string,
): Promise<{ success: true; loginLock?: { locked: boolean; resetsAt: string | null } | null }> {
  return requestGridmasterJson(`/api/gridmaster/users/${encodeURIComponent(userId)}/security`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(input),
  });
}

export function reinstateGridmasterUser(
  userId: string,
  accessToken?: string,
): Promise<{ success: true }> {
  return requestGridmasterJson(`/api/gridmaster/users/${encodeURIComponent(userId)}/reinstate`, {
    method: "POST",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
}

export function fetchGridmasterInvitations(
  orgId: string,
): Promise<{ invitations: GridmasterInvitationRecord[] }> {
  const params = new URLSearchParams({ orgId });
  return requestGridmasterJson(`/api/gridmaster/invitations?${params}`);
}

export function fetchGridmasterReadOnlySchedule(input: {
  orgId: string;
  startDate: string;
  endDate: string;
}): Promise<{ shifts: GridmasterReadOnlyShiftRow[] }> {
  const params = new URLSearchParams(input);
  return requestGridmasterJson(`/api/gridmaster/schedule?${params}`);
}

export function fetchGridmasterDashboardData(): Promise<GridmasterDashboardData> {
  return requestGridmasterJson("/api/gridmaster/dashboard");
}

export function fetchGridmasterOverview(): Promise<GridmasterOverview> {
  return requestGridmasterJson("/api/gridmaster/overview");
}

export function fetchGridmasterOrgHealth(options?: {
  orgId?: string;
}): Promise<{ organizations: GridmasterOrgHealthSummary[] }> {
  const params = new URLSearchParams();
  if (options?.orgId) params.set("orgId", options.orgId);
  const suffix = params.toString();
  return requestGridmasterJson(`/api/gridmaster/org-health${suffix ? `?${suffix}` : ""}`);
}

export function fetchGridmasterSecurity(): Promise<GridmasterSecuritySummary> {
  return requestGridmasterJson("/api/gridmaster/security");
}

export function fetchPlatformFeatureFlags(): Promise<{ flags: PlatformFeatureFlag[] }> {
  return requestGridmasterJson("/api/gridmaster/platform-flags");
}

/** The last run of every background job. */
export interface GridmasterEmailsQuery {
  orgId?: string;
  noOrg?: boolean;
  result?: EmailResult;
  search?: string;
  /** One person's, by the address their account signs in with. */
  userId?: string;
  page?: number;
}

export function fetchGridmasterEmails(query: GridmasterEmailsQuery): Promise<GridmasterEmailPage> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, String(value));
  }
  return requestGridmasterJson(`/api/gridmaster/emails?${params}`);
}

export function fetchUndeliveredInvitations(): Promise<{ count: number }> {
  return requestGridmasterJson("/api/gridmaster/emails/undelivered-invitations");
}

export function fetchPlatformJobs(): Promise<{ jobs: PlatformJobStatus[] }> {
  return requestGridmasterJson("/api/gridmaster/jobs");
}

/** One job's runs, newest first. */
export function fetchPlatformJobRuns(job: string): Promise<{ runs: PlatformJobRun[] }> {
  return requestGridmasterJson(`/api/gridmaster/jobs?job=${encodeURIComponent(job)}`);
}

export function updatePlatformFeatureFlag(
  input: {
    key: string;
    enabled: boolean;
    /** Null for a switch nobody has touched yet. */
    expectedUpdatedAt: string | null;
  },
  accessToken?: string,
): Promise<{ flag: PlatformFeatureFlag }> {
  return requestGridmasterJson("/api/gridmaster/platform-flags", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(input),
  });
}

export function fetchGridmasterSessions(options?: {
  orgId?: string;
  platform?: "web" | "ios" | "android" | "unknown";
  limit?: number;
  offset?: number;
}): Promise<{
  sessions: GridmasterUserSession[];
  gridmasterSessions: GridmasterUserSession[];
}> {
  const params = new URLSearchParams();
  if (options?.orgId) {
    params.set("orgId", options.orgId);
  }
  if (options?.platform) {
    params.set("platform", options.platform);
  }
  if (typeof options?.limit === "number") {
    params.set("limit", String(options.limit));
  }
  if (typeof options?.offset === "number") {
    params.set("offset", String(options.offset));
  }
  const suffix = params.toString();
  return requestGridmasterJson(`/api/gridmaster/security/sessions${suffix ? `?${suffix}` : ""}`);
}

export function fetchGridmasterBilling(): Promise<GridmasterBillingSummary> {
  return requestGridmasterJson("/api/gridmaster/billing");
}

export interface GridmasterOrgBilling {
  organization: GridmasterBillingOrgSummary;
  stripeMode: "test" | "live" | null;
}

export interface GridmasterPlatformBillingPolicy extends BillingPolicy {
  updatedAt: string;
}

export function fetchGridmasterBillingPolicy(): Promise<{
  platform: GridmasterPlatformBillingPolicy;
}> {
  return requestGridmasterJson("/api/gridmaster/billing-policy");
}

export function fetchGridmasterBillingHistory(): Promise<BillingHistoryReport> {
  return requestGridmasterJson("/api/gridmaster/billing-history");
}

export interface GridmasterSeatHistoryRow {
  seats: number;
  billable_app_users: number | null;
  source: "stripe" | "checkout" | "gridmaster" | "backfill";
  recorded_at: string;
}

export function fetchGridmasterOrgSeatHistory(
  orgId: string,
): Promise<{ seats: GridmasterSeatHistoryRow[] }> {
  return requestGridmasterJson(
    `/api/gridmaster/billing-history?orgId=${encodeURIComponent(orgId)}`,
  );
}

export type GridmasterBillingPolicyInput =
  | { scope: "platform"; values: BillingPolicy; expectedUpdatedAt: string }
  | { scope: "organization"; orgId: string; overrides: BillingPolicyOverrides }
  | { scope: "billing"; off: boolean; reason: string };

export function updateGridmasterBillingPolicy(
  input: GridmasterBillingPolicyInput,
  accessToken?: string,
): Promise<unknown> {
  return requestGridmasterJson("/api/gridmaster/billing-policy", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(input),
  });
}

export function fetchGridmasterOrgBilling(orgId: string): Promise<GridmasterOrgBilling> {
  return requestGridmasterJson(`/api/gridmaster/billing?orgId=${encodeURIComponent(orgId)}`);
}

export function syncGridmasterBilling(orgId: string): Promise<{ success: true }> {
  return requestGridmasterJson("/api/gridmaster/stripe-sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orgId }),
  });
}

export type GridmasterSubscriptionInput =
  | { orgId: string; action: "set_trial_days"; trialDays: number }
  | { orgId: string; action: "end_trial" }
  | { orgId: string; action: "expire_trial" }
  | { orgId: string; action: "cancel" }
  | { orgId: string; action: "cancel_at_period_end" }
  | { orgId: string; action: "sync_seats" }
  | { orgId: string; action: "override_status"; status: string; reason: string }
  | { orgId: string; action: "pause_billing"; reason: string }
  | { orgId: string; action: "resume_billing" }
  | { orgId: string; action: "extend_grace"; days: number; reason: string };

export function updateGridmasterSubscription(
  input: GridmasterSubscriptionInput,
  accessToken?: string,
): Promise<{ success: true }> {
  return requestGridmasterJson("/api/gridmaster/subscription", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(input),
  });
}

export function fetchGridmasterCompliance(): Promise<GridmasterComplianceSummary> {
  return requestGridmasterJson("/api/gridmaster/compliance");
}

export function fetchGridmasterAuditLog(options?: {
  orgId?: string;
  limit?: number;
  offset?: number;
}): Promise<AuditLogEntry[]> {
  const params = new URLSearchParams();
  if (options?.orgId) {
    params.set("orgId", options.orgId);
  }
  if (typeof options?.limit === "number") {
    params.set("limit", String(options.limit));
  }
  if (typeof options?.offset === "number") {
    params.set("offset", String(options.offset));
  }
  const suffix = params.toString();
  return requestGridmasterJson<{ entries: AuditLogEntry[] }>(
    `/api/gridmaster/audit-log${suffix ? `?${suffix}` : ""}`,
  ).then((data) => data.entries);
}

export interface AuditDayCountsResult {
  counts: Record<string, number>;
  total: number;
  truncated: boolean;
}

/**
 * How many events each day of a period holds, independent of which page of
 * rows is loaded. Supports only the filters the count endpoint can apply.
 */
export function fetchAuditLogDayCounts(options: {
  orgId?: string;
  startDate: string;
  endDate: string;
  timeZone?: string | null;
  actionPrefixes?: string[];
  resourceType?: string;
}): Promise<AuditDayCountsResult> {
  const params = new URLSearchParams();
  if (options.orgId) params.set("orgId", options.orgId);
  params.set("startDate", options.startDate);
  params.set("endDate", options.endDate);
  if (options.timeZone) params.set("timeZone", options.timeZone);
  if (options.actionPrefixes?.length) {
    params.set("actionPrefixes", options.actionPrefixes.join(","));
  }
  if (options.resourceType) params.set("resourceType", options.resourceType);

  return requestGridmasterJson<AuditDayCountsResult>(
    `/api/gridmaster/audit-log/day-counts?${params.toString()}`,
  );
}

type AuditLogQueryOptions = {
  orgId?: string;
  action?: string;
  actionPrefix?: string;
  /**
   * Action prefixes to include, OR'd together. Lets a category that spans
   * several prefixes ("Setup", "Access & roles") filter server-side, so
   * pagination counts stay honest.
   */
  actionPrefixes?: string[];
  resourceType?: string;
  actorId?: string;
  target?: string;
  startDate?: string;
  endDate?: string;
  highRiskOnly?: boolean;
  limit?: number;
  offset?: number;
};

function auditLogQuery(options?: AuditLogQueryOptions): URLSearchParams {
  const params = new URLSearchParams();
  if (options?.orgId) {
    params.set("orgId", options.orgId);
  }
  if (options?.action) {
    params.set("action", options.action);
  }
  if (options?.actionPrefix) {
    params.set("actionPrefix", options.actionPrefix);
  }
  if (options?.actionPrefixes?.length) {
    params.set("actionPrefixes", options.actionPrefixes.join(","));
  }
  if (options?.resourceType) {
    params.set("resourceType", options.resourceType);
  }
  if (options?.actorId) {
    params.set("actorId", options.actorId);
  }
  if (options?.target) {
    params.set("target", options.target);
  }
  if (options?.startDate) {
    params.set("startDate", options.startDate);
  }
  if (options?.endDate) {
    params.set("endDate", options.endDate);
  }
  if (options?.highRiskOnly) {
    params.set("highRiskOnly", "true");
  }
  if (typeof options?.limit === "number") {
    params.set("limit", String(options.limit));
  }
  if (typeof options?.offset === "number") {
    params.set("offset", String(options.offset));
  }
  return params;
}

export function fetchGridmasterFullAuditLog(
  options?: AuditLogQueryOptions,
): Promise<FullAuditLogEntry[]> {
  const suffix = auditLogQuery(options).toString();
  return requestGridmasterJson<{ entries: FullAuditLogEntry[] }>(
    `/api/gridmaster/audit-log/full${suffix ? `?${suffix}` : ""}`,
  ).then((data) => data.entries);
}

/** One page of the log with runs grouped; `nextOffset` is null on the last page. */
export function fetchGroupedAuditLog(
  options?: AuditLogQueryOptions,
): Promise<{ entries: ActivityListItem<FullAuditLogEntry>[]; nextOffset: number | null }> {
  const params = auditLogQuery(options);
  params.set("group", "true");
  return requestGridmasterJson<{
    entries: ActivityListItem<FullAuditLogEntry>[];
    nextOffset: number | null;
  }>(`/api/gridmaster/audit-log/full?${params.toString()}`);
}

export function exportGridmasterAuditLog(
  options?: {
    orgId?: string;
    action?: string;
    actionPrefix?: string;
    resourceType?: string;
    actorId?: string;
    target?: string;
    startDate?: string;
    endDate?: string;
    highRiskOnly?: boolean;
    limit?: number;
  },
  accessToken?: string,
): Promise<GridmasterAuditExportResult> {
  return requestGridmasterJson("/api/gridmaster/audit-log/export", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(options ?? {}),
  });
}

export function fetchGridmasterImpersonationHistory(options?: {
  limit?: number;
  offset?: number;
  orgId?: string;
}): Promise<ImpersonationHistoryEntry[]> {
  const params = new URLSearchParams();
  if (options?.orgId) params.set("orgId", options.orgId);
  if (typeof options?.limit === "number") {
    params.set("limit", String(options.limit));
  }
  if (typeof options?.offset === "number") {
    params.set("offset", String(options.offset));
  }
  const suffix = params.toString();
  return requestGridmasterJson<{ entries: ImpersonationHistoryEntry[] }>(
    `/api/gridmaster/impersonation${suffix ? `?${suffix}` : ""}`,
  ).then((data) => data.entries);
}

export function startGridmasterImpersonation(
  input: {
    targetUserId: string;
    justification: string;
    targetOrgId?: string;
    userAgent?: string;
  },
  accessToken?: string,
): Promise<StartImpersonationResult> {
  return requestGridmasterJson<StartImpersonationResult>("/api/gridmaster/impersonation", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ action: "start", ...input }),
  });
}

export function endGridmasterImpersonation(input: {
  sessionId: string;
  reason?: string;
  targetOrgId?: string | null;
}): Promise<{ success: true }> {
  return requestGridmasterJson<{ success: true }>("/api/gridmaster/impersonation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "end", ...input }),
  });
}

export type OrganizationViewSubject = { role: OrganizationViewRole } | { targetUserId: string };

/** Opens a view-only look at an organization; the answer sets the cookie the app reads. */
export function startOrganizationView(
  input: { orgId: string; reason: string } & OrganizationViewSubject,
  accessToken: string,
): Promise<{ expiresAt: string }> {
  return requestGridmasterJson<{ expiresAt: string }>("/api/gridmaster/organization-view", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ action: "start", ...input }),
  });
}

export function fetchOrganizationViewHistory(input: {
  limit: number;
  offset: number;
  orgId?: string;
}): Promise<ImpersonationHistoryEntry[]> {
  const params = new URLSearchParams({
    limit: String(input.limit),
    offset: String(input.offset),
    ...(input.orgId ? { orgId: input.orgId } : {}),
  });
  return requestGridmasterJson<{ entries: ImpersonationHistoryEntry[] }>(
    `/api/gridmaster/organization-view?${params}`,
  ).then((data) => data.entries);
}

export function endOrganizationView(): Promise<{ success: true }> {
  return requestGridmasterJson<{ success: true }>("/api/gridmaster/organization-view", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "end" }),
  });
}

export function archiveGridmasterOrganization(
  orgId: string,
  accessToken?: string,
): Promise<{ billingCancelFailed?: boolean }> {
  return requestGridmasterJson<{ success: true; billingCancelFailed?: boolean }>(
    "/api/gridmaster/organizations/manage",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ action: "archiveOrganization", orgId }),
    },
  );
}

export function restoreGridmasterOrganization(orgId: string): Promise<void> {
  return requestGridmasterJson<{ success: true }>("/api/gridmaster/organizations/manage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "restoreOrganization", orgId }),
  }).then(() => undefined);
}

export function suspendGridmasterOrganization(
  orgId: string,
  reason: string,
  accessToken?: string,
): Promise<void> {
  return requestGridmasterJson<{ success: true }>("/api/gridmaster/organizations/manage", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ action: "suspendOrganization", orgId, reason }),
  }).then(() => undefined);
}

export function unsuspendGridmasterOrganization(orgId: string): Promise<void> {
  return requestGridmasterJson<{ success: true }>("/api/gridmaster/organizations/manage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "unsuspendOrganization", orgId }),
  }).then(() => undefined);
}

export function assignGridmasterOrgRoleByEmail(
  orgId: string,
  email: string,
  role: AssignableOrganizationRole,
  accessToken?: string,
): Promise<void> {
  return requestGridmasterJson<{ success: true }>("/api/gridmaster/organizations/manage", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ action: "assignOrgRoleByEmail", orgId, email, role }),
  }).then(() => undefined);
}

export function createGridmasterOrganizationSetup(
  input: GridmasterOrganizationSetupInput,
  accessToken?: string,
): Promise<{ org: Organization; superAdmin: GridmasterSuperAdminSetupResult }> {
  return requestGridmasterJson<{
    org: Organization;
    superAdmin: GridmasterSuperAdminSetupResult;
  }>("/api/gridmaster/organizations/manage", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ action: "createOrganizationSetup", input }),
  });
}

const signed = (accessToken: string) => ({ Authorization: `Bearer ${accessToken}` });
const signedJson = (accessToken: string) => ({
  "Content-Type": "application/json",
  ...signed(accessToken),
});

/** One person's data requests, or every open one. */
export function fetchDataRequests(userId?: string): Promise<{ requests: DataRequest[] }> {
  return requestGridmasterJson(`/api/gridmaster/data-requests${userId ? `?userId=${userId}` : ""}`);
}

export function recordDataRequest(
  request: { kind: DataRequestKind; userId: string; requestedOn: string },
  accessToken: string,
): Promise<{ request: DataRequest }> {
  return requestGridmasterJson("/api/gridmaster/data-requests", {
    method: "POST",
    headers: signedJson(accessToken),
    body: JSON.stringify(request),
  });
}

export function closeDataRequest(
  id: string,
  close: { status: "done" } | { status: "refused"; note: string },
  accessToken: string,
): Promise<{ success: true }> {
  return requestGridmasterJson(`/api/gridmaster/data-requests/${id}`, {
    method: "PATCH",
    headers: signedJson(accessToken),
    body: JSON.stringify(close),
  });
}

/** Everything held about someone, as the file to send them. */
export function downloadDataCopy(
  id: string,
  accessToken: string,
): Promise<{ exported_at: string } & Record<string, unknown>> {
  return requestGridmasterJson(`/api/gridmaster/data-requests/${id}/copy`, {
    method: "POST",
    headers: signed(accessToken),
  });
}

export function erasePersonData(id: string, accessToken: string): Promise<{ success: true }> {
  return requestGridmasterJson(`/api/gridmaster/data-requests/${id}/erase`, {
    method: "POST",
    headers: signed(accessToken),
  });
}

/** One person's or organization's legal holds, or every open one. */
export function fetchLegalHolds(about?: HoldSubject): Promise<{ holds: LegalHold[] }> {
  return requestGridmasterJson(
    `/api/gridmaster/legal-holds${about ? `?${new URLSearchParams({ ...about })}` : ""}`,
  );
}

export function startLegalHold(
  about: HoldSubject,
  reason: string,
  accessToken: string,
): Promise<{ success: true }> {
  return requestGridmasterJson("/api/gridmaster/legal-holds", {
    method: "POST",
    headers: signedJson(accessToken),
    body: JSON.stringify({ ...about, reason }),
  });
}

export function endLegalHold(id: string, accessToken: string): Promise<{ success: true }> {
  return requestGridmasterJson(`/api/gridmaster/legal-holds/${id}`, {
    method: "DELETE",
    headers: signed(accessToken),
  });
}

/** The records an open legal hold keeps, as a ZIP. */
export async function downloadHoldRecords(id: string, accessToken: string): Promise<Blob> {
  const response = await fetch(resolveClientUrl(`/api/gridmaster/legal-holds/${id}/records`), {
    method: "POST",
    headers: signed(accessToken),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw Object.assign(
      new Error(
        formatClientErrorMessage(body?.error, "Couldn't prepare those records. Try again."),
      ),
      { status: response.status, code: body?.code, method: body?.method },
    );
  }
  return response.blob();
}

export function fetchNotes(about: NoteAbout): Promise<NotesPage> {
  return requestGridmasterJson(`/api/gridmaster/notes?${new URLSearchParams({ ...about })}`);
}

/** The viewer's own open follow-ups, the soonest first. */
export function fetchFollowUps(): Promise<{ followUps: FollowUp[] }> {
  return requestGridmasterJson("/api/gridmaster/notes/follow-ups");
}

function sendNote(path: string, method: string, body?: object): Promise<{ success: true }> {
  return requestGridmasterJson(`/api/gridmaster/notes${path}`, {
    method,
    ...(body
      ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : {}),
  });
}

export const addNote = (about: NoteAbout, note: NoteInput) =>
  sendNote("", "POST", { ...about, ...note });
export const changeNote = (id: string, note: NoteInput) => sendNote(`/${id}`, "PUT", note);
export const finishFollowUp = (id: string) => sendNote(`/${id}`, "PATCH");
export const deleteNote = (id: string) => sendNote(`/${id}`, "DELETE");

export function fetchMessages(): Promise<{ messages: PlatformMessage[] }> {
  return requestGridmasterJson("/api/gridmaster/messages");
}

export function sendMessage(
  message: MessageInput,
  accessToken: string,
): Promise<{ success: true }> {
  return requestGridmasterJson("/api/gridmaster/messages", {
    method: "POST",
    headers: signedJson(accessToken),
    body: JSON.stringify(message),
  });
}

export function stopMessage(id: string, accessToken: string): Promise<{ success: true }> {
  return requestGridmasterJson(`/api/gridmaster/messages/${id}`, {
    method: "DELETE",
    headers: signed(accessToken),
  });
}

export function fetchProblems(): Promise<ProblemsReport> {
  return requestGridmasterJson("/api/gridmaster/problems");
}
