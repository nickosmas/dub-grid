"use client";

import type { Employee } from "@dubgrid/domain";
import type { MfaLifecycleRequest } from "@dubgrid/contracts";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import type { RecurringShift, ShiftMap } from "@/types";
import type { NotificationPreferenceMap } from "@/features/account/shared/preferences";
import type { Permissions } from "@/features/permissions/shared";
import type {
  CalendarSubscriptionIssued,
  CalendarSubscriptionStatus,
} from "@/features/account/shared/calendar-subscription";
import {
  EmployeeContactConflictError,
  EmployeeProfileConflictError,
} from "@/features/employees/client";

export interface TermsAcceptanceStatus {
  acceptedCurrentTerms: boolean;
  acceptedVersion: string | null;
}

export interface SelfProfileRecord {
  first_name: string | null;
  last_name: string | null;
  mfa_enabled: boolean;
}

export interface AccountSelfProfileData {
  profile: SelfProfileRecord | null;
  /** False when the caller has no active membership in the requested org. */
  isOrgMember: boolean;
  employee: Employee | null;
  /** Management department IDs from the caller's org membership — distinct
   *  from `employee.departmentIds`, which is scheduled departments. */
  managementDepartmentIds: number[];
  shifts: ShiftMap;
  recurringShifts: RecurringShift[];
}

export interface AccountSessionRecord {
  id: string;
  userId: string;
  orgId: string | null;
  supabaseSessionId: string | null;
  platform: "web" | "ios" | "android" | null;
  appVersion: string | null;
  deviceLabel: string | null;
  browserName: string | null;
  browserVersion: string | null;
  ipAddress: string | null;
  locationCity: string | null;
  locationCountry: string | null;
  lastActiveAt: string;
  createdAt: string;
  refreshTokenHash: string;
}

export interface AccountIdentity {
  firstName: string | null;
  lastName: string | null;
  displayName: string | null;
  orgSlug: string | null;
  hasOrganizationMembership: boolean;
}

export interface ProfileRequestedChanges {
  firstName?: string;
  lastName?: string;
  employmentType?: "full_time" | "part_time";
  certificationId?: number | null;
  focusAreaIds?: number[];
  roleIds?: number[];
  departmentIds?: number[];
}

export interface ProfileChangeRequest {
  id: string;
  orgId: string;
  requesterUserId: string | null;
  requesterEmployeeId: string | null;
  requesterEmployeeVersion: number | null;
  requesterName: string;
  requesterEmail: string | null;
  type: "profile_update" | "account_deletion";
  status: "pending" | "approved" | "rejected" | "cancelled";
  requestedChanges: ProfileRequestedChanges;
  currentValues: Record<string, unknown>;
  requestNote: string;
  resolverUserId: string | null;
  resolverName?: string | null;
  resolverNote: string;
  resolvedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface AccountOrgContext {
  orgId: string | null;
  isGridmaster: boolean;
}

export interface AccountPermissionsResponse {
  permissions: Permissions;
  // Self-employment shape, used by web nav (Header.tsx) to detect
  // "management-only, non-admin" accounts that should only see Schedule +
  // People, never Dashboard. Defaults to false when the caller has no
  // employees row for the effective org (gridmaster, unlinked super_admin).
  isOnSchedule?: boolean;
  isManagementUser?: boolean;
  ownAvatarColor?: number | null;
  /** Set in a DubGrid team member's sample organization, where they are only its Super Admin. */
  inSample?: boolean;
  // True when the caller is admin/super_admin/gridmaster and has no
  // verified TOTP factor — drives a dismissible nag banner, never a block.
}

export interface AccessibleOrganization {
  org_id: string;
  org_name: string;
  org_slug: string | null;
  is_active: boolean;
}

export interface InvitationLookup {
  /** The invitee's first name, which the phone app greets them by. */
  firstName: string | null;
  orgName: string | null;
  orgSlug: string | null;
  /** ISO timestamp. Only a live invitation has one; a dead token gets no body fields. */
  expiresAt: string | null;
}

/**
 * `created` — a fresh, already-confirmed account was made for the invitee.
 * `existing` — the address already has an account; sign in with its password.
 */
export interface InvitationRegistration {
  status: "created" | "existing";
}

async function requestJson<T>(
  input: string,
  init?: RequestInit,
  options: { deadline?: boolean } = {},
): Promise<T> {
  const response = options.deadline
    ? await fetchWithTimeout(input, init)
    : await fetch(input, init);
  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json")
    ? ((await response.json()) as Record<string, unknown>)
    : null;

  if (!response.ok) {
    throw Object.assign(
      new Error(formatClientErrorMessage(body?.error, "Couldn't update your account. Try again.")),
      { status: response.status, code: body?.code, method: body?.method },
    );
  }

  return body as T;
}

export function fetchTermsAcceptanceStatus(): Promise<TermsAcceptanceStatus> {
  return requestJson<TermsAcceptanceStatus>("/api/account/terms", undefined, { deadline: true });
}

export function recordCurrentTermsAcceptance(): Promise<{ success: true }> {
  return requestJson<{ success: true }>(
    "/api/account/terms",
    {
      method: "POST",
    },
    { deadline: true },
  );
}

export function clearLogoutCleanup(): Promise<{ success: true }> {
  return requestJson<{ success: true }>("/api/account/logout-cleanup", {
    method: "POST",
  });
}

export function fetchAccountIdentity(): Promise<AccountIdentity> {
  return requestJson<AccountIdentity>("/api/account/identity");
}

export function fetchAccountOrgContext(): Promise<AccountOrgContext> {
  return requestJson<AccountOrgContext>("/api/account/org-context", undefined, { deadline: true });
}

export function fetchAccountPermissions(): Promise<AccountPermissionsResponse> {
  return requestJson<AccountPermissionsResponse>("/api/account/permissions", undefined, {
    deadline: true,
  });
}

export function fetchSelfProfileData(orgId: string | null): Promise<AccountSelfProfileData> {
  const params = new URLSearchParams();
  if (orgId) {
    params.set("orgId", orgId);
  }
  const suffix = params.toString();
  return requestJson<AccountSelfProfileData>(`/api/account/self${suffix ? `?${suffix}` : ""}`);
}

export async function fetchSelfPeriodShifts(
  orgId: string,
  range: { startDate: string; endDate: string },
): Promise<ShiftMap> {
  const params = new URLSearchParams({ orgId, start: range.startDate, end: range.endDate });
  const { shifts } = await requestJson<{ shifts: ShiftMap }>(`/api/account/self/shifts?${params}`);
  return shifts;
}

export function fetchCalendarSubscriptionStatus(): Promise<CalendarSubscriptionStatus> {
  return requestJson<CalendarSubscriptionStatus>("/api/account/calendar-subscription");
}

export function createCalendarSubscription(): Promise<CalendarSubscriptionIssued> {
  return requestJson<CalendarSubscriptionIssued>("/api/account/calendar-subscription", {
    method: "POST",
  });
}

export function rotateCalendarSubscription(): Promise<CalendarSubscriptionIssued> {
  return requestJson<CalendarSubscriptionIssued>("/api/account/calendar-subscription", {
    method: "PUT",
  });
}

export function revokeCalendarSubscription(): Promise<CalendarSubscriptionStatus> {
  return requestJson<CalendarSubscriptionStatus>("/api/account/calendar-subscription", {
    method: "DELETE",
  });
}

export function updateSelfProfileDetails(input: {
  firstName: string | null;
  lastName: string | null;
  orgId: string | null;
}): Promise<{
  profile: SelfProfileRecord | null;
  employee: Employee | null;
}> {
  return requestJson("/api/account/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

/** Whether someone else holds the email or phone you're about to give yourself. */
export async function checkOwnContact(input: {
  orgId: string | null;
  email: string | null;
  phone: string | null;
}): Promise<{ emailTaken: boolean; phoneTaken: boolean }> {
  const response = await fetch("/api/account/profile/contact-check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error(`Contact check failed with ${response.status}`);
  return response.json();
}

export function updateSelfProfilePhone(input: {
  orgId: string;
  phone: string;
  expectedVersion?: number;
}): Promise<{ employee: Employee }> {
  return fetch("/api/account/profile/phone", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }).then(async (response) => {
    const body = (await response.json().catch(() => null)) as {
      code?: string;
      employee?: Employee;
      error?: string;
      field?: "email" | "phone";
      message?: string;
    } | null;
    if (response.status === 409 && body?.code === "EMPLOYEE_CONFLICT" && body.employee) {
      throw new EmployeeProfileConflictError(body.employee);
    }
    if (
      response.status === 409 &&
      body?.code === "EMPLOYEE_CONTACT_CONFLICT" &&
      (body.field === "email" || body.field === "phone")
    ) {
      throw new EmployeeContactConflictError(
        body.message ?? body.error ?? "Contact details are already in use.",
        body.field,
      );
    }
    if (!response.ok) {
      throw new Error(
        formatClientErrorMessage(body?.error, "Couldn't update your phone number. Try again."),
      );
    }
    if (!body?.employee) {
      throw new Error("The server saved the phone but did not return the updated staff profile.");
    }
    return { employee: body.employee };
  });
}

export function fetchOwnProfileChangeRequests(
  orgId: string,
): Promise<{ requests: ProfileChangeRequest[] }> {
  const params = new URLSearchParams({ orgId });
  return requestJson(`/api/account/change-requests?${params}`);
}

export function createOwnProfileChangeRequest(input: {
  orgId: string;
  type: "profile_update" | "account_deletion";
  requestedChanges?: ProfileRequestedChanges;
  requestNote?: string;
}): Promise<{ request: ProfileChangeRequest }> {
  return requestJson("/api/account/change-requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function cancelOwnProfileChangeRequest(
  requestId: string,
): Promise<{ success: true; request: ProfileChangeRequest }> {
  return requestJson(`/api/account/change-requests/${requestId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "cancel" }),
  });
}

/** People's profile change requests; "past" reads every answered one, null every status. */
export function fetchPeopleProfileChangeRequests(
  orgId: string,
  status: ProfileChangeRequest["status"] | "past" | null = "pending",
  employeeId?: string,
): Promise<{ requests: ProfileChangeRequest[] }> {
  const params = new URLSearchParams({
    orgId,
    ...(status ? { status } : {}),
    ...(employeeId ? { employeeId } : {}),
  });
  return requestJson(`/api/people/change-requests?${params}`);
}

export function resolvePeopleProfileChangeRequest(input: {
  orgId: string;
  requestId: string;
  action: "approve" | "reject";
  resolverNote?: string;
  accessToken?: string;
}): Promise<{ success: true; request: ProfileChangeRequest }> {
  const params = new URLSearchParams({ orgId: input.orgId });
  return requestJson(`/api/people/change-requests/${input.requestId}?${params}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(input.accessToken ? { Authorization: `Bearer ${input.accessToken}` } : {}),
    },
    body: JSON.stringify({
      action: input.action,
      resolverNote: input.resolverNote,
    }),
  });
}

export function fetchNotificationPreferences(): Promise<{
  prefs: NotificationPreferenceMap | null;
}> {
  return requestJson("/api/account/notification-preferences");
}

export function saveNotificationPreferences(
  prefs: NotificationPreferenceMap,
): Promise<{ prefs: NotificationPreferenceMap }> {
  return requestJson("/api/account/notification-preferences", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefs }),
  });
}

export function requestMfaLifecycle(body: MfaLifecycleRequest, accessToken?: string) {
  return requestJson<unknown>(
    "/api/account/mfa-lifecycle",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(body),
    },
    { deadline: true },
  );
}

export function fetchMfaReenrollStatus(): Promise<{
  reenrollRequired: boolean;
  /** Asked of everyone on the DubGrid team, not after a reset. */
  forTeam?: boolean;
}> {
  return requestJson("/api/account/mfa-status", { method: "GET" }, { deadline: true });
}

export function updateMfaStatus(accessToken?: string): Promise<{
  profile: SelfProfileRecord | null;
}> {
  return requestJson(
    "/api/account/mfa-status",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({}),
    },
    { deadline: true },
  );
}

export function requireCredentialAssurance(accessToken: string): Promise<{ success: true }> {
  return requestJson(
    "/api/account/credential-assurance",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    { deadline: true },
  );
}

export function fetchAccountSessions(): Promise<{
  active: AccountSessionRecord[];
  stale: AccountSessionRecord[];
}> {
  return requestJson("/api/account/sessions");
}

export function signOutAccountSessions(
  scope: "others" | "global",
  accessToken: string,
  reason?: "password_change",
): Promise<{ success: true }> {
  return requestJson(
    "/api/auth/sign-out",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(reason ? { scope, reason } : { scope }),
    },
    { deadline: true },
  );
}

export function revokeAccountSession(
  refreshTokenHash: string,
  accessToken?: string,
): Promise<{ success: true }> {
  return requestJson(
    "/api/account/sessions",
    {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ refreshTokenHash }),
    },
    { deadline: true },
  );
}

export function fetchAccessibleOrganizations(): Promise<{
  organizations: AccessibleOrganization[];
}> {
  return requestJson("/api/auth/organizations");
}

export function switchBrowserOrganization(targetOrgId: string): Promise<{ success: true }> {
  return requestJson("/api/auth/organizations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ targetOrgId }),
  });
}

// Starts the org's trial on the first super_admin login. Idempotent + self-gated
// to super_admins server-side, so it is safe to call after any genuine login.
export function startBrowserTrial(orgId: string): Promise<{ success: true }> {
  return requestJson("/api/auth/start-trial", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orgId }),
  });
}

/**
 * Destroys this session's sandbox and any whose session has ended, and clears
 * the sandbox cookie (the `/api/test-sandbox` "exit" action). A sandbox open
 * on another device stays. Used in two auth paths:
 * - on the next login, to wipe a sandbox left over from a session that ended
 *   without an explicit exit (involuntary logout / browser close);
 * - before a user-initiated sign-out, so the sandbox is gone before logout.
 * Idempotent and self-gated server-side: a no-op when the user owns no sandbox.
 */
export function exitSandbox(): Promise<{ success: true }> {
  return requestJson("/api/test-sandbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "exit" }),
  });
}

export function fetchInvitationLookup(token: string): Promise<InvitationLookup> {
  const params = new URLSearchParams({ token });
  return requestJson(`/api/invitations/lookup?${params}`);
}

/**
 * Creates the invitee's auth account, pre-confirmed, using the invitation token
 * as proof of the address. Replaces `supabase.auth.signUp()` here: that mailed
 * a redundant "Confirm your email" and returned no session, which stalled the
 * invite until the invitee clicked it.
 */
export function registerInvitedUser(input: {
  token: string;
  email: string;
  password: string;
}): Promise<InvitationRegistration> {
  return requestJson("/api/invitations/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

/** Whose invitation to the DubGrid team this is. Rejects for a link that no longer works. */
export function fetchTeamInvitation(token: string): Promise<{ email: string }> {
  return postTeamInvitation({ token });
}

/** Sets the invited account's first password, which uses the link up. */
export function acceptTeamInvitation(token: string, password: string): Promise<{ email: string }> {
  return postTeamInvitation({ token, password });
}

function postTeamInvitation(body: { token: string; password?: string }) {
  return requestJson<{ email: string }>(
    "/api/team-invitation",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { deadline: true },
  );
}

/**
 * Tells the server this web session is in use, so the token hook keeps
 * renewing it (128). Best effort: a missed report only shortens the session.
 */
export async function reportWebSessionActivity(): Promise<void> {
  try {
    await fetchWithTimeout("/api/auth/session-activity", { method: "POST" });
  } catch {
    // The next report, five minutes of use later, tries again.
  }
}

/**
 * Records that a two-factor sign-in finished, once the session is in its
 * organization. Best-effort: an audit write must never hold up signing in.
 */
export async function recordBrowserSignInCompleted(): Promise<void> {
  try {
    await fetchWithTimeout("/api/auth/login/complete", { method: "POST" });
  } catch {
    // The sign-in itself has already succeeded.
  }
}
