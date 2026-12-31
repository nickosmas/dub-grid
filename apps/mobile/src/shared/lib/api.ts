import {
  mobileAuthLoginResponseSchema,
  mfaMutationResponseSchema,
  mobileBootstrapResponseSchema,
  mobileCreateShiftRequestResponseSchema,
  mobileDashboardResponseSchema,
  mobileMeScheduleResponseSchema,
  mobileNotificationPreferencesResponseSchema,
  mobileProfileChangeRequestActionResponseSchema,
  mobileProfileChangeRequestCreateResponseSchema,
  mobileProfileChangeRequestsResponseSchema,
  mobileProfileAccountUpdateResponseSchema,
  mobileProfileMfaStatusUpdateResponseSchema,
  mobileProfilePhoneUpdateResponseSchema,
  mobileProfileResponseSchema,
  mobileProfileSessionRevokeResponseSchema,
  mobileCalendarSubscriptionIssuedSchema,
  mobileCalendarSubscriptionStatusSchema,
  mobileProfileSessionsResponseSchema,
  mobileNotificationBulkResponseSchema,
  mobileNotificationFacetsSchema,
  mobileNotificationReadResponseSchema,
  mobileNotificationsResponseSchema,
  mobileManagementAccessResponseSchema,
  mobileManagementUserResponseSchema,
  mobileManagementUsersResponseSchema,
  mobileOrgScheduleResponseSchema,
  mobilePersonResponseSchema,
  mobilePersonCreateResponseSchema,
  mobilePeopleResponseSchema,
  mobilePersonInvitationResponseSchema,
  mobilePersonMoveBackResponseSchema,
  mobilePersonMoveBackStateSchema,
  mobilePersonMoveEmailResponseSchema,
  mobilePersonOrgRoleResponseSchema,
  mobilePersonPermissionsResponseSchema,
  mobilePersonStatusUpdateResponseSchema,
  mobilePersonUpdateResponseSchema,
  mobilePushTokenResponseSchema,
  mobileShiftRequestsResponseSchema,
  mobileShiftRequestHistoryResponseSchema,
  mobileShiftSwapOptionsResponseSchema,
  mobileUpdateShiftRequestResponseSchema,
  invitationLookupResponseSchema,
  mobileOrganizationLookupResponseSchema,
  mobileOrgStatusResponseSchema,
  mobileTermsAcceptanceResponseSchema,
  type MobileAuthSession,
  type MobileAuthLoginResponse,
  type MobileCreateShiftRequestBody,
  type MobileBootstrapResponse,
  type MobileOrgStatusResponse,
  type MobileTermsAcceptanceResponse,
  type MobileManagementAccessBody,
  type MobileManagementAccessRemoveBody,
  type MobileManagementUserInvitationActionBody,
  type MobileManagementUserInviteBody,
  type MobileManagementUserRemoveBody,
  type MobileManagementUserUpdateBody,
  type MobilePersonInvitationActionBody,
  type MobilePersonCreateBody,
  type MobilePersonInvitationCreateBody,
  type MobileNotificationPreferences,
  type MobileProfileChangeRequestActionBody,
  type MobileProfileChangeRequestCreateBody,
  type MobileProfileAccountUpdateBody,
  type MobileProfileMfaStatusUpdateBody,
  type MobileProfilePhoneUpdateBody,
  type MobileProfileResponse,
  type MobilePersonMoveBackBody,
  type MobilePersonMoveEmailBody,
  type MobilePersonOrgRoleBody,
  type MobilePersonPermissionsBody,
  type MobilePersonStatusUpdateBody,
  type MobilePersonUpdateBody,
  type MobileScheduleRange,
  type MobileUpdateShiftRequestBody,
  MOBILE_REQUEST_TIMEOUT_MS,
  scheduleChangesResponseSchema,
  MOBILE_APP_VERSION_HEADER,
} from "@dubgrid/contracts";
import {
  ApiResponseError,
  appendQueryParams,
  createHeaders,
  createJsonApiRequest,
} from "@dubgrid/api-client";
import { parseFocusAreaShiftsQuestion, type FocusAreaUpcomingShifts } from "@dubgrid/domain";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";
import {
  authEntryRecorder,
  type AuthEntryRequestKind,
} from "../../features/auth/lib/auth-entry-measurement";
import {
  getAccessTokenExpiry,
  getMobileAuthIdentity,
  getUserIdFromAccessToken,
  isSameMobileAuthIdentity,
} from "./access-token";
import { getMobileEnvConfig } from "./env";
import { reportServerReached } from "./network-state-source";
import { clearAppOutage, isAppOutageError, reportAppOutage } from "./app-outage";
import { isAppUpdateRequiredError, reportAppUpdateRequired } from "./app-update";
import { getStoredValue, setStoredValue } from "./local-storage";
import { startForegroundDeadline } from "./foreground-deadline";
import { parseResponse } from "./parse-response";

type SupabaseSessionLike = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
};

function getAuthEntryRequestKind(path: string): AuthEntryRequestKind | null {
  if (path === "/api/mobile/v1/auth/login") return "login";
  if (path === "/api/mobile/v1/bootstrap") return "bootstrap";
  if (path === "/api/mobile/v1/session-presence") return "session_presence";
  return null;
}

function assertApiBaseUrl(): string {
  return getMobileEnvConfig().apiBaseUrl;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || /aborted/i.test(error.message));
}

// A request past its deadline is a slow server far more often than a lost
// connection (2026-11-13: production queued requests for 15s and more while
// the phone was online), so it doesn't blame the connection.
export const MOBILE_REQUEST_TIMEOUT_MESSAGE = "This is taking longer than it should. Try again.";

/** The app gave up waiting on the server. Not retried: it would only add to the queue. */
export class MobileRequestTimeoutError extends Error {
  constructor() {
    super(MOBILE_REQUEST_TIMEOUT_MESSAGE);
    this.name = "MobileRequestTimeoutError";
  }
}

function createMobileTransportErrorMessage(baseUrl: string, error: unknown): string {
  void baseUrl;
  if (isAbortError(error)) {
    return MOBILE_REQUEST_TIMEOUT_MESSAGE;
  }

  return "Couldn't connect. Check your internet connection and try again.";
}

function createNonJsonApiErrorMessage(baseUrl: string, path: string, response: Response): string {
  void baseUrl;
  void path;
  void response;
  return "Something went wrong on our end. Try again.";
}

const TOKEN_EXPIRY_MARGIN_SECONDS = 30;
const LIVE_TOKEN_LOOKUP_TIMEOUT_MS = 3_000;

/**
 * A query function keeps the token of the render that built it, so a refetch
 * on return to the foreground can still carry one that expired in the
 * background, and it came back 401. An expired token is swapped for the live
 * session's, but only when that session is the same person in the same
 * organization, so a request can never cross an identity boundary.
 */
function isExpiringAccessToken(accessToken: string): boolean {
  const expiresAt = getAccessTokenExpiry(accessToken);
  return expiresAt !== null && expiresAt - Date.now() / 1000 <= TOKEN_EXPIRY_MARGIN_SECONDS;
}

async function resolveLiveAccessToken(accessToken: string): Promise<string> {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  try {
    const { getSupabaseClient } = await import("./supabase");
    const result = await Promise.race([
      getSupabaseClient().auth.getSession(),
      new Promise<null>((resolve) => {
        timeout = setTimeout(() => resolve(null), LIVE_TOKEN_LOOKUP_TIMEOUT_MS);
      }),
    ]);
    const liveToken = result?.data.session?.access_token ?? null;
    if (!liveToken || liveToken === accessToken) return accessToken;
    const sameIdentity = isSameMobileAuthIdentity(
      getMobileAuthIdentity(liveToken),
      getMobileAuthIdentity(accessToken),
    );
    return sameIdentity ? liveToken : accessToken;
  } catch {
    return accessToken;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export async function mobileApiRequest<T>(
  path: string,
  requestedToken: string,
  init: RequestInit,
  parse: (value: unknown) => T,
): Promise<T> {
  // Only an expiring token waits on the lookup; every other request starts
  // in the same tick, as before.
  const accessToken = isExpiringAccessToken(requestedToken)
    ? await resolveLiveAccessToken(requestedToken)
    : requestedToken;
  const send = (token: string) =>
    mobileRequest(
      path,
      {
        ...init,
        headers: createHeaders(init, {
          Authorization: `Bearer ${token}`,
          "Content-Type": init.body !== undefined ? "application/json" : undefined,
        }),
      },
      parse,
      token,
    );

  try {
    return await send(accessToken);
  } catch (error) {
    // Refused while a refresh was finishing: the session is fine, so ask
    // once more with it rather than show "Your session expired". A session
    // that is really gone was signed out before this point and has no token.
    if (!(error instanceof ApiResponseError) || error.status !== 401) throw error;
    const liveToken = await resolveLiveAccessToken(accessToken);
    if (liveToken === accessToken) throw error;
    return send(liveToken);
  }
}

async function mobilePublicApiRequest<T>(
  path: string,
  init: RequestInit,
  parse: (value: unknown) => T,
): Promise<T> {
  const headers = createHeaders(init, {
    "Content-Type": init.body !== undefined ? "application/json" : undefined,
  });

  return mobileRequest(
    path,
    {
      ...init,
      headers,
    },
    parse,
    null,
  );
}

/** `requestToken` is the bearer this request carried, or null for a public call. */
async function mobileRequest<T>(
  path: string,
  init: RequestInit,
  parse: (value: unknown) => T,
  requestToken: string | null,
): Promise<T> {
  const handleAuthFailure = requestToken !== null;
  const measurementRequestKind = getAuthEntryRequestKind(path);
  const measurementStartedAt = globalThis.performance?.now() ?? Date.now();
  let serverTiming: string | null = null;
  let serverDate: string | null = null;
  const baseUrl = assertApiBaseUrl();
  const timeoutController = new AbortController();
  const callerSignal = init.signal;
  const abortFromCaller = () => timeoutController.abort();
  if (callerSignal?.aborted) {
    abortFromCaller();
  } else {
    callerSignal?.addEventListener("abort", abortFromCaller, { once: true });
  }
  let timedOut = false;
  const stopDeadline = startForegroundDeadline(MOBILE_REQUEST_TIMEOUT_MS, () => {
    timedOut = true;
    timeoutController.abort();
  });

  try {
    const answer = await createJsonApiRequest({
      baseUrl,
      path,
      init: {
        ...init,
        headers: createHeaders(init, {
          [MOBILE_APP_VERSION_HEADER]: Constants.expoConfig?.version,
        }),
        signal: timeoutController.signal,
      },
      parse,
      handleAuthFailure,
      onAuthFailure: async () => {
        if (!requestToken) return;
        const { handleRejectedMobileToken } = await import("./auth-reset");
        await handleRejectedMobileToken(requestToken, serverDate);
      },
      onTransportErrorMessage: createMobileTransportErrorMessage,
      onNonJsonErrorMessage: createNonJsonApiErrorMessage,
      onResponse: (response: Response) => {
        reportServerReached();
        serverTiming = response.headers?.get?.("server-timing") ?? null;
        serverDate = response.headers?.get?.("date") ?? null;
      },
    });
    // Signing in works during an outage, so only a signed-in answer ends it.
    if (requestToken !== null) clearAppOutage();
    return answer;
  } catch (error) {
    if (timedOut) throw new MobileRequestTimeoutError();
    if (isAppOutageError(error)) reportAppOutage();
    if (isAppUpdateRequiredError(error)) reportAppUpdateRequired();
    throw error;
  } finally {
    if (measurementRequestKind) {
      const measurementEndedAt = globalThis.performance?.now() ?? Date.now();
      authEntryRecorder.recordRequest(
        measurementRequestKind,
        measurementEndedAt - measurementStartedAt,
        serverTiming,
      );
    }
    callerSignal?.removeEventListener("abort", abortFromCaller);
    stopDeadline();
  }
}

function withQuery(
  path: string,
  query?: {
    startDate?: string;
    endDate?: string;
  },
): string {
  return appendQueryParams(path, query);
}

export type MobileNameMismatchDetails = {
  employeeId: string | null;
  userId: string;
  employeeFirstName: string;
  employeeLastName: string;
  accountFirstName: string;
  accountLastName: string;
};

export type MobileAccountLinkChallenge =
  | {
      kind: "account_found";
      details: MobileNameMismatchDetails;
    }
  | {
      kind: "name_mismatch";
      details: MobileNameMismatchDetails;
    };

export class MobileNameMismatchError extends Error {
  readonly code = "NAME_MISMATCH" as const;

  constructor(
    public readonly details: MobileNameMismatchDetails,
    message = "The name on the account doesn't match the employee record.",
  ) {
    super(message);
    this.name = "MobileNameMismatchError";
  }
}

export class MobileAccountFoundError extends Error {
  readonly code = "ACCOUNT_FOUND" as const;

  constructor(
    public readonly details: MobileNameMismatchDetails,
    message = "An existing account was found for this email.",
  ) {
    super(message);
    this.name = "MobileAccountFoundError";
  }
}

function parseMobileAccountLinkDetails(
  details: Partial<MobileNameMismatchDetails> | undefined,
): MobileNameMismatchDetails | null {
  if (
    !details ||
    typeof details.userId !== "string" ||
    typeof details.employeeFirstName !== "string" ||
    typeof details.employeeLastName !== "string" ||
    typeof details.accountFirstName !== "string" ||
    typeof details.accountLastName !== "string"
  ) {
    return null;
  }

  return {
    employeeId: typeof details.employeeId === "string" ? details.employeeId : null,
    userId: details.userId,
    employeeFirstName: details.employeeFirstName,
    employeeLastName: details.employeeLastName,
    accountFirstName: details.accountFirstName,
    accountLastName: details.accountLastName,
  };
}

export function parseMobileAccountLinkChallenge(error: unknown): MobileAccountLinkChallenge | null {
  if (!(error instanceof ApiResponseError)) {
    return null;
  }
  const payload = error.payload;
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const candidate = payload as {
    code?: unknown;
    details?: Partial<MobileNameMismatchDetails>;
    error?: unknown;
  };
  const details = parseMobileAccountLinkDetails(candidate.details);
  if (!details) {
    return null;
  }

  if (candidate.code === "ACCOUNT_FOUND") {
    return { kind: "account_found", details };
  }

  if (candidate.code === "NAME_MISMATCH") {
    return { kind: "name_mismatch", details };
  }

  return null;
}

export function parseMobileNameMismatchError(error: unknown): MobileNameMismatchError | null {
  const challenge = parseMobileAccountLinkChallenge(error);
  if (challenge?.kind !== "name_mismatch") {
    return null;
  }

  return new MobileNameMismatchError(challenge.details);
}

export type MobileStaffField = "firstName" | "lastName" | "email" | "phone" | "contactNotes";

export type MobileContactConflictReason = "employee_duplicate" | "other_account";

const CONTACT_CONFLICT_FIELDS: Record<string, MobileStaffField> = {
  email: "email",
  phone: "phone",
  name: "firstName",
};

/** The focus areas a person save was refused for, until it says whether to clear or keep their shifts there (51i). */
export function parseFocusAreaShiftsRefusal(error: unknown): FocusAreaUpcomingShifts[] | null {
  if (!(error instanceof ApiResponseError) || error.status !== 409) return null;
  return parseFocusAreaShiftsQuestion(error.payload);
}

/**
 * A save the server rejected for a duplicate email, phone or name, mapped back
 * onto the field that caused it. Without this the 409's message lands in a
 * toast, the offending input stays unmarked, and Save stays enabled to fail the
 * same way again.
 */
export function parseMobileContactConflict(
  error: unknown,
): { field: MobileStaffField; message: string } | null {
  if (!(error instanceof ApiResponseError) || error.status !== 409) {
    return null;
  }
  const payload = error.payload;
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const candidate = payload as { code?: unknown; field?: unknown; message?: unknown };
  if (candidate.code !== "EMPLOYEE_CONTACT_CONFLICT" || typeof candidate.field !== "string") {
    return null;
  }

  const field = CONTACT_CONFLICT_FIELDS[candidate.field];
  if (!field) return null;

  return {
    field,
    message:
      typeof candidate.message === "string" && candidate.message
        ? candidate.message
        : "That value is already used by another person on your team.",
  };
}

/**
 * The per-field errors a 400 carries when the server's own validation rejected
 * the body, so a rule the client missed still lands on the right input.
 */
export function parseMobileStaffFieldErrors(
  error: unknown,
): Partial<Record<MobileStaffField, string>> | null {
  if (!(error instanceof ApiResponseError) || error.status !== 400) {
    return null;
  }
  const payload = error.payload;
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const fieldErrors = (payload as { fieldErrors?: unknown }).fieldErrors;
  if (!fieldErrors || typeof fieldErrors !== "object") {
    return null;
  }

  const mapped: Partial<Record<MobileStaffField, string>> = {};
  for (const [key, value] of Object.entries(fieldErrors as Record<string, unknown>)) {
    if (typeof value === "string" && value) {
      mapped[key as MobileStaffField] = value;
    }
  }

  return Object.keys(mapped).length > 0 ? mapped : null;
}

export function getBootstrap(
  accessToken: string,
  signal?: AbortSignal,
): Promise<MobileBootstrapResponse> {
  return mobileApiRequest(
    "/api/mobile/v1/bootstrap",
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileBootstrapResponseSchema, value),
  );
}

export function acceptCurrentTerms(accessToken: string): Promise<MobileTermsAcceptanceResponse> {
  return mobileApiRequest(
    "/api/mobile/v1/profile/terms",
    accessToken,
    { method: "POST", body: JSON.stringify({}) },
    (value) => parseResponse(mobileTermsAcceptanceResponseSchema, value),
  );
}

export function getOrgStatus(
  accessToken: string,
  signal?: AbortSignal,
): Promise<MobileOrgStatusResponse> {
  return mobileApiRequest(
    "/api/mobile/v1/org-status",
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileOrgStatusResponseSchema, value),
  );
}

export function getProfile(
  accessToken: string,
  signal?: AbortSignal,
): Promise<MobileProfileResponse> {
  return mobileApiRequest(
    "/api/mobile/v1/profile",
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileProfileResponseSchema, value),
  );
}

export function updateProfilePhone(accessToken: string, body: MobileProfilePhoneUpdateBody) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/phone",
    accessToken,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileProfilePhoneUpdateResponseSchema, value),
  );
}

export function updateProfileAccount(accessToken: string, body: MobileProfileAccountUpdateBody) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/account",
    accessToken,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileProfileAccountUpdateResponseSchema, value),
  );
}

export function updateProfileMfaStatus(
  accessToken: string,
  body: MobileProfileMfaStatusUpdateBody = {},
) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/mfa-status",
    accessToken,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileProfileMfaStatusUpdateResponseSchema, value),
  );
}

export function requireMobileCredentialAssurance(accessToken: string) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/credential-assurance",
    accessToken,
    { method: "POST" },
    (value) => parseResponse(mfaMutationResponseSchema, value),
  );
}

export type MobileSignOutScope = "local" | "others" | "global";

/**
 * Records the revocation in DubGrid before the device drops its tokens: API
 * routes verify tokens locally, so a provider sign-out alone leaves a copied
 * access token working until it expires. A 401 here never starts a session
 * teardown, because the caller is already signing out.
 */
export function signOutMobileSessions(
  accessToken: string,
  body: { scope: MobileSignOutScope; reason?: "password_recovery" | "password_change" },
) {
  const init: RequestInit = { method: "POST", body: JSON.stringify(body) };
  return mobileRequest(
    "/api/mobile/v1/auth/sign-out",
    {
      ...init,
      headers: createHeaders(init, {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      }),
    },
    (value) => parseResponse(mfaMutationResponseSchema, value),
    null,
  );
}

export function getProfileChangeRequests(accessToken: string, signal?: AbortSignal) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/change-requests",
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileProfileChangeRequestsResponseSchema, value),
  );
}

export function getAdminProfileChangeRequests(
  accessToken: string,
  signal?: AbortSignal,
  status: "pending" | "past" = "pending",
) {
  return mobileApiRequest(
    `/api/mobile/v1/profile/change-requests?scope=admin${status === "past" ? "&status=past" : ""}`,
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileProfileChangeRequestsResponseSchema, value),
  );
}

export function createProfileChangeRequest(
  accessToken: string,
  body: MobileProfileChangeRequestCreateBody,
) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/change-requests",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileProfileChangeRequestCreateResponseSchema, value),
  );
}

export function updateProfileChangeRequest(
  accessToken: string,
  requestId: string,
  body: MobileProfileChangeRequestActionBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/profile/change-requests/${encodeURIComponent(requestId)}`,
    accessToken,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileProfileChangeRequestActionResponseSchema, value),
  );
}

export function getProfileNotificationPreferences(accessToken: string, signal?: AbortSignal) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/notification-preferences",
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileNotificationPreferencesResponseSchema, value),
  );
}

export function saveProfileNotificationPreferences(
  accessToken: string,
  prefs: MobileNotificationPreferences,
) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/notification-preferences",
    accessToken,
    {
      method: "PUT",
      body: JSON.stringify({ prefs }),
    },
    (value) => parseResponse(mobileNotificationPreferencesResponseSchema, value),
  );
}

export function getProfileSessions(accessToken: string, signal?: AbortSignal) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/sessions",
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileProfileSessionsResponseSchema, value),
  );
}

export function revokeProfileSession(accessToken: string, refreshTokenHash: string) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/sessions",
    accessToken,
    {
      method: "DELETE",
      body: JSON.stringify({ refreshTokenHash }),
    },
    (value) => parseResponse(mobileProfileSessionRevokeResponseSchema, value),
  );
}

const CALENDAR_SUBSCRIPTION_PATH = "/api/mobile/v1/profile/calendar-subscription";

export function getCalendarSubscription(accessToken: string, signal?: AbortSignal) {
  return mobileApiRequest(
    CALENDAR_SUBSCRIPTION_PATH,
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileCalendarSubscriptionStatusSchema, value),
  );
}

export function createCalendarSubscription(accessToken: string) {
  return mobileApiRequest(CALENDAR_SUBSCRIPTION_PATH, accessToken, { method: "POST" }, (value) =>
    parseResponse(mobileCalendarSubscriptionIssuedSchema, value),
  );
}

export function rotateCalendarSubscription(accessToken: string) {
  return mobileApiRequest(CALENDAR_SUBSCRIPTION_PATH, accessToken, { method: "PUT" }, (value) =>
    parseResponse(mobileCalendarSubscriptionIssuedSchema, value),
  );
}

export function revokeCalendarSubscription(accessToken: string) {
  return mobileApiRequest(CALENDAR_SUBSCRIPTION_PATH, accessToken, { method: "DELETE" }, (value) =>
    parseResponse(mobileCalendarSubscriptionStatusSchema, value),
  );
}

export function lookupOrganization(orgSlug: string) {
  return mobilePublicApiRequest(
    `/api/mobile/v1/auth/organization?slug=${encodeURIComponent(orgSlug.trim().toLowerCase())}`,
    { method: "GET" },
    (value) => parseResponse(mobileOrganizationLookupResponseSchema, value),
  );
}

/** A live invitation's organization and invitee's first name; throws for a dead token. */
export function lookupInvitation(token: string) {
  return mobilePublicApiRequest(
    `/api/invitations/lookup?token=${encodeURIComponent(token)}`,
    { method: "GET" },
    (value) => parseResponse(invitationLookupResponseSchema, value),
  );
}

export function loginToOrganization(input: {
  orgSlug: string;
  email: string;
  password: string;
}): Promise<MobileAuthLoginResponse> {
  return mobilePublicApiRequest(
    "/api/mobile/v1/auth/login",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    (value) => parseResponse(mobileAuthLoginResponseSchema, value),
  );
}

export function requestPasswordRecovery(email: string): Promise<{ success: true }> {
  return mobilePublicApiRequest(
    "/api/mobile/v1/auth/recovery-request",
    { method: "POST", body: JSON.stringify({ email }) },
    (value) => {
      if (
        typeof value !== "object" ||
        value === null ||
        (value as { success?: unknown }).success !== true
      ) {
        throw new Error("Couldn't complete that. Try again.");
      }
      return { success: true as const };
    },
  );
}

/** Same answer for every address; only the inbox learns its organizations. */
export function requestDomainReminder(email: string): Promise<{ success: true }> {
  return mobilePublicApiRequest(
    "/api/mobile/v1/auth/domain-reminder",
    { method: "POST", body: JSON.stringify({ email }) },
    (value) => {
      if (
        typeof value !== "object" ||
        value === null ||
        (value as { success?: unknown }).success !== true
      ) {
        throw new Error("Couldn't send that email. Try again.");
      }
      return { success: true as const };
    },
  );
}

function mapSupabaseSessionToMobileAuthSession(
  session: Pick<
    SupabaseSessionLike,
    "access_token" | "refresh_token" | "expires_in" | "token_type"
  >,
): MobileAuthSession {
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresIn: session.expires_in,
    tokenType: session.token_type,
  };
}

export async function verifyMobileTotpFactor(input: {
  session: MobileAuthSession;
  factorId: string;
  code: string;
}): Promise<MobileAuthSession> {
  const { createSeededSupabaseClient } = await import("./supabase");
  const userId = getUserIdFromAccessToken(input.session.accessToken);
  const expiresAt = getAccessTokenExpiry(input.session.accessToken);
  if (!userId || expiresAt === null) {
    throw new Error("Couldn't confirm it's you. Try again.");
  }
  // Challenge and verify are the only round trips. The verified token already
  // carries the access hook's claims at aal2, so it isn't refreshed after.
  const mfaClient = createSeededSupabaseClient({
    access_token: input.session.accessToken,
    refresh_token: input.session.refreshToken,
    expires_at: expiresAt,
    expires_in: input.session.expiresIn,
    token_type: input.session.tokenType,
    user: { id: userId },
  });

  const { data, error } = await mfaClient.auth.mfa.challengeAndVerify({
    factorId: input.factorId,
    code: input.code,
  });

  if (error) {
    throw error;
  }

  return mapSupabaseSessionToMobileAuthSession(data);
}

/**
 * Records that a two-factor sign-in finished. Best-effort, and a 401 never
 * starts a teardown: the sign-in itself has already succeeded.
 */
export async function recordMobileSignInCompleted(accessToken: string): Promise<void> {
  const init: RequestInit = { method: "POST" };
  try {
    await mobileRequest(
      "/api/mobile/v1/auth/sign-in-complete",
      { ...init, headers: createHeaders(init, { Authorization: `Bearer ${accessToken}` }) },
      (value) => parseResponse(mfaMutationResponseSchema, value),
      null,
    );
  } catch {
    // Audit only.
  }
}

/**
 * This install's device id, issued by the server on its first sign-in. Sending
 * it back is what lets a later sign-in from the same phone skip the new-device
 * alert. Sign-out removes session keys by name, so it survives signing out.
 */
export const SESSION_DEVICE_ID_KEY = "dg_device_id";

export function parseSessionPresenceResponse(value: unknown): {
  success: true;
  deviceId: string | null;
} {
  if (typeof value === "object" && value !== null && (value as { success?: unknown }).success) {
    const deviceId = (value as { deviceId?: unknown }).deviceId;
    return { success: true, deviceId: typeof deviceId === "string" ? deviceId : null };
  }

  throw new Error("Couldn't keep you signed in. Try again.");
}

export async function registerMobileSessionPresence(
  accessToken: string,
): Promise<{ success: true }> {
  const platform = getNativeSessionPlatform();
  if (!platform) {
    return { success: true };
  }

  const metadata = getNativeSessionMetadata(
    platform,
    Device.modelName,
    Constants.expoConfig?.version,
  );
  const storedDeviceId = await getStoredValue(SESSION_DEVICE_ID_KEY).catch(() => null);

  const result = await mobileApiRequest(
    "/api/mobile/v1/session-presence",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({
        platform,
        deviceLabel: metadata.deviceLabel,
        ...(metadata.appVersion ? { appVersion: metadata.appVersion } : {}),
        ...(storedDeviceId ? { deviceId: storedDeviceId } : {}),
      }),
    },
    parseSessionPresenceResponse,
  );

  if (result.deviceId && result.deviceId !== storedDeviceId) {
    await setStoredValue(SESSION_DEVICE_ID_KEY, result.deviceId).catch(() => undefined);
  }
  return { success: true };
}

export function getNativeSessionMetadata(
  platform: "ios" | "android",
  modelName: string | null | undefined,
  appVersion: string | null | undefined,
): { deviceLabel: string; appVersion: string | null } {
  return {
    deviceLabel: modelName?.trim() || (platform === "ios" ? "iPhone" : "Android device"),
    appVersion: appVersion?.trim() || null,
  };
}

export function getMySchedule(
  accessToken: string,
  query?: MobileScheduleRange,
  signal?: AbortSignal,
) {
  return mobileApiRequest(
    withQuery("/api/mobile/v1/me/schedule", query),
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileMeScheduleResponseSchema, value),
  );
}

/** Your days whose change was published since you last looked (item 62). */
export function getScheduleChanges(accessToken: string, signal?: AbortSignal) {
  return mobileApiRequest(
    "/api/mobile/v1/me/schedule-changes",
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(scheduleChangesResponseSchema, value),
  );
}

/** Marks what you were shown as seen, on every device. */
export function markScheduleChangesSeen(accessToken: string, through: string) {
  return mobileApiRequest(
    "/api/mobile/v1/me/schedule-changes",
    accessToken,
    { method: "POST", body: JSON.stringify({ through }) },
    (value) => value as { seenAt: string },
  );
}

function getNativeSessionPlatform(): "ios" | "android" | null {
  if (Platform.OS === "ios" || Platform.OS === "android") {
    return Platform.OS;
  }

  return null;
}

export function getOrgSchedule(
  accessToken: string,
  query?: MobileScheduleRange,
  signal?: AbortSignal,
) {
  return mobileApiRequest(
    withQuery("/api/mobile/v1/org/schedule", query),
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileOrgScheduleResponseSchema, value),
  );
}

export function getDashboard(
  accessToken: string,
  query?: MobileScheduleRange,
  signal?: AbortSignal,
) {
  return mobileApiRequest(
    withQuery("/api/mobile/v1/dashboard", query),
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileDashboardResponseSchema, value),
  );
}

export function getShiftRequests(
  accessToken: string,
  query?: MobileScheduleRange,
  signal?: AbortSignal,
) {
  return mobileApiRequest(
    withQuery("/api/mobile/v1/shift-requests", query),
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileShiftRequestsResponseSchema, value),
  );
}

export function getShiftRequestHistory(
  accessToken: string,
  query?: {
    limit?: number;
    cursorCreatedAt?: string;
    cursorId?: string;
    /** Part of the name of anyone on the request. */
    search?: string;
    outcome?: "approved" | "not_approved";
    /** Just this request, whatever its status or its date. */
    requestId?: string;
  },
  signal?: AbortSignal,
) {
  return mobileApiRequest(
    appendQueryParams("/api/mobile/v1/shift-requests/history", {
      limit: query?.limit?.toString(),
      search: query?.search,
      outcome: query?.outcome,
      cursorCreatedAt: query?.cursorCreatedAt,
      cursorId: query?.cursorId,
      requestId: query?.requestId,
    }),
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileShiftRequestHistoryResponseSchema, value),
  );
}

export function getShiftSwapOptions(
  accessToken: string,
  query: MobileScheduleRange & {
    requesterEmpId: string;
    requesterShiftDate: string;
  },
  signal?: AbortSignal,
) {
  return mobileApiRequest(
    withQuery("/api/mobile/v1/shift-requests/swap-options", query),
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileShiftSwapOptionsResponseSchema, value),
  );
}

export function createShiftRequest(accessToken: string, body: MobileCreateShiftRequestBody) {
  return mobileApiRequest(
    "/api/mobile/v1/shift-requests",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileCreateShiftRequestResponseSchema, value),
  );
}

export function updateShiftRequest(
  accessToken: string,
  requestId: string,
  body: MobileUpdateShiftRequestBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/shift-requests/${requestId}`,
    accessToken,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileUpdateShiftRequestResponseSchema, value),
  );
}

export type MobileNotificationsListParams = {
  /** One alert by id, for a deep link that may name an older one. */
  id?: string;
  limit?: number;
  cursorCreatedAt?: string;
  cursorId?: string;
  category?: string;
  type?: string;
  priority?: "low" | "normal" | "high" | "critical";
  read?: "unread" | "read";
  search?: string;
  archived?: "inbox" | "archived" | "any";
  sort?: "asc" | "desc";
};

export function getNotifications(
  accessToken: string,
  params: MobileNotificationsListParams = {},
  signal?: AbortSignal,
) {
  const query: Record<string, string | undefined> = {
    id: params.id,
    limit: params.limit ? String(params.limit) : undefined,
    cursorCreatedAt: params.cursorCreatedAt,
    cursorId: params.cursorId,
    category: params.category,
    type: params.type,
    priority: params.priority,
    read: params.read,
    search: params.search,
    archived: params.archived,
    sort: params.sort,
  };
  return mobileApiRequest(
    appendQueryParams("/api/mobile/v1/notifications", query),
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileNotificationsResponseSchema, value),
  );
}

export function markNotificationRead(accessToken: string, notificationId: string) {
  return mobileApiRequest(
    `/api/mobile/v1/notifications/${notificationId}`,
    accessToken,
    { method: "PATCH" },
    (value) => parseResponse(mobileNotificationReadResponseSchema, value),
  );
}

export function markAllNotificationsRead(accessToken: string) {
  return mobileApiRequest(
    "/api/mobile/v1/notifications/read-all",
    accessToken,
    { method: "POST" },
    (value) => parseResponse(mobileNotificationReadResponseSchema, value),
  );
}

export function getNotificationFacets(accessToken: string, signal?: AbortSignal) {
  return mobileApiRequest(
    "/api/mobile/v1/notifications/facets",
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobileNotificationFacetsSchema, value),
  );
}

export function bulkUpdateNotifications(
  accessToken: string,
  body: {
    ids: string[];
    action: "read" | "unread" | "archive" | "unarchive";
  },
) {
  return mobileApiRequest(
    "/api/mobile/v1/notifications/actions",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileNotificationBulkResponseSchema, value),
  );
}

export function getPeople(accessToken: string, signal?: AbortSignal) {
  return mobileApiRequest(
    "/api/mobile/v1/people",
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobilePeopleResponseSchema, value),
  );
}

export function createMobilePerson(accessToken: string, body: MobilePersonCreateBody) {
  return mobileApiRequest(
    "/api/mobile/v1/people",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePersonCreateResponseSchema, value),
  );
}

export type MobileContactCheckResult = {
  email: { conflict: boolean; reason?: MobileContactConflictReason } | null;
  phone: { conflict: boolean } | null;
};

/**
 * Pre-flight duplicate check for the add and edit person forms. Callers treat a
 * failure as "no conflict found": a flaky check must never be what stops a
 * legitimate save, and the 409 on submit is still there as the real gate.
 */
export function checkMobilePersonContact(
  accessToken: string,
  body: {
    email?: string;
    phone?: string;
    excludeEmployeeId?: string;
  },
) {
  return mobileApiRequest(
    "/api/mobile/v1/people/contact-check",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => value as MobileContactCheckResult,
  );
}

export type MobileOwnContactCheckResult = { emailTaken: boolean; phoneTaken: boolean };

/**
 * Pre-flight check for your own profile's email and phone. Like the person
 * check, a failure reads as "not taken": the save is still the real gate.
 */
export function checkMobileOwnContact(
  accessToken: string,
  body: { email?: string; phone?: string },
  signal?: AbortSignal,
) {
  return mobileApiRequest(
    "/api/mobile/v1/profile/contact-check",
    accessToken,
    { method: "POST", body: JSON.stringify(body), signal },
    (value) => {
      const result = value as Partial<MobileOwnContactCheckResult> | null;
      return {
        emailTaken: result?.emailTaken === true,
        phoneTaken: result?.phoneTaken === true,
      };
    },
  );
}

export function getMobilePerson(accessToken: string, personId: string, signal?: AbortSignal) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}`,
    accessToken,
    { method: "GET", signal },
    (value) => parseResponse(mobilePersonResponseSchema, value),
  );
}

export function updateMobilePersonStatus(
  accessToken: string,
  personId: string,
  body: MobilePersonStatusUpdateBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/status`,
    accessToken,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePersonStatusUpdateResponseSchema, value),
  );
}

export function updateMobilePerson(
  accessToken: string,
  personId: string,
  body: MobilePersonUpdateBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}`,
    accessToken,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePersonUpdateResponseSchema, value),
  );
}

export function createMobilePersonInvitation(
  accessToken: string,
  personId: string,
  body: MobilePersonInvitationCreateBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/invitation`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePersonInvitationResponseSchema, value),
  );
}

export function resendMobilePersonInvitation(
  accessToken: string,
  personId: string,
  body: MobilePersonInvitationActionBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/invitation`,
    accessToken,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePersonInvitationResponseSchema, value),
  );
}

export function revokeMobilePersonInvitation(
  accessToken: string,
  personId: string,
  body: MobilePersonInvitationActionBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/invitation`,
    accessToken,
    {
      method: "DELETE",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePersonInvitationResponseSchema, value),
  );
}

/**
 * The org role on its own. Separate from management access on purpose: the
 * access badge on a person's profile sets the role without touching whichever
 * departments they manage.
 */
export function changeMobilePersonOrgRole(
  accessToken: string,
  personId: string,
  body: MobilePersonOrgRoleBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/access`,
    accessToken,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePersonOrgRoleResponseSchema, value),
  );
}

/** Move to a new email: ends their sign-in here and invites the new address. Needs fresh proof. */
export function moveMobilePersonToNewEmail(
  accessToken: string,
  personId: string,
  body: MobilePersonMoveEmailBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/move-email`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePersonMoveEmailResponseSchema, value),
  );
}

/** The email a moved person can go back to, or null when there is none. */
export function getMobilePersonMoveBack(
  accessToken: string,
  personId: string,
  signal?: AbortSignal,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/move-back`,
    accessToken,
    { signal },
    (value) => parseResponse(mobilePersonMoveBackStateSchema, value),
  );
}

/** Undoes Move to a new email for someone who can open their old mailbox again. Needs fresh proof. */
export function moveMobilePersonBackToOldEmail(
  accessToken: string,
  personId: string,
  body: MobilePersonMoveBackBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/move-back`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePersonMoveBackResponseSchema, value),
  );
}

export function updateMobilePersonPermissions(
  accessToken: string,
  personId: string,
  body: MobilePersonPermissionsBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/permissions`,
    accessToken,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePersonPermissionsResponseSchema, value),
  );
}

export function updateMobilePersonManagementAccess(
  accessToken: string,
  personId: string,
  body: MobileManagementAccessBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/management-access`,
    accessToken,
    {
      method: "PUT",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileManagementAccessResponseSchema, value),
  );
}

export function removeMobilePersonManagementAccess(
  accessToken: string,
  personId: string,
  body: MobileManagementAccessRemoveBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/people/${personId}/management-access`,
    accessToken,
    {
      method: "DELETE",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileManagementAccessResponseSchema, value),
  );
}

export function getManagementUsers(accessToken: string, signal?: AbortSignal) {
  return mobileApiRequest("/api/mobile/v1/management-users", accessToken, { signal }, (value) =>
    parseResponse(mobileManagementUsersResponseSchema, value),
  );
}

export function inviteMobileManagementUser(
  accessToken: string,
  body: MobileManagementUserInviteBody,
) {
  return mobileApiRequest(
    "/api/mobile/v1/management-users",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileManagementUserResponseSchema, value),
  );
}

export function updateMobileManagementUser(
  accessToken: string,
  personId: string,
  body: MobileManagementUserUpdateBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/management-users/${encodeURIComponent(personId)}`,
    accessToken,
    {
      method: "PUT",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileManagementUserResponseSchema, value),
  );
}

export function removeMobileManagementUser(
  accessToken: string,
  personId: string,
  body: MobileManagementUserRemoveBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/management-users/${encodeURIComponent(personId)}`,
    accessToken,
    {
      method: "DELETE",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileManagementUserResponseSchema, value),
  );
}

export function updateMobileManagementUserInvitation(
  accessToken: string,
  personId: string,
  body: MobileManagementUserInvitationActionBody,
) {
  return mobileApiRequest(
    `/api/mobile/v1/management-users/${encodeURIComponent(personId)}/invitation`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobileManagementUserResponseSchema, value),
  );
}

/**
 * Stops pushes to this device during a teardown. A 401 here never starts a
 * teardown: the caller is the teardown, and re-entering it used to stall every
 * forced sign-out for five seconds while it waited on itself (41d1).
 */
export function disablePushToken(
  accessToken: string,
  device: { platform: "ios" | "android"; expoPushToken: string },
) {
  const init: RequestInit = {
    method: "POST",
    body: JSON.stringify({ ...device, disabled: true }),
  };
  return mobileRequest(
    "/api/mobile/v1/push-tokens",
    {
      ...init,
      headers: createHeaders(init, {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      }),
    },
    (value) => parseResponse(mobilePushTokenResponseSchema, value),
    null,
  );
}

export function registerPushToken(
  accessToken: string,
  body: {
    platform: "ios" | "android";
    expoPushToken: string;
    disabled?: boolean;
  },
) {
  return mobileApiRequest(
    "/api/mobile/v1/push-tokens",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    (value) => parseResponse(mobilePushTokenResponseSchema, value),
  );
}
