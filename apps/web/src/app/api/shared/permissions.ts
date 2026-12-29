import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import {
  buildPermissionContext,
  scheduleViewerVisibility,
  type PlatformPermission,
  type PlatformAccess,
  type ScheduleVisibility,
} from "@dubgrid/authz";
import { fetchHiddenEmployeeIds, fetchHiddenInternalUserIds } from "@dubgrid/data-access";
import { ACCOUNT_DISABLED_CODE, ACCOUNT_DISABLED_MESSAGE } from "@dubgrid/domain";
import type { AdminPermissions, OrganizationRole } from "@/types";
import {
  createRequestSupabaseClient,
  readSessionOrgId,
  requireAuthenticatedUser,
  requirePlatformPermission,
} from "@/lib/api-auth";
import type { OrganizationView } from "@/lib/organization-view";
import { ORGANIZATION_VIEW_COOKIE_NAME } from "@/lib/organization-view-cookie";
import { readOrganizationView } from "@/lib/organization-view-request";
import { sandboxEndedResponse } from "@/lib/sandbox-ended";
import { getServiceClient } from "@/lib/supabase-service";
import {
  BILLING_ACCESS_SELECT,
  evaluateOrgBillingAccess,
  getPlatformBillingPolicy,
} from "@/lib/billing-policy";
import { findUsableSandbox } from "@/lib/sandbox-access";
import { getSandboxFromCookie, SANDBOX_COOKIE_NAME } from "@/lib/sandbox-cookie";
import { cacheGet, cacheSet, CacheKey, TTL } from "@/lib/cache";
import { API_ERRORS } from "@dubgrid/client-errors";
import logger from "@/lib/logger";
import { readPlatformLead, PlatformLead } from "@/lib/platform-team";

// True when the caller's employees row in the effective org is inactive (Away).
// Reported to the client for the Away banner; it grants and removes nothing.
export async function isCallerInactive(
  serviceClient: SupabaseClient,
  userId: string,
  orgId: string,
): Promise<boolean> {
  const { data } = await serviceClient
    .from("employees")
    .select("status")
    .eq("user_id", userId)
    .eq("org_id", orgId)
    .maybeSingle();
  return (data?.status as string | null) === "inactive";
}

type PermissionContext = ReturnType<typeof buildPermissionContext>;

interface OrgPermissionOptions {
  allowLockedOrganization?: boolean;
  allowDuringSetup?: boolean;
  /**
   * Opt out of the sandbox-redirect that requireOrgPermissions normally
   * applies when the caller has an active sandbox cookie. Use this for
   * endpoints that legitimately need to operate on the user's non-sandbox
   * org while they're in sandbox mode — for example, the billing read
   * endpoint, which must show the source organization's real Stripe state.
   */
  ignoreSandbox?: boolean;
  /**
   * An already-verified caller, to skip re-verifying the same token.
   *
   * `getUser()` is a network round trip to Supabase Auth on every call — it
   * never reads from the cookie. A route that ran requireAuthenticatedUser /
   * requireAuthenticatedUserWithClaims and then calls this helper pays that
   * round trip twice for one request. Pass the user from the first call.
   *
   * Only ever pass a `User` that came out of one of those helpers in *this*
   * request. Anything else skips authentication entirely.
   */
  actor?: User;
  /**
   * The request changes the organization's data. A Gridmaster who is not a
   * member may then act only through an active impersonation of it, started by
   * the same auth session, matching migration 075 in the database (F-75).
   */
  gridmasterNeedsImpersonation?: boolean;
  /**
   * `gridmasterNeedsImpersonation`, except while the organization is still being
   * set up: nobody works in it yet, so whoever creates it saves its first
   * configuration without impersonating anyone.
   */
  impersonationWaivedDuringSetup?: boolean;
  /**
   * What a DubGrid team role needs to make this request in an organization it
   * doesn't belong to. Such a caller then passes as a Gridmaster for this
   * request only; without it, every team role but the Owner's is refused.
   */
  platformPermission?: PlatformPermission;
}

export const GRIDMASTER_IMPERSONATION_REQUIRED =
  "Start an impersonation of this organization to change its data.";

/** An active, unexpired impersonation of `orgId` started by this auth session. */
async function hasActiveImpersonation(
  serviceClient: ReturnType<typeof getServiceClient>,
  input: { gridmasterId: string; orgId: string; authSessionId: string },
): Promise<boolean> {
  const { data, error } = await serviceClient
    .from("impersonation_sessions")
    .select("session_id")
    .eq("gridmaster_id", input.gridmasterId)
    .eq("target_org_id", input.orgId)
    .eq("auth_session_id", input.authSessionId)
    .is("ended_at", null)
    .gt("expires_at", new Date().toISOString())
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export interface AuthorizedOrgRequest {
  actor: User;
  permissions: PermissionContext;
  /** The caller's DubGrid team role, when that is what admitted them. */
  /** What the caller holds on the DubGrid team, when that is what let them in. */
  platformAccess: PlatformAccess;
  serviceClient: ReturnType<typeof getServiceClient>;
  userClient: ReturnType<typeof createRequestSupabaseClient>;
  /**
   * The effective org id this request is authorized against. May differ
   * from the orgId argument the caller passed in: when the caller is in
   * sandbox mode, requireOrgPermissions redirects to the sandbox org id.
   *
   * Endpoints that perform org-scoped writes MUST use this field, not
   * the orgId from the request body. Otherwise, the permission check
   * validates against the sandbox while the actual mutation lands on
   * the real organization — exactly the data leak the redirect is meant
   * to prevent.
   */
  orgId: string;
  /** What this viewer may see about a publish (item 46f). */
  scheduleVisibility: ScheduleVisibility;
  /**
   * Set when a DubGrid team member is only viewing. `actor` is then not a member
   * of the organization, so a read made as them comes back empty.
   */
  viewing?: OrganizationView;
}

function forbiddenResponse(message: string = API_ERRORS.FORBIDDEN) {
  return NextResponse.json({ error: message }, { status: 403 });
}

function unavailableResponse() {
  return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
}

function lockedOrganizationResponse() {
  return NextResponse.json(
    {
      error:
        "Organization unavailable. Your organization opens up once your administrator finishes setup.",
    },
    { status: 403 },
  );
}

function archivedOrganizationResponse() {
  return NextResponse.json({ error: "This organization is no longer available." }, { status: 403 });
}

/**
 * isOrganizationSetupComplete, but it stops re-running once an org has passed.
 *
 * The raw check is seven full table scans, and requireOrgPermissions runs it on
 * all but a handful of its call sites — including /api/billing, which loads on
 * every page. For a live org that is seven queries per request forever, to
 * re-confirm something that became true during onboarding and stays true.
 *
 * Only `true` is ever written. That asymmetry is the whole design:
 *
 * - incomplete -> complete is the transition a user is actively waiting on
 *   ("I finished setup, why is it still locked?"). Never caching `false` means
 *   the very next request after the last setup step sees the change, with no
 *   invalidation to wire up at ~25 config write sites and no way for one of
 *   them to be missed later.
 * - complete -> incomplete only happens before a Super Admin has finished
 *   onboarding, or when no active staff are left, and the TTL bounds it. It is
 *   a UX gate rather than a security boundary.
 */
/**
 * In-process memo in front of the Redis lookup, holding only `true`.
 *
 * Redis is a network round trip, and this check runs on every org-scoped API
 * request — so on a single page load it was paid once per request in the
 * fan-out, for an answer that changes at most a few times in an org's life.
 * Measured against a distant Upstash region it was the single largest cost in
 * the post-login fan-out, several hundred milliseconds where the underlying
 * queries total under ten.
 *
 * Only `true` is memoized, exactly mirroring what is cached in Redis and for
 * the same reason: incomplete -> complete is the transition a user is actively
 * waiting on, so an org mid-setup must keep re-checking. The window is well
 * inside the Redis TTL, so this shortens how long a `true` is trusted by
 * nothing — it only avoids re-asking across requests that arrive together.
 */
const SETUP_COMPLETE_MEMO_TTL_MS = 30_000;
const setupCompleteMemo = new Map<string, number>();

/** Test seam: clears the in-process setup-complete memo between cases. */
export function resetOrgSetupCompleteMemo(): void {
  setupCompleteMemo.clear();
}

async function isOrganizationSetupCompleteCached(
  serviceClient: ReturnType<typeof getServiceClient>,
  orgId: string,
): Promise<boolean> {
  const memoizedUntil = setupCompleteMemo.get(orgId);
  if (memoizedUntil !== undefined && memoizedUntil > Date.now()) {
    return true;
  }

  const key = CacheKey.orgSetupComplete(orgId);
  if (await cacheGet<boolean>(key)) {
    setupCompleteMemo.set(orgId, Date.now() + SETUP_COMPLETE_MEMO_TTL_MS);
    return true;
  }

  const complete = await isOrganizationSetupComplete(serviceClient, orgId);
  if (complete) {
    await cacheSet(key, true, TTL.STABLE);
    setupCompleteMemo.set(orgId, Date.now() + SETUP_COMPLETE_MEMO_TTL_MS);
  }
  return complete;
}

async function isOrganizationSetupComplete(
  serviceClient: ReturnType<typeof getServiceClient>,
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
  const gateError = setupFinishedResult.error ?? activeEmployeesResult.error;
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

  const results = [
    focusAreasResult,
    shiftCategoriesResult,
    jobsResult,
    certificationsResult,
    orgRolesResult,
    departmentsResult,
  ];
  const error = results.find((result) => result.error)?.error;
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

/**
 * Standalone version of the sandbox-redirect logic that
 * requireOrgPermissions does internally. Use this in endpoints that
 * take orgId from the request body and need to ensure all downstream
 * reads/writes target the user's sandbox (not the body's orgId).
 *
 * Returns the effective org id — the sandbox id if the caller has a
 * valid active sandbox cookie and isn't a gridmaster, otherwise the
 * requestedOrgId unchanged.
 *
 * Mutates nothing. Caller is responsible for using the returned id.
 */
export async function resolveEffectiveOrgId(
  req: NextRequest,
  userId: string,
  requestedOrgId: string,
): Promise<string> {
  const sandboxCookieValue = req.cookies.get(SANDBOX_COOKIE_NAME)?.value;
  if (!sandboxCookieValue) return requestedOrgId;
  const sb = getSandboxFromCookie(`${SANDBOX_COOKIE_NAME}=${sandboxCookieValue}`);
  const auth = await requireAuthenticatedUser(req);
  if (
    !sb ||
    "response" in auth ||
    auth.user.id !== userId ||
    sb.userId !== userId ||
    sb.sessionId !== auth.sessionId
  ) {
    throw new Error("Invalid Test Sandbox session state");
  }
  const svc = getServiceClient();
  const ownedSandbox = await findUsableSandbox(svc, {
    sandboxOrgId: sb.sandboxOrgId,
    userId,
    sessionId: auth.sessionId,
  });
  if (!ownedSandbox) throw new Error("Invalid Test Sandbox ownership state");
  if (ownedSandbox.isSample) return ownedSandbox.id;
  if (await readPlatformLead(svc, userId)) return requestedOrgId;
  return ownedSandbox.id as string;
}

/**
 * Admits a DubGrid team member viewing an organization, as the role they chose.
 * Null when this request isn't part of a view. Changes never get this far: the
 * sign-in check refuses them first.
 */
async function authorizeOrganizationView(
  req: NextRequest,
  orgId: string,
  isAllowed: (permissions: PermissionContext) => boolean,
  caller: { user: User; sessionId: string | null },
): Promise<AuthorizedOrgRequest | { response: NextResponse } | null> {
  let sessionId = caller.sessionId;
  if (sessionId == null) {
    const auth = await requireAuthenticatedUser(req);
    if ("response" in auth) return { response: auth.response };
    if (auth.user.id !== caller.user.id) return { response: forbiddenResponse() };
    sessionId = auth.sessionId;
  }
  const viewing = await readOrganizationView(req, caller.user.id, sessionId);
  if (!viewing) return null;
  if ("response" in viewing) return viewing;
  const { view } = viewing;
  if (view.orgId !== orgId) return { response: forbiddenResponse(API_ERRORS.NOT_ORG_MEMBER) };

  const serviceClient = getServiceClient();
  const { data: organization, error } = await serviceClient
    .from("organizations")
    .select("staff_see_shift_changes, staff_see_publisher, staff_see_absence_names")
    .eq("id", orgId)
    .maybeSingle();
  if (error || !organization) {
    logger.error({ err: error, orgId }, "organization view: organization read failed");
    return { response: unavailableResponse() };
  }
  const permissions = buildPermissionContext(view.orgRole, orgId, view.adminPermissions);
  if (!isAllowed(permissions)) {
    return { response: forbiddenResponse(API_ERRORS.INSUFFICIENT_PERMISSION) };
  }
  return {
    // "Yours" in a view that follows someone is theirs. A view only reads, so
    // nothing is ever recorded as done by them.
    actor: view.targetUserId
      ? { ...caller.user, id: view.targetUserId, email: undefined }
      : caller.user,
    permissions,
    platformAccess: [],
    serviceClient,
    userClient: createRequestSupabaseClient(req),
    orgId,
    scheduleVisibility: scheduleViewerVisibility(permissions, {
      staffSeeShiftChanges: organization.staff_see_shift_changes as boolean | null,
      staffSeePublisher: organization.staff_see_publisher as boolean | null,
      staffSeeAbsenceNames: organization.staff_see_absence_names as boolean | null,
    }),
    viewing: view,
  };
}

export async function requireOrgPermissions(
  req: NextRequest,
  orgId: string,
  isAllowed: (permissions: PermissionContext) => boolean,
  options?: OrgPermissionOptions,
): Promise<AuthorizedOrgRequest | { response: NextResponse }> {
  let auth = options?.actor
    ? { user: options.actor, sessionId: null as string | null, sessionOrgId: null as string | null }
    : await requireAuthenticatedUser(req);
  if ("response" in auth) {
    return { response: auth.response };
  }

  if (req.cookies?.get(ORGANIZATION_VIEW_COOKIE_NAME)) {
    const viewed = await authorizeOrganizationView(req, orgId, isAllowed, auth);
    if (viewed) return viewed;
  }

  // `ignoreSandbox` exists so read-only endpoints (billing) can show the
  // real org's state while the caller is sandboxed. It must never be
  // combined with a mutating request — that would let a sandboxed caller
  // write to their real org. Fail loudly (programming error, not a runtime
  // condition) rather than silently allowing it if a future endpoint gets
  // this wrong.
  if (options?.ignoreSandbox && req.method !== "GET" && req.method !== "HEAD") {
    throw new Error(
      `requireOrgPermissions: ignoreSandbox must not be used with ${req.method} — it bypasses the sandbox redirect and would let a sandboxed caller mutate their real org.`,
    );
  }

  const serviceClient = getServiceClient();

  // ── Sandbox org-redirect ────────────────────────────────────────────
  // Many endpoints accept `orgId` from the client (URL/body/query), and
  // some client code derives that orgId from the unrefreshed JWT — which
  // still points at the user's real organization. Without this redirect, a
  // settings/save POST issued while the user is "inside" a sandbox would
  // mutate the real organization.
  //
  // When the user has an active sandbox cookie (verified server-side
  // here), route ALL org-scoped checks to their sandbox regardless of
  // the orgId argument. Gridmasters intentionally manage other orgs, so
  // we exempt them — their actions on non-sandbox orgs stay as-is. Their own
  // sample organization is the exception: there they are only its Super Admin.
  // Endpoints can also opt out via { ignoreSandbox: true } when they
  // legitimately need to operate on the real organization (e.g. billing).
  const sandboxCookieValue = options?.ignoreSandbox
    ? null
    : req.cookies.get(SANDBOX_COOKIE_NAME)?.value;
  let redirectedToSandbox = false;
  let inSample = false;
  if (sandboxCookieValue) {
    const sb = getSandboxFromCookie(`${SANDBOX_COOKIE_NAME}=${sandboxCookieValue}`);
    if (auth.sessionId == null) {
      const sessionAuth = await requireAuthenticatedUser(req);
      if ("response" in sessionAuth || sessionAuth.user.id !== auth.user.id) {
        return { response: forbiddenResponse() };
      }
      auth = sessionAuth;
    }
    if (!sb || sb.userId !== auth.user.id || sb.sessionId !== auth.sessionId) {
      return { response: sandboxEndedResponse(req.nextUrl.protocol) };
    }
    let ownedSandbox: Awaited<ReturnType<typeof findUsableSandbox>>;
    try {
      ownedSandbox = await findUsableSandbox(serviceClient, {
        sandboxOrgId: sb.sandboxOrgId,
        userId: auth.user.id,
        sessionId: auth.sessionId as string,
      });
    } catch (error) {
      logger.error({ error, orgId }, "requireOrgPermissions: sandbox read failed");
      return { response: unavailableResponse() };
    }
    if (ownedSandbox?.isSample) {
      orgId = ownedSandbox.id;
      redirectedToSandbox = true;
      inSample = true;
    } else if (ownedSandbox) {
      let lead: PlatformLead | null;
      try {
        lead = await readPlatformLead(serviceClient, auth.user.id);
      } catch (error) {
        logger.error({ error, orgId }, "requireOrgPermissions: platform read failed");
        return { response: unavailableResponse() };
      }
      if (!lead) {
        orgId = ownedSandbox.id;
        redirectedToSandbox = true;
      }
    } else {
      return { response: sandboxEndedResponse(req.nextUrl.protocol) };
    }
  }

  const userClient = createRequestSupabaseClient(req);
  // Started with the reads below rather than after them: each needs only the
  // organization, and waiting added two serial round trips to every request.
  // The setup answer is ignored for a Gridmaster and anyone refused first.
  const platformPolicy = getPlatformBillingPolicy(serviceClient);
  // A sandbox was given what its lessons need when it was made.
  const setupCompleteAnswer =
    options?.allowDuringSetup || redirectedToSandbox
      ? null
      : isOrganizationSetupCompleteCached(serviceClient, orgId);
  setupCompleteAnswer?.catch(() => {});
  const [membershipRead, profileRead, organizationRead, employeeRead, leadRead] = await Promise.all(
    [
      serviceClient
        .from("organization_memberships")
        .select("org_role, admin_permissions")
        .eq("user_id", auth.user.id)
        .eq("org_id", orgId)
        .is("archived_at", null)
        .maybeSingle(),
      serviceClient
        .from("profiles")
        .select("deactivated_at, terminated_at")
        .eq("id", auth.user.id)
        .maybeSingle(),
      serviceClient
        .from("organizations")
        .select(
          `archived_at, suspended_at, workspace_kind, subscription_status, trial_ends_at, staff_see_shift_changes, staff_see_publisher, staff_see_absence_names, ${BILLING_ACCESS_SELECT}`,
        )
        .eq("id", orgId)
        .maybeSingle(),
      serviceClient
        .from("employees")
        .select("suspended_at")
        .eq("user_id", auth.user.id)
        .eq("org_id", orgId)
        .maybeSingle(),
      serviceClient.from("platform_leads").select("role").eq("user_id", auth.user.id).maybeSingle(),
    ],
  );
  // Each read below refuses someone (deactivated, suspended, archived, locked),
  // so a failed one must not pass for a row that isn't there.
  const readError =
    membershipRead.error ??
    profileRead.error ??
    organizationRead.error ??
    employeeRead.error ??
    leadRead.error;
  if (readError) {
    logger.error({ error: readError, orgId }, "requireOrgPermissions: access read failed");
    return { response: unavailableResponse() };
  }
  const membership = membershipRead.data;
  const profile = profileRead.data;
  const organization = organizationRead.data;
  const employee = employeeRead.data;

  // The JWT hook refuses these accounts at the next token issue; this covers
  // the token they already hold. Without it a deactivated user kept every
  // organization API for as long as they never signed out.
  if (profile?.deactivated_at != null || profile?.terminated_at != null) {
    return {
      response: NextResponse.json(
        { error: ACCOUNT_DISABLED_MESSAGE, code: ACCOUNT_DISABLED_CODE },
        { status: 403 },
      ),
    };
  }

  let platformAccess: PlatformAccess =
    leadRead.data && !inSample ? [leadRead.data.role as PlatformLead] : [];
  if (platformAccess.length === 0 && !membership && !inSample && options?.platformPermission) {
    const platform = await requirePlatformPermission(req, options.platformPermission);
    if (!("response" in platform) && platform.user.id === auth.user.id) {
      platformAccess = platform.access;
    }
  }
  const isGridmaster = platformAccess.length > 0;
  if (!isGridmaster && !membership) {
    return { response: forbiddenResponse(API_ERRORS.NOT_ORG_MEMBER) };
  }

  // A membership alone isn't enough: `orgId` comes from the client, and only
  // the session's own organization has passed the token hook's checks (F-194).
  if (!isGridmaster) {
    let sessionOrgId = auth.sessionOrgId;
    if (options?.actor) {
      const session = await readSessionOrgId(req);
      if ("response" in session) return { response: session.response };
      sessionOrgId = session.sessionOrgId;
    }
    // A token naming no organization opens none: the hook drops the claim when
    // the session's organization is archived or suspended or the membership
    // ended, and membership in another organization doesn't stand in for it.
    if (!redirectedToSandbox && sessionOrgId !== orgId) {
      return { response: forbiddenResponse(API_ERRORS.NOT_ORG_MEMBER) };
    }
    if (employee?.suspended_at != null) {
      return { response: forbiddenResponse(API_ERRORS.NOT_ORG_MEMBER) };
    }
    // A sandbox membership outlives the access it was entered with, so a sandbox
    // opens only through the cookie that re-checks that access (F-198).
    if (organization?.workspace_kind === "sandbox" && !redirectedToSandbox) {
      return { response: forbiddenResponse(API_ERRORS.NOT_ORG_MEMBER) };
    }
  }

  const settingUp =
    options?.impersonationWaivedDuringSetup === true &&
    isGridmaster &&
    !(await isOrganizationSetupComplete(serviceClient, orgId));
  if (options?.gridmasterNeedsImpersonation && isGridmaster && !membership && !settingUp) {
    // A caller passed as `actor` came without its session; verify the token once more.
    if (auth.sessionId == null) {
      const sessionAuth = await requireAuthenticatedUser(req);
      if ("response" in sessionAuth || sessionAuth.user.id !== auth.user.id) {
        return { response: forbiddenResponse() };
      }
      auth = sessionAuth;
    }
    const impersonating =
      auth.sessionId != null &&
      (await hasActiveImpersonation(serviceClient, {
        gridmasterId: auth.user.id,
        orgId,
        authSessionId: auth.sessionId,
      }));
    if (!impersonating) {
      return { response: forbiddenResponse(GRIDMASTER_IMPERSONATION_REQUIRED) };
    }
  }

  // The Edge proxy intentionally excludes /api routes. Without this server
  // check, a user holding a pre-archive JWT could continue calling every
  // service-role route that uses this helper until their token refreshes.
  // Gridmasters retain access so the platform can inspect or restore an
  // archived Organization through its dedicated management tools.
  if (!isGridmaster && organization?.archived_at != null) {
    return { response: archivedOrganizationResponse() };
  }

  const role = isGridmaster
    ? "gridmaster"
    : ((membership?.org_role as OrganizationRole | null) ?? "user");
  const permissions = buildPermissionContext(
    role,
    orgId,
    (membership?.admin_permissions as AdminPermissions | null) ?? null,
  );

  const billingAccess = await evaluateOrgBillingAccess(serviceClient, organization, {
    policy: await platformPolicy,
  });
  if (billingAccess.isLocked && !options?.allowLockedOrganization && !permissions.isGridmaster) {
    return { response: lockedOrganizationResponse() };
  }

  if (!isAllowed(permissions)) {
    return { response: forbiddenResponse(API_ERRORS.INSUFFICIENT_PERMISSION) };
  }

  if (setupCompleteAnswer && !permissions.isGridmaster) {
    const setupComplete = await setupCompleteAnswer;
    if (!setupComplete) {
      return { response: lockedOrganizationResponse() };
    }
  }

  return {
    actor: auth.user,
    permissions,
    platformAccess,
    serviceClient,
    userClient,
    orgId,
    scheduleVisibility: scheduleViewerVisibility(permissions, {
      staffSeeShiftChanges: organization?.staff_see_shift_changes as boolean | null | undefined,
      staffSeePublisher: organization?.staff_see_publisher as boolean | null | undefined,
      staffSeeAbsenceNames: organization?.staff_see_absence_names as boolean | null | undefined,
    }),
  };
}

/** The user ids this request's viewer must not be shown: internal (QA) accounts, unless they may see them. */
/** Staff email and phone: the permission the People page and staff export name "contact details". */
export function canSeeContactDetails(permissions: PermissionContext): boolean {
  return (
    permissions.isGridmaster === true ||
    permissions.isSuperAdmin === true ||
    permissions.canViewEmployeeDetails === true
  );
}

export function fetchHiddenPeople(auth: AuthorizedOrgRequest): Promise<string[]> {
  return fetchHiddenInternalUserIds(auth.serviceClient, {
    userId: auth.actor.id,
    isGridmaster: auth.permissions.isGridmaster,
  });
}

/** The staff ids, in this request's organization, whose shifts its viewer must not be shown. */
export async function fetchHiddenStaffIds(auth: AuthorizedOrgRequest): Promise<Set<string>> {
  const hiddenUserIds = await fetchHiddenPeople(auth);
  return new Set(await fetchHiddenEmployeeIds(auth.serviceClient, auth.orgId, hiddenUserIds));
}

/**
 * A member acting on their own record in their session's organization (F-217):
 * any active, unsuspended member, during setup and a billing lock too. The
 * organization the browser sends is checked like any other, so a membership
 * elsewhere, an Offboarded row or a suspension can't reach it.
 */
export function requireSelfServiceOrg(
  req: NextRequest,
  orgId: string,
): Promise<AuthorizedOrgRequest | { response: NextResponse }> {
  return requireOrgPermissions(req, orgId, () => true, {
    allowDuringSetup: true,
    allowLockedOrganization: true,
  });
}
