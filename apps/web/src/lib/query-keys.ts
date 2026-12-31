/**
 * React Query key factory — organized by scope.
 * Used by all query hooks and for targeted cache invalidation.
 */
export const queryKeys = {
  org: {
    /**
     * The one org-bootstrap key. Deliberately takes no arguments.
     *
     * It used to be keyed by (orgId, includeAssignments), which meant a single
     * page load could fire the same request under three different keys: the
     * shell's `(null, false)`, the header's `(uuid, false)` and the page's
     * `(uuid, true)`. Nothing about the request varies by org — the server
     * resolves it from the caller's claims and sandbox cookie, not from an
     * argument — and every transition that changes the active org either
     * hard-reloads (sandbox enter/exit/reset) or clears the cache
     * (impersonation, org switch, logout). One key, one fetch.
     */
    bootstrap: () => ["org", "bootstrap"] as const,
    all: (orgId: string) => ["org", orgId] as const,
    detail: (orgId: string) => ["org", orgId, "detail"] as const,
    bySubdomain: () => ["org", "bySubdomain"] as const,
    /** Org-level, not org-id keyed: the server resolves the org from the caller. */
    accessStatus: () => ["org", "accessStatus"] as const,
    focusAreas: (orgId: string) => ["org", orgId, "focusAreas"] as const,
    assignments: (orgId: string) => ["org", orgId, "assignments"] as const,
    jobs: (orgId: string) => ["org", orgId, "jobs"] as const,
    absenceTypes: (orgId: string) => ["org", orgId, "absenceTypes"] as const,
    shiftCategories: (orgId: string) => ["org", orgId, "shiftCategories"] as const,
    indicatorTypes: (orgId: string) => ["org", orgId, "indicatorTypes"] as const,
    certifications: (orgId: string) => ["org", orgId, "certifications"] as const,
    orgRoles: (orgId: string) => ["org", orgId, "orgRoles"] as const,
    departments: (orgId: string) => ["org", orgId, "departments"] as const,
    coverageRequirements: (orgId: string) => ["org", orgId, "coverageRequirements"] as const,
    employeeCount: (orgId: string) => ["org", orgId, "employeeCount"] as const,
    billing: (orgId: string) => ["org", orgId, "billing"] as const,
    help: (orgId: string, access: string) => ["org", orgId, "help", access] as const,
    trialWelcome: (orgId: string) => ["org", orgId, "trialWelcome"] as const,
    users: (orgId: string) => ["org", orgId, "users"] as const,
    directory: (orgId: string) => ["org", orgId, "directory"] as const,
    invitations: (orgId: string) => ["org", orgId, "invitations"] as const,
    // Bare prefix: the queue, a person's page and the reader's own requests.
    peopleChangeRequestsAll: (orgId: string) => ["org", orgId, "peopleChangeRequests"] as const,
    ownChangeRequests: (orgId: string) => ["org", orgId, "peopleChangeRequests", "own"] as const,
    peopleChangeRequests: (orgId: string, status: string) =>
      ["org", orgId, "peopleChangeRequests", status] as const,
    publishHistory: (orgId: string) => ["org", orgId, "publishHistory"] as const,
    // Bare prefix: also covers every per-person activity timeline in the org
    // (["org", orgId, "auditLog", "employee", employeeId]).
    auditLog: (orgId: string) => ["org", orgId, "auditLog"] as const,
    // Both sit under the `auditLog` prefix, so realtime invalidation of
    // audit_log and role_change_log refreshes every period and probe at once.
    auditLogRange: (orgId: string, startAt: string, endAt: string, page: number, filters: string) =>
      ["org", orgId, "auditLog", "range", startAt, endAt, page, filters] as const,
    auditLogLatestBefore: (orgId: string, before: string, filters: string) =>
      ["org", orgId, "auditLog", "latestBefore", before, filters] as const,
  },
  employees: {
    all: (orgId: string) => ["employees", orgId] as const,
    detail: (empId: string) => ["employees", "detail", empId] as const,
  },
  shifts: {
    all: (orgId: string) => ["shifts", orgId] as const,
    // Under `all` so a publish's realtime invalidation refreshes My profile.
    self: (orgId: string, userId: string, startDate: string, endDate: string) =>
      ["shifts", orgId, "self", userId, startDate, endDate] as const,
    // Added open shifts; under `all` so a publish refreshes them with the cells.
    needsAll: (orgId: string) => ["shifts", orgId, "needs"] as const,
    needs: (orgId: string, startDate: string, endDate: string, drafts: boolean) =>
      ["shifts", orgId, "needs", startDate, endDate, drafts] as const,
  },
  recurringShifts: {
    all: (orgId: string) => ["recurringShifts", orgId] as const,
    preferences: (orgId: string) => ["recurringShifts", orgId, "preferences"] as const,
    jobPreferences: (orgId: string) => ["recurringShifts", orgId, "jobPreferences"] as const,
  },
  shiftRequests: {
    all: (orgId: string) => ["shiftRequests", orgId] as const,
    // Under the prefix above, so any change to a request refreshes it.
    waitingDays: (orgId: string) => ["shiftRequests", orgId, "waiting-days"] as const,
  },
  reports: {
    operations: (orgId: string, startDate: string, endDate: string, filters = "") =>
      ["reports", "operations", orgId, startDate, endDate, filters] as const,
    // Filter dropdown lists for a range; under the operations prefix so the
    // realtime invalidation below still reaches it.
    operationsOptions: (orgId: string, startDate: string, endDate: string) =>
      ["reports", "operations", orgId, startDate, endDate, "options"] as const,
    // Bare prefix — matches every cached date-range/filter variant of the
    // operations report for the org, for realtime invalidation.
    operationsAll: (orgId: string) => ["reports", "operations", orgId] as const,
  },
  account: {
    all: (userId: string) => ["account", userId] as const,
    /**
     * The caller's org id + gridmaster flag. Deliberately not keyed by user or
     * org: it is what *resolves* those, and every transition that could change
     * it either hard-reloads the page (sandbox enter/exit/reset) or clears the
     * whole cache (impersonation, org switch, logout).
     */
    orgContext: () => ["account", "orgContext"] as const,
    mfaReenroll: (userId: string) => ["account", userId, "mfa-reenroll"] as const,
    identity: (userId: string) => ["account", userId, "identity"] as const,
    /**
     * Keyed by org as well as user: one person can be an admin in one
     * organization and a plain member in another, so a user-only key served the
     * previous org's role and admin_permissions across a same-user org switch.
     */
    permissions: (userId: string | null, orgId: string | null) =>
      ["account", userId ?? "anon", orgId ?? "no-org", "permissions"] as const,
    self: (userId: string, orgId: string | null) =>
      ["account", userId, orgId ?? "no-org", "self"] as const,
    sessions: (userId: string) => ["account", userId, "sessions"] as const,
    notificationPrefs: (userId: string) => ["account", userId, "notificationPrefs"] as const,
    terms: (userId: string) => ["account", userId, "terms"] as const,
  },
  // Every endpoint behind these keys is org-filtered server-side (it reads
  // claims.org_id), so the org belongs in the key: a user in two orgs would
  // otherwise read one org's alerts out of the cache while signed into the
  // other. Today web only changes org via a full document load, which throws
  // the cache away — this keeps that from being the only thing protecting it.
  // `all` stays a bare user prefix on purpose: it exists to invalidate every
  // variant below, and it still matches them with the org segment inserted.
  notifications: {
    all: (userId: string) => ["notifications", userId] as const,
    unreadCount: (userId: string, orgId: string | null) =>
      ["notifications", userId, orgId ?? "no-org", "unreadCount"] as const,
    recent: (userId: string, orgId: string | null) =>
      ["notifications", userId, orgId ?? "no-org", "recent"] as const,
    search: (userId: string, orgId: string | null) =>
      ["notifications", userId, orgId ?? "no-org", "search"] as const,
    facets: (userId: string, orgId: string | null) =>
      ["notifications", userId, orgId ?? "no-org", "facets"] as const,
    // Under notifications so a new alert, which is how a request reaches the
    // person who must answer it, refreshes the count beside Dashboard.
  },
  gridmaster: {
    all: () => ["gm"] as const,
    dashboard: () => ["gm", "dashboard"] as const,
    overview: () => ["gm", "overview"] as const,
    allOrganizations: () => ["gm", "organizations"] as const,
    // Under the organizations, so a new or renamed one refreshes it too.
    organizationNames: () => ["gm", "organizations", "names"] as const,
    deletedOrganizations: () => ["gm", "organizations", "deleted"] as const,
    deletedOrganization: (orgId: string) => ["gm", "organizations", "deleted", orgId] as const,
    allUsers: () => ["gm", "users"] as const,
    deletedAccounts: () => ["gm", "users", "deleted"] as const,
    accounts: () => ["gm", "accounts"] as const,
    team: () => ["gm", "team"] as const,
    // Under the team, so a change to the team refreshes it too.
    succession: () => ["gm", "team", "succession"] as const,
    platformHealth: () => ["gm", "platform-health"] as const,
    security: () => ["gm", "security"] as const,
    sessions: (page: number, limit: number, filters = "") =>
      ["gm", "security", "sessions", page, limit, filters] as const,
    billing: () => ["gm", "billing"] as const,
    // Under the billing prefix, so refreshing billing refreshes it too.
    orgBilling: (orgId: string) => ["gm", "billing", "org", orgId] as const,
    billingPolicy: () => ["gm", "billing", "policy"] as const,
    billingHistory: () => ["gm", "billing", "history"] as const,
    orgSeatHistory: (orgId: string) => ["gm", "billing", "seat-history", orgId] as const,
    compliance: () => ["gm", "compliance"] as const,
    orgHealth: (orgId: string | null) => ["gm", "org-health", orgId ?? "all"] as const,
    personAll: () => ["gm", "person"] as const,
    personStaffAll: () => ["gm", "person", "staff"] as const,
    person: (kind: "user" | "staff", id: string) => ["gm", "person", kind, id] as const,
    /** Under `personAll`, so whatever refreshes an open person page refreshes these too. */
    personActivity: (employeeId: string, from: string) =>
      ["gm", "person", "activity", employeeId, from] as const,
    personNotifications: (userId: string) => ["gm", "person", "notifications", userId] as const,
    personHistory: (kind: "user" | "staff", id: string) =>
      ["gm", "person", "history", kind, id] as const,
    staffSearch: (query: string) => ["gm", "staff-search", query] as const,
    tenantStats: () => ["gm", "tenantStats"] as const,
    org: (orgId: string) => ["gm", "org", orgId] as const,
    platformFlags: () => ["gm", "platform-flags"] as const,
    messages: () => ["gm", "messages"] as const,
    problems: () => ["gm", "problems"] as const,
    emails: () => ["gm", "emails"] as const,
    emailList: (page: number, filters: string) => ["gm", "emails", page, filters] as const,
    undeliveredInvitations: () => ["gm", "emails", "undelivered-invitations"] as const,
    notesAll: () => ["gm", "notes"] as const,
    notes: (about: { orgId: string } | { userId: string } | "mine") =>
      ["gm", "notes", about] as const,
    dataRequestsAll: () => ["gm", "data-requests"] as const,
    dataRequests: (userId: string | null) => ["gm", "data-requests", userId ?? "open"] as const,
    legalHoldsAll: () => ["gm", "legal-holds"] as const,
    legalHolds: (subjectId: string | null) => ["gm", "legal-holds", subjectId ?? "open"] as const,
    platformJobs: () => ["gm", "platform-jobs"] as const,
    platformJobRuns: (job: string) => ["gm", "platform-jobs", job] as const,
    orgUsers: (orgId: string) => ["gm", "org", orgId, "users"] as const,
    orgEmployees: (orgId: string) => ["gm", "org", orgId, "employees"] as const,
    orgInvitations: (orgId: string) => ["gm", "org", orgId, "invitations"] as const,
    orgConfig: (orgId: string) => ["gm", "org", orgId, "config"] as const,
    auditAll: () => ["gm", "audit"] as const,
    orgAudit: (orgId: string | null, page: number, limit: number, filters = "") =>
      ["gm", "audit", orgId ?? "platform", page, limit, filters] as const,
    orgSchedule: (orgId: string, startDate: string, endDate: string) =>
      ["gm", "org", orgId, "schedule", startDate, endDate] as const,
    // Bare prefix — matches every cached date-range variant of orgSchedule
    // for the org, for realtime invalidation.
    orgScheduleAll: (orgId: string) => ["gm", "org", orgId, "schedule"] as const,
    impersonation: () => ["gm", "impersonation"] as const,
    impersonationHistory: (page: number, limit: number, orgId: string | null = null) =>
      ["gm", "impersonation", "history", orgId ?? "all", page, limit] as const,
  },
  // Client-visible subset of platform kill switches (stripe/csv_import/csv_export) —
  // not org-scoped, see apps/web/src/hooks/useClientFeatureFlags.ts.
  featureFlags: () => ["featureFlags"] as const,
  platformMessagesAll: () => ["platformMessages"] as const,
  platformMessages: (orgId: string | null) => ["platformMessages", orgId] as const,
} as const;
