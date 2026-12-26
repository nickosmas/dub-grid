/**
 * What a request may do while its caller is only viewing an organization.
 * Everything that isn't a read listed here is refused, so a new endpoint is
 * refused until someone adds it.
 */

/** Reads that arrive as a POST, by path. `true` when the whole endpoint only reads. */
const POST_READS: Readonly<Record<string, true | ReadonlySet<string>>> = {
  "/api/schedule/manage": new Set([
    "fetchShifts",
    "fetchScheduleNotes",
    "fetchCorrections",
    "fetchDayStaffingNeeds",
    "fetchMyCorrectedDates",
    "fetchCalloffOpenShifts",
    "getScheduleLastViewed",
    "getShiftSeries",
  ]),
  "/api/schedule/requests": new Set([
    "fetchShiftRequests",
    "fetchWaitingRequestDays",
    "fetchShiftRequestHistory",
    "fetchShiftRequestDraftCells",
    "fetchShiftRequestWorkLimits",
  ]),
  "/api/schedule/recurring": new Set([
    "fetchRecurringShifts",
    "getRecurringDraft",
    "fetchShiftPreferences",
    "fetchJobPreferences",
  ]),
  "/api/employees/manage": new Set([
    "fetchEmployees",
    "fetchEmployeeById",
    "fetchEmployeeByUserId",
    "fetchEmployeeShifts",
    "fetchEmployeeHasStarted",
    "fetchEmployeeInvitations",
    "fetchEmployeeActivity",
  ]),
  "/api/schedule/actor-names": true,
  "/api/notifications/search": true,
};

/** The caller's own sign-in, which has nothing to do with the organization. */
const OWN_SESSION_PATHS: ReadonlySet<string> = new Set([
  "/api/auth/sign-out",
  "/api/auth/session-activity",
  "/api/auth/track-session",
  "/api/account/logout-cleanup",
  "/api/account/credential-assurance",
  "/api/account/mfa-status",
]);

/** A copy of the organization's data to keep is not a view of it. */
const DOWNLOAD_PATHS: ReadonlySet<string> = new Set([
  "/api/export",
  "/api/organizations/export",
  "/api/reports/operations/export",
  "/api/auth/data-export",
]);

/**
 * The team's own tools check their own permissions and never act as the view.
 * The audit log is also the organization's own Activity Log, so there it does.
 */
function isTeamToolPath(pathname: string): boolean {
  return (
    pathname.startsWith("/api/gridmaster/") && !pathname.startsWith("/api/gridmaster/audit-log")
  );
}

/** Requests the view has no part in: they are answered to the team member as themselves. */
export function isOutsideOrganizationView(pathname: string): boolean {
  return isTeamToolPath(pathname) || OWN_SESSION_PATHS.has(pathname);
}

export function organizationViewAllows(
  method: string,
  pathname: string,
  readAction: () => Promise<string | null>,
): boolean | Promise<boolean> {
  if (isOutsideOrganizationView(pathname)) return true;
  if (DOWNLOAD_PATHS.has(pathname)) return false;
  if (method === "GET" || method === "HEAD") return true;
  if (method !== "POST") return false;
  const reads = Object.hasOwn(POST_READS, pathname) ? POST_READS[pathname] : undefined;
  if (!reads) return false;
  return reads === true || readAction().then((action) => action !== null && reads.has(action));
}
