import { orgDb } from "@/lib/db/org-db";
import { hiddenAbsenceTypeFor } from "@/lib/server/absence-visibility";
import { NextRequest, NextResponse } from "next/server";
import { Timer, withTiming } from "@/lib/server-timing";
import type {
  DbAbsenceType,
  DbCoverageRequirement,
  DbDepartment,
  DbFocusArea,
  DbIndicatorType,
  DbJobDefinition,
  DbNamedItem,
  DbOrganization,
  DbShiftCategory,
} from "@dubgrid/db-types";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import { findUsableSandbox } from "@/lib/sandbox-access";
import { getServiceClient, getUncachedServiceClient } from "@/lib/supabase-service";
import { requireAuthenticatedUserWithClaims } from "@/lib/api-auth";
import { parseHost } from "@/lib/subdomain";
import { getImpersonationFromCookie, IMPERSONATION_COOKIE_NAME } from "@/lib/impersonation";
import { verifyImpersonationSession } from "@/lib/impersonation-server";
import { getSandboxFromCookie, SANDBOX_COOKIE_NAME } from "@/lib/sandbox-cookie";
import { buildScheduleAssignmentOptions } from "@/lib/assignable-shifts";
import {
  rowToAbsenceType,
  rowToCoverageRequirement,
  rowToDepartment,
  rowToFocusArea,
  rowToIndicatorType,
  rowToJobDefinition,
  rowToNamedItem,
  rowToOrganization,
  rowToShiftCategory,
} from "@/lib/db/mappers";
import {
  ABSENCE_TYPE_COLS,
  COVERAGE_REQ_COLS,
  DEPARTMENT_COLS,
  FOCUS_AREA_COLS,
  INDICATOR_TYPE_COLS,
  JOB_COLS,
  NAMED_ITEM_COLS,
  ORGANIZATION_COLS,
  ORG_ROLE_COLS,
  SHIFT_CATEGORY_COLS,
  fetchAllRowsResult,
} from "@/lib/db/shared";
import logger from "@/lib/logger";
import { CacheKey, cacheThrough, TTL } from "@/lib/cache";
import { isBootstrapConfigBundle } from "@/lib/server/bootstrap-config-bundle";
import { withTimeoutOrThrow } from "@/lib/with-timeout";
import { BILLING_ACCESS_SELECT, evaluateOrganizationAccess } from "@/lib/billing-policy";

// The bootstrap fan-out is the authenticated shell's only blocking request.
// Four and a half seconds was short enough for a cold WebKit/Firefox navigation
// to turn a still-progressing database read into a 500, leaving the user at the
// recovery screen even though the organization was available. Keep a firm bound
// (so a genuinely stalled dependency still recovers) while allowing one normal
// slow browser navigation to finish.
const BOOTSTRAP_DEADLINE_MS = 10_000;

function timeBootstrapStage<T>(
  timer: Timer,
  deadlineAt: number,
  name: string,
  work: () => PromiseLike<T>,
): Promise<T> {
  const remainingMs = Math.max(1, deadlineAt - Date.now());
  return timer.time(name, () =>
    withTimeoutOrThrow(Promise.resolve(work()), remainingMs, `organization bootstrap ${name}`),
  );
}

async function resolveOrganizationId(
  req: NextRequest,
  claims: Record<string, unknown>,
  userId: string | null,
): Promise<{
  orgId: string | null;
  isGridmaster: boolean;
  /** False when the id came from the request's host rather than verified state. */
  fromVerifiedState?: boolean;
}> {
  const impersonationCookie = req.cookies.get(IMPERSONATION_COOKIE_NAME)?.value;
  const impersonation = impersonationCookie
    ? getImpersonationFromCookie(`${IMPERSONATION_COOKIE_NAME}=${impersonationCookie}`)
    : null;

  // The cookie is client-writable — only a real (JWT-verified) gridmaster
  // gets to use it, and only when its sessionId matches a still-active
  // impersonation_sessions row owned by them. Use the row's target_org_id,
  // not the cookie's copy.
  if (impersonation?.targetOrgId && claims.platform_role === "gridmaster" && userId) {
    const verified = await verifyImpersonationSession(
      getServiceClient(),
      impersonation.sessionId,
      userId,
      typeof claims.session_id === "string" ? claims.session_id : "",
    );
    if (verified) {
      return { orgId: verified.targetOrgId, isGridmaster: false, fromVerifiedState: true };
    }
  }

  // Sandbox mode: when the user has an active sandbox cookie matching their
  // auth id, treat the sandbox org as the bootstrap target.
  //
  // The ownership row is re-checked here rather than assumed. Middleware does
  // verify the cookie, but it never runs on this request — its matcher excludes
  // `api` — so the previous comment's claim that it had ("middleware already
  // verified... before this request landed") was not true for any caller. That
  // left an attacker-supplied Cookie header naming an arbitrary org id, with
  // only the downstream requireOrgPermissions membership check between it and a
  // full org bootstrap. This mirrors the same query api-auth.ts runs.
  const sandboxCookieValue = req.cookies.get(SANDBOX_COOKIE_NAME)?.value;
  const sandbox = sandboxCookieValue
    ? getSandboxFromCookie(`${SANDBOX_COOKIE_NAME}=${sandboxCookieValue}`)
    : null;
  if (sandbox && userId && sandbox.userId === userId) {
    const ownedSandbox = await findUsableSandbox(getServiceClient(), {
      sandboxOrgId: sandbox.sandboxOrgId,
      userId,
      sessionId: sandbox.sessionId,
    });

    if (ownedSandbox) {
      return { orgId: ownedSandbox.id, isGridmaster: false, fromVerifiedState: true };
    }
    // Not theirs (or gone): fall through to the real claims rather than
    // honouring the cookie.
  }

  if (claims.platform_role === "gridmaster") {
    return { orgId: null, isGridmaster: true };
  }

  if (typeof claims.org_id === "string" && claims.org_id.length > 0) {
    return { orgId: claims.org_id, isGridmaster: false, fromVerifiedState: true };
  }

  const parsedHost = parseHost(req.headers.get("host") ?? "");
  if (!parsedHost.subdomain || parsedHost.subdomain === "gridmaster") {
    return { orgId: null, isGridmaster: false };
  }

  const serviceClient = getServiceClient();
  const { data, error } = await serviceClient
    .from("organizations")
    .select("id")
    .eq("slug", parsedHost.subdomain)
    .maybeSingle();

  if (error) throw error;

  return { orgId: (data?.id as string | undefined) ?? null, isGridmaster: false };
}

/**
 * The organization's configuration and entry-gate reads. Started alongside the
 * permission check, so it must only ever be given an organization id the
 * server resolved itself, never one the client sent.
 */
function loadBootstrapData(timer: Timer, deadlineAt: number, targetOrgId: string, userId: string) {
  const serviceClient = getServiceClient();
  const configClient = getUncachedServiceClient();
  return timeBootstrapStage(timer, deadlineAt, "fanout", () =>
    Promise.all([
      // Authorization is deliberately outside this cache. The cached
      // value is configuration for one org only; user, membership,
      // permissions, session, impersonation, sandbox selection, and staff
      // count remain request-scoped.
      timeBootstrapStage(timer, deadlineAt, "config", () =>
        cacheThrough(
          CacheKey.bootstrapConfig(targetOrgId),
          TTL.MIDDLEWARE,
          () =>
            Promise.all([
              configClient
                .from("organizations")
                .select(`${ORGANIZATION_COLS}, ${BILLING_ACCESS_SELECT}`)
                .eq("id", targetOrgId)
                .single(),
              orgDb(configClient, targetOrgId)
                .query("focus_areas", (rows) => rows.select(FOCUS_AREA_COLS))
                .order("sort_order", { ascending: true }),
              orgDb(configClient, targetOrgId)
                .query("shift_categories", (rows) => rows.select(SHIFT_CATEGORY_COLS))
                .order("sort_order", { ascending: true }),
              orgDb(configClient, targetOrgId)
                .query("jobs", (rows) => rows.select(JOB_COLS))
                .order("sort_order", { ascending: true }),
              orgDb(configClient, targetOrgId)
                .query("indicator_types", (rows) => rows.select(INDICATOR_TYPE_COLS))
                .is("archived_at", null)
                .order("sort_order", { ascending: true }),
              orgDb(configClient, targetOrgId)
                .query("certifications", (rows) => rows.select(NAMED_ITEM_COLS))
                .is("archived_at", null)
                .order("sort_order", { ascending: true }),
              orgDb(configClient, targetOrgId)
                .query("organization_roles", (rows) => rows.select(ORG_ROLE_COLS))
                .is("archived_at", null)
                .order("sort_order", { ascending: true }),
              orgDb(configClient, targetOrgId)
                .query("departments", (rows) => rows.select(DEPARTMENT_COLS))
                .is("archived_at", null)
                .order("sort_order", { ascending: true }),
              // One row per area, job, shift and weekday, so it alone can pass
              // the response cap; paged, it never comes back quietly short.
              fetchAllRowsResult((from, to) =>
                orgDb(configClient, targetOrgId)
                  .query("coverage_requirements", (rows) => rows.select(COVERAGE_REQ_COLS))
                  .order("id", { ascending: true })
                  .range(from, to),
              ),
              orgDb(configClient, targetOrgId)
                .query("absence_types", (rows) => rows.select(ABSENCE_TYPE_COLS))
                .order("sort_order", { ascending: true }),
            ]),
          isBootstrapConfigBundle,
        ),
      ),
      // Count only: SetupGuard needs to know an org has staff before it
      // paints, and joining that question to this fan-out means first paint
      // no longer waits on the full roster fetch behind it.
      timeBootstrapStage(timer, deadlineAt, "employee_count", () =>
        orgDb(serviceClient, targetOrgId)
          .query("employees", (rows) => rows.select("id", { count: "exact", head: true }))
          .eq("status", "active"),
      ),
      timeBootstrapStage(timer, deadlineAt, "entry_gate", () =>
        orgDb(serviceClient, targetOrgId)
          .query("organization_memberships", (rows) => rows.select("onboarding_completed_at"))
          .eq("user_id", userId)
          .maybeSingle(),
      ),
      // Whether the organization is open to anyone else yet. A member who
      // cannot configure the org waits until a super admin has been all the
      // way through their own onboarding, not merely until the org's
      // configuration counts as complete: an org can read as configured
      // while its first super admin is still sitting on their welcome step.
      // Deliberately outside the cached config slice, so the wait ends on
      // the next fetch rather than up to a TTL later.
      timeBootstrapStage(timer, deadlineAt, "admin_entry_gate", () =>
        orgDb(serviceClient, targetOrgId)
          .query("organization_memberships", (rows) =>
            rows.select("user_id", { count: "exact", head: true }),
          )
          .eq("org_role", "super_admin")
          .is("archived_at", null)
          .not("onboarding_completed_at", "is", null),
      ),
    ]),
  );
}

/** The caller's live role in the organization a sandbox was copied from. */
async function readSourceOrgRole(
  sourceOrgId: string,
  userId: string,
): Promise<"super_admin" | "admin" | "user" | null> {
  const { data, error } = await orgDb(getServiceClient(), sourceOrgId)
    .query("organization_memberships", (rows) => rows.select("org_role"))
    .eq("user_id", userId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw error;
  const role = data?.org_role;
  return role === "super_admin" || role === "admin" || role === "user" ? role : null;
}

async function handleGET(req: NextRequest, timer: Timer) {
  let orgId: string | null = null;
  let userId: string | null = null;
  const deadlineAt = Date.now() + BOOTSTRAP_DEADLINE_MS;

  try {
    const auth = await timeBootstrapStage(timer, deadlineAt, "auth", () =>
      requireAuthenticatedUserWithClaims(req),
    );
    if ("response" in auth) {
      return auth.response;
    }

    userId = auth.user?.id ?? null;

    const resolvedOrganization = await timeBootstrapStage(timer, deadlineAt, "resolve_org", () =>
      resolveOrganizationId(req, auth.claims, auth.user?.id ?? null),
    );
    orgId = resolvedOrganization.orgId;
    const { isGridmaster, fromVerifiedState } = resolvedOrganization;

    if (isGridmaster && !orgId) {
      return NextResponse.json({
        org: null,
        isGridmaster: true,
        entryGate: {
          onboardingCompleted: false,
          adminOnboardingCompleted: false,
          billingLocked: null,
        },
        activeEmployeeCount: 0,
        focusAreas: [],
        allAssignmentDefinitions: [],
        allAbsenceTypes: [],
        shiftCategories: [],
        jobs: [],
        indicatorTypes: [],
        certifications: [],
        orgRoles: [],
        departments: [],
        coverageRequirements: [],
      });
    }

    if (!orgId) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 });
    }
    const authorizedOrgId = orgId;

    // An organization named by verified claims or cookies the server checked
    // has its data loaded while the permission check runs. A refusal returns
    // before anything loaded is read. One named only by the host waits.
    const earlyDataOrgId = fromVerifiedState ? authorizedOrgId : null;
    const earlyData = earlyDataOrgId
      ? loadBootstrapData(timer, deadlineAt, earlyDataOrgId, auth.user.id)
      : null;
    earlyData?.catch(() => {});

    const orgAuth = await timeBootstrapStage(timer, deadlineAt, "permissions", () =>
      requireOrgPermissions(req, authorizedOrgId, () => true, {
        allowLockedOrganization: true,
        allowDuringSetup: true,
        // Already verified at the top of this handler; without this the same
        // token costs two /auth/v1/user round trips on a route every page loads.
        actor: auth.user,
      }),
    );
    if ("response" in orgAuth) {
      return orgAuth.response;
    }

    const serviceClient = orgAuth.serviceClient;
    const [configResults, employeeCountResult, onboardingResult, adminOnboardingResult] =
      earlyData && orgAuth.orgId === earlyDataOrgId
        ? await earlyData
        : await loadBootstrapData(timer, deadlineAt, orgAuth.orgId, auth.user.id);

    const [
      orgResult,
      focusAreaResult,
      shiftCategoryResult,
      jobResult,
      indicatorTypeResult,
      certificationResult,
      orgRoleResult,
      departmentResult,
      coverageReqResult,
      absenceTypeResult,
    ] = configResults;

    if (orgResult.error) throw orgResult.error;
    if (focusAreaResult.error) throw focusAreaResult.error;
    if (shiftCategoryResult.error) throw shiftCategoryResult.error;
    if (jobResult.error) throw jobResult.error;
    if (indicatorTypeResult.error) throw indicatorTypeResult.error;
    if (certificationResult.error) throw certificationResult.error;
    if (orgRoleResult.error) throw orgRoleResult.error;
    if (departmentResult.error) throw departmentResult.error;
    if (coverageReqResult.error) throw coverageReqResult.error;
    if (absenceTypeResult.error) throw absenceTypeResult.error;
    if (onboardingResult.error) throw onboardingResult.error;

    const org = rowToOrganization(orgResult.data as DbOrganization);
    const focusAreas = ((focusAreaResult.data ?? []) as DbFocusArea[]).map(rowToFocusArea);
    const shiftCategories = ((shiftCategoryResult.data ?? []) as DbShiftCategory[]).map(
      rowToShiftCategory,
    );
    const jobs = ((jobResult.data ?? []) as DbJobDefinition[]).map(rowToJobDefinition);
    const indicatorTypes = ((indicatorTypeResult.data ?? []) as DbIndicatorType[]).map(
      rowToIndicatorType,
    );
    const certifications = ((certificationResult.data ?? []) as DbNamedItem[]).map(rowToNamedItem);
    const orgRoles = ((orgRoleResult.data ?? []) as DbNamedItem[]).map(rowToNamedItem);
    const departments = ((departmentResult.data ?? []) as DbDepartment[]).map(rowToDepartment);
    const coverageRequirements = ((coverageReqResult.data ?? []) as DbCoverageRequirement[]).map(
      rowToCoverageRequirement,
    );
    const allAbsenceTypes = ((absenceTypeResult.data ?? []) as DbAbsenceType[]).map(
      rowToAbsenceType,
    );
    // A viewer shown colleagues' absences as Time off needs it to draw them.
    if (!orgAuth.scheduleVisibility.showAbsenceNames) {
      allAbsenceTypes.push(hiddenAbsenceTypeFor(orgId));
    }
    // Always built. It is a pure derivation over focusAreas/shiftCategories/jobs
    // that this handler already has in hand, so the old `includeAssignments=0`
    // opt-out saved no queries — it only split the client cache in two.
    const allAssignmentDefinitions = buildScheduleAssignmentOptions({
      orgId,
      focusAreas,
      shiftCategories,
      jobs,
      includeArchived: true,
    });
    const [billingLocked, sandboxSourceRole] = await Promise.all([
      orgAuth.permissions.isSuperAdmin && !orgAuth.viewing
        ? evaluateOrganizationAccess(serviceClient, org).then((access) => access.isLocked)
        : null,
      org.workspaceKind === "sandbox" && org.sandboxSourceOrgId
        ? readSourceOrgRole(org.sandboxSourceOrgId, auth.user.id)
        : null,
    ]);

    return NextResponse.json({
      org,
      isGridmaster: false,
      ...(org.workspaceKind === "sandbox" ? { sandboxSourceRole } : {}),
      entryGate: {
        onboardingCompleted:
          Boolean(orgAuth.viewing) || Boolean(onboardingResult.data?.onboarding_completed_at),
        // A sandbox's only member is its owner, so a regular user's has no
        // Super Admin to wait for: the source organization is already set up.
        adminOnboardingCompleted:
          Boolean(orgAuth.viewing) ||
          org.workspaceKind === "sandbox" ||
          (adminOnboardingResult.count ?? 0) > 0,
        billingLocked,
      },
      activeEmployeeCount: employeeCountResult.count ?? 0,
      focusAreas,
      allAssignmentDefinitions,
      allAbsenceTypes,
      shiftCategories,
      jobs,
      indicatorTypes,
      certifications,
      orgRoles,
      departments,
      coverageRequirements,
    });
  } catch (error) {
    // `err` is Pino's structured-error field. Logging under `error` drops the
    // stack and provider details in production, making a client-visible
    // bootstrap failure impossible to diagnose from the log drain.
    logger.error({ err: error, orgId, userId }, "organization bootstrap GET failed");
    return NextResponse.json(
      { error: "Couldn't load your organization. Refresh and try again." },
      { status: 500 },
    );
  }
}

export const GET = withTiming(handleGET);
