import type {
  MobileCoverageWindow,
  MobileDashboardResponse,
  MobileOpenShift,
  MobileScheduleRange,
  MobileShiftRequest,
  ScheduleCellState,
} from "@dubgrid/contracts";
import { buildDashboardActivity } from "@dubgrid/domain";
import {
  addDaysToIsoDate,
  formatLocalDateKey,
  parseLocalDateKey,
  resolveActiveShiftRequests,
  scheduleStateHours,
  type CoverageByFocusAreaEntry,
  type CoverageDailyEntry,
  type CoverageTotals,
} from "@dubgrid/schedule-core";
import type { AdminPermissions } from "@dubgrid/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MobileApiAuthorizationError } from "./read";

const OVERTIME_THRESHOLD_HOURS = 40;
// Coverage sections, open shifts, staff-hours entries, and the action queue
// are all naturally bounded by org size (focus areas, employees, coverage
// gaps) — not unbounded historical data — so they're returned in full; the
// client's ExpandableList component reveals the rest via "Show more" rather
// than paginating. A 10-item server-side cap here previously truncated data
// on any org with more than 10 of something, which "Show more" could never
// actually reveal past that ceiling. Activity is genuinely append-only, so
// it keeps a cap — matching web's buildActivityFeed(..., 100)
// (apps/web/src/lib/dashboard-stats.ts).
const MAX_ACTIVITY_ITEMS = 100;

export type DashboardDraftChangeKind = "new" | "modified" | "deleted";

export type DashboardDraftSummary = NonNullable<MobileDashboardResponse["metrics"]["draftSummary"]>;

export type DashboardDraftComparisonRow = {
  draftState: ScheduleCellState | null;
  draftDeleted: boolean;
  publishedState: ScheduleCellState | null;
};

/** The viewer's resolved permissions (authz's PermissionContext), never the stored keys. */
export type MobileDashboardViewerPermissions = Pick<
  AdminPermissions,
  "canEditShifts" | "canApproveShiftRequests" | "canManageEmployees" | "canViewDashboardAnalytics"
>;

export type MobileDashboardContext = {
  currentOrg: { id: string; timezone?: string | null };
  userId: string;
  effectiveRole: string;
  permissions: MobileDashboardViewerPermissions;
  /** False when the organization hides who published from this viewer (item 46f). */
  canSeePublisher?: boolean;
  serviceClient: SupabaseClient;
};

/**
 * Which parts of the dashboard this viewer may see, by the rule web's
 * dashboard applies to the same card. Coverage, open shifts and staff hours
 * come from the schedule every Admin can read, counting drafts only for an
 * editor.
 */
export function resolveDashboardSections(
  auth: Pick<MobileDashboardContext, "effectiveRole" | "permissions">,
) {
  const isSuperAdmin = auth.effectiveRole === "super_admin";
  const can = (key: keyof MobileDashboardViewerPermissions) =>
    isSuperAdmin || auth.permissions[key] === true;
  return {
    drafts: can("canEditShifts"),
    approvals: can("canApproveShiftRequests"),
    publishHistory: can("canViewDashboardAnalytics"),
    signups: can("canManageEmployees"),
    // The same rule as web's request list: anyone else sees only their own.
    everyRequest:
      can("canApproveShiftRequests") || can("canEditShifts") || can("canManageEmployees"),
  };
}

/**
 * Counts the same draft classifications that web assigns after comparing a
 * cell's draft and published snapshots. The caller classifies rows at the
 * data boundary so this shared package remains database-agnostic.
 */
export function summarizeDashboardDraftChanges(
  draftChangeKinds: readonly DashboardDraftChangeKind[],
  canEditSchedule: boolean,
): DashboardDraftSummary | null {
  if (!canEditSchedule) return null;

  let newCount = 0;
  let modifiedCount = 0;
  let deletedCount = 0;

  for (const kind of draftChangeKinds) {
    if (kind === "new") newCount += 1;
    else if (kind === "modified") modifiedCount += 1;
    else deletedCount += 1;
  }

  return {
    newCount,
    modifiedCount,
    deletedCount,
    total: newCount + modifiedCount + deletedCount,
  };
}

function statesMatch(left: ScheduleCellState, right: ScheduleCellState): boolean {
  if (
    left.kind !== right.kind ||
    left.absenceTypeId !== right.absenceTypeId ||
    left.customStartTime !== right.customStartTime ||
    left.customEndTime !== right.customEndTime ||
    left.segments.length !== right.segments.length
  ) {
    return false;
  }

  return left.segments.every((segment, index) => {
    const other = right.segments[index];
    return (
      other != null &&
      segment.position === other.position &&
      segment.shiftId === other.shiftId &&
      segment.jobId === other.jobId &&
      (segment.isMentored ?? false) === (other.isMentored ?? false)
    );
  });
}

export function classifyDashboardDraftChange(
  row: DashboardDraftComparisonRow,
): DashboardDraftChangeKind | null {
  if (row.draftState == null && !row.draftDeleted) return null;
  if (row.publishedState == null) return row.draftDeleted ? null : "new";
  if (row.draftDeleted) return "deleted";
  return row.draftState != null && statesMatch(row.draftState, row.publishedState)
    ? null
    : "modified";
}

export function summarizeDashboardDraftComparisons(
  rows: readonly DashboardDraftComparisonRow[],
  canEditSchedule: boolean,
): DashboardDraftSummary | null {
  if (!canEditSchedule) return null;

  return summarizeDashboardDraftChanges(
    rows.flatMap((row) => {
      const kind = classifyDashboardDraftChange(row);
      return kind == null ? [] : [kind];
    }),
    true,
  );
}

// ── Dependency shapes ────────────────────────────────────────────────────
// Structural types matching what @dubgrid/data-access + the web-local
// fetchMobileOpenShifts/fetchMobileShiftRequests wrappers already return —
// injected rather than imported so this package stays DB/app agnostic.

export type MobileCoverageSummary = {
  openShifts: MobileOpenShift[];
  totals: CoverageTotals;
  byFocusArea: CoverageByFocusAreaEntry[];
  dailyByFocusArea?: ReadonlyMap<number, CoverageDailyEntry[]>;
  hasCoverageRequirements: boolean;
  // Coverage counts published dates only; with none, its totals are empty.
  publishedWindow: MobileCoverageWindow;
  // Draft-preferred ("effective") schedule rows for the same org/date range,
  // fetched once as part of the coverage-engine pass. Reused for
  // computeStaffHoursForPeriod below instead of a second, redundant fetch.
  scheduleRows: DashboardScheduleCellRow[];
};

// Both the dashboard's coverage totals and its open-shifts list are built
// from one shared coverage-engine pass (see fetchMobileCoverageSummary in
// apps/web/src/features/mobile/server/data.ts), so the numbers here can
// never disagree with each other — and because the underlying engine now
// lives in @dubgrid/schedule-core, they can't silently diverge from web's
// dashboard numbers either.
type FetchMobileCoverageSummary = (
  serviceClient: SupabaseClient,
  input: {
    orgId: string;
    showAll: boolean;
    timeZone: string | null;
    startDate: string;
    endDate: string;
    /** False reads published cells only, as web does for anyone who can't edit shifts. */
    includeDrafts: boolean;
  },
) => Promise<MobileCoverageSummary>;

type FetchMobileShiftRequests = (
  serviceClient: SupabaseClient,
  input: {
    orgId: string;
    employeeId?: string;
    includeOpenPickupRequests: boolean;
    startDate: string;
    endDate: string;
  },
) => Promise<MobileShiftRequest[]>;

type FetchLinkedEmployeeForUser = (
  serviceClient: SupabaseClient,
  orgId: string,
  userId: string,
) => Promise<{ id: string } | null>;

type FetchMobileDashboardDraftComparisons = (
  serviceClient: SupabaseClient,
  input: { orgId: string; startDate: string; endDate: string },
) => Promise<DashboardDraftComparisonRow[]>;

// Mapped (camelCase) shapes matching @dubgrid/schedule-core's
// HoursAssignmentLike/HoursShiftCategoryLike structurally, so the same
// assignment/category rows the coverage engine already resolves (via web's
// fetchMobileOpenShiftContext in apps/web/src/features/mobile/server/data.ts)
// can also drive scheduleStateHours below.
export type DashboardAssignmentRow = {
  id: number;
  shiftId?: number | null;
  jobId?: number | null;
  categoryId?: number | null;
  defaultStartTime?: string | null;
  defaultEndTime?: string | null;
  defaultDurationHours?: number | null;
  defaultDurationMinutes?: number | null;
};

export type DashboardShiftCategoryRow = {
  id: number;
  startTime?: string | null;
  endTime?: string | null;
  breakMinutes?: number | null;
  // Legacy data-access rows use database casing. Keeping this boundary tolerant
  // lets a partially rolled-out mobile client keep calculating hours safely.
  start_time?: string | null;
  end_time?: string | null;
  break_minutes?: number | null;
};

export type DashboardFocusAreaRow = {
  id: number;
  name: string;
};

type FetchMobileOpenShiftContext = (
  serviceClient: SupabaseClient,
  orgId: string,
) => Promise<{
  assignments: DashboardAssignmentRow[];
  /** Resolves a segment's (shiftId, jobId) pair to its assignment id — the
   * same pair-key format as @dubgrid/schedule-core's coverage engine uses. */
  assignmentIdByPair: Map<string, number>;
  shiftCategories: DashboardShiftCategoryRow[];
  focusAreas: DashboardFocusAreaRow[];
}>;

export type DashboardScheduleCellRow = {
  emp_id: string;
  date: string;
  focus_area_id: number | null;
  state: {
    kind: string;
    segments: Array<{ shiftId: number | null; jobId: number }>;
    customStartTime: string | null;
    customEndTime: string | null;
  };
  employees: { id: string; first_name: string; last_name: string; avatar_color?: number | null };
};

export type DashboardPublishChange = {
  empId: string;
  date: string;
  kind: "new" | "modified" | "deleted";
};

export type DashboardPublishHistoryRow = {
  published_by: string | null;
  start_date: string;
  end_date: string;
  published_at: string;
  change_count: number;
  changes: DashboardPublishChange[];
};

type FetchMobilePublishHistoryRows = (
  serviceClient: SupabaseClient,
  orgId: string,
  input?: { startDate?: string; endDate?: string },
) => Promise<DashboardPublishHistoryRow[]>;

export type DashboardAcceptedInvitationRow = {
  email: string;
  role_to_assign: string;
  accepted_at: string;
};

type FetchMobileAcceptedInvitationRows = (
  serviceClient: SupabaseClient,
  orgId: string,
  input: { startDate: string; endDate: string },
) => Promise<DashboardAcceptedInvitationRow[]>;

export type DashboardProfileNameRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
};

type FetchProfileNameRowsByIds = (
  serviceClient: SupabaseClient,
  ids: string[],
) => Promise<DashboardProfileNameRow[]>;

// ── Pure helpers (independently testable) ───────────────────────────────

// Activity descriptions are pre-composed server-side text (unlike other
// fields, which stay raw for the client to format), so the US date format
// has to be baked in here too.
function formatUsDateForActivity(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

function getDateKeysInRange(startDate: string, endDate: string): string[] {
  const keys: string[] = [];
  // parseLocalDateKey/formatLocalDateKey, not local-midnight-then-toISOString
  // — that round-trip silently shifts every key back one day on a server
  // ahead of UTC (see parseLocalDateKey's doc comment in @dubgrid/schedule-core).
  const cursor = parseLocalDateKey(startDate);
  const end = parseLocalDateKey(endDate);
  while (cursor <= end) {
    keys.push(formatLocalDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return keys;
}

export function buildHeroSummary(input: {
  urgentGapCount: number;
  pendingApprovalsCount: number;
  hasCoverageRequirements: boolean;
  coverageWindow: MobileCoverageWindow;
}): MobileDashboardResponse["heroSummary"] {
  // Only high-urgency gaps escalate to the top-priority alert — matching
  // web's hero headline (DashboardView.tsx), where a couple of low-urgency
  // gaps alone don't read as "Attention" while everything else is fine.
  if (input.urgentGapCount > 0) {
    return {
      statusLabel: "Attention",
      title: `${input.urgentGapCount} urgent coverage ${input.urgentGapCount === 1 ? "gap" : "gaps"}`,
      description: "Fill them before the next shift starts.",
    };
  }
  if (input.pendingApprovalsCount > 0) {
    return {
      statusLabel: "Approval",
      title: `${input.pendingApprovalsCount} ${input.pendingApprovalsCount === 1 ? "request" : "requests"} awaiting approval`,
      description: "Approve or decline them in Requests.",
    };
  }
  if (input.coverageWindow === "unpublished") {
    return {
      statusLabel: "Pending publish",
      title: "This period has not been published yet",
      description: input.hasCoverageRequirements
        ? "Coverage and open shifts show here once it's published."
        : "Staff see the schedule once it's published.",
    };
  }
  if (!input.hasCoverageRequirements) {
    return {
      statusLabel: "Setup",
      title: "Set staffing needs",
      description: "Coverage shows here once you set how many people each shift needs.",
    };
  }
  return {
    statusLabel: "Healthy",
    title: "Nothing needs attention",
    description: "No urgent gaps or requests waiting.",
  };
}

// Required-vs-filled per focus area — the mobile analog of web's
// "Coverage by wing" card (apps/web/src/components/dashboard/
// CoverageBySectionCard.tsx). `byFocusArea` comes straight from
// @dubgrid/schedule-core's summarizeCoverageByFocusArea, the same
// aggregation web's dashboard uses, so filled/required here are real
// per-employee-assignment counts — not an open-slot approximation.
export function buildCoverageSectionsResponse(
  byFocusArea: CoverageByFocusAreaEntry[],
  dailyByFocusArea?: ReadonlyMap<number, CoverageDailyEntry[]>,
): MobileDashboardResponse["coverageBySection"] {
  return byFocusArea
    .map((entry) => ({
      focusAreaId: entry.focusAreaId,
      focusAreaName: entry.focusAreaName,
      requiredTotal: entry.requiredTotal,
      filledTotal: entry.filledTotal,
      pct: entry.pct,
      openSlots: Math.max(0, entry.requiredTotal - entry.filledTotal),
      daily: dailyByFocusArea?.get(entry.focusAreaId) ?? [],
    }))
    .sort((a, b) => a.pct - b.pct || b.openSlots - a.openSlots);
}

function getPrimaryFocusAreaId(hoursByFocusArea: Map<number, number>): number | null {
  let best: number | null = null;
  let bestHours = -1;
  for (const [focusAreaId, hours] of hoursByFocusArea) {
    if (hours > bestHours) {
      best = focusAreaId;
      bestHours = hours;
    }
  }
  return best;
}

function normalizeShiftCategoryHours(
  category: DashboardShiftCategoryRow,
): DashboardShiftCategoryRow {
  return {
    ...category,
    startTime: category.startTime ?? category.start_time ?? null,
    endTime: category.endTime ?? category.end_time ?? null,
    breakMinutes: category.breakMinutes ?? category.break_minutes ?? null,
  };
}

export function computeStaffHoursForPeriod(
  scheduleRows: DashboardScheduleCellRow[],
  shiftCategoriesById: Map<number, DashboardShiftCategoryRow>,
  focusAreaNameById: Map<number, string>,
  range: MobileScheduleRange,
  assignmentById = new Map<number, DashboardAssignmentRow>(),
  assignmentIdByPair = new Map<string, number>(),
  otThreshold = OVERTIME_THRESHOLD_HOURS,
  timeZone: string | null = null,
): MobileDashboardResponse["staffHours"] {
  const normalizedShiftCategoriesById = new Map(
    Array.from(shiftCategoriesById, ([id, category]) => [
      id,
      normalizeShiftCategoryHours(category),
    ]),
  );
  const byEmployee = new Map<
    string,
    { name: string; dailyHours: Map<string, number>; hoursByFocusArea: Map<number, number> }
  >();

  for (const row of scheduleRows) {
    if (row.state.kind !== "worked") continue;

    const hours = scheduleStateHours(
      row.state,
      {
        assignmentById,
        assignmentIdByPair,
        shiftCategoriesById: normalizedShiftCategoriesById,
      },
      { date: row.date, timeZone },
    );
    if (hours <= 0) continue;

    const name = `${row.employees.first_name} ${row.employees.last_name}`.trim();
    const entry = byEmployee.get(row.emp_id) ?? {
      name,
      dailyHours: new Map<string, number>(),
      hoursByFocusArea: new Map<number, number>(),
    };
    entry.dailyHours.set(row.date, (entry.dailyHours.get(row.date) ?? 0) + hours);
    if (row.focus_area_id != null) {
      entry.hoursByFocusArea.set(
        row.focus_area_id,
        (entry.hoursByFocusArea.get(row.focus_area_id) ?? 0) + hours,
      );
    }
    byEmployee.set(row.emp_id, entry);
  }

  // Overtime is a per-week concept: chunk the period into 7-day windows and
  // flag anyone over otThreshold in any single week, matching web's
  // computeEmployeeWeeklyHours (apps/web/src/lib/dashboard-stats.ts).
  const dateKeys = getDateKeysInRange(range.startDate, range.endDate);
  const results: MobileDashboardResponse["staffHours"] = [];

  for (const [employeeId, { name, dailyHours, hoursByFocusArea }] of byEmployee) {
    let totalHours = 0;
    let overtimeHours = 0;
    for (let i = 0; i < dateKeys.length; i += 7) {
      let weekTotal = 0;
      for (const dateKey of dateKeys.slice(i, i + 7)) {
        weekTotal += dailyHours.get(dateKey) ?? 0;
      }
      totalHours += weekTotal;
      overtimeHours += Math.max(0, weekTotal - otThreshold);
    }
    if (overtimeHours > 0) {
      // An employee can work across multiple focus areas in a period — filter
      // by whichever one they logged the most hours in, matching how web
      // attributes a single-employee overtime alert to one focus area
      // (apps/web/src/lib/dashboard-stats.ts's computeOTAlerts, which uses
      // the employee's first/home focus area).
      const primaryFocusAreaId = getPrimaryFocusAreaId(hoursByFocusArea);
      results.push({
        employeeId,
        employeeName: name,
        totalHours: Math.round(totalHours * 10) / 10,
        overtimeHours: Math.round(overtimeHours * 10) / 10,
        focusAreaId: primaryFocusAreaId,
        focusAreaName:
          primaryFocusAreaId != null ? (focusAreaNameById.get(primaryFocusAreaId) ?? null) : null,
      });
    }
  }

  return results.sort((a, b) => b.overtimeHours - a.overtimeHours);
}

/** Each person's worked hours and days in the range, busiest first. */
export function computeTeamHoursForRange(
  scheduleRows: DashboardScheduleCellRow[],
  shiftCategoriesById: Map<number, DashboardShiftCategoryRow>,
  range: MobileScheduleRange,
  assignmentById = new Map<number, DashboardAssignmentRow>(),
  assignmentIdByPair = new Map<string, number>(),
  timeZone: string | null = null,
): MobileDashboardResponse["teamHours"] {
  const normalizedShiftCategoriesById = new Map(
    Array.from(shiftCategoriesById, ([id, category]) => [
      id,
      normalizeShiftCategoryHours(category),
    ]),
  );
  const rangeDates: string[] = [];
  for (
    let date = range.startDate;
    date <= range.endDate && rangeDates.length < 31;
    date = addDaysToIsoDate(date, 1)
  ) {
    rangeDates.push(date);
  }
  const byEmployee = new Map<
    string,
    {
      name: string;
      avatarColor: number | null;
      hours: number;
      days: Set<string>;
      byDate: Map<string, number>;
    }
  >();
  for (const row of scheduleRows) {
    if (row.state.kind !== "worked") continue;
    if (row.date < range.startDate || row.date > range.endDate) continue;
    const hours = scheduleStateHours(
      row.state,
      { assignmentById, assignmentIdByPair, shiftCategoriesById: normalizedShiftCategoriesById },
      { date: row.date, timeZone },
    );
    const entry = byEmployee.get(row.emp_id) ?? {
      name: `${row.employees.first_name} ${row.employees.last_name}`.trim(),
      avatarColor: row.employees.avatar_color ?? null,
      hours: 0,
      days: new Set<string>(),
      byDate: new Map<string, number>(),
    };
    entry.hours += Math.max(0, hours);
    entry.days.add(row.date);
    entry.byDate.set(row.date, (entry.byDate.get(row.date) ?? 0) + Math.max(0, hours));
    byEmployee.set(row.emp_id, entry);
  }
  return Array.from(byEmployee, ([employeeId, { name, avatarColor, hours, days, byDate }]) => ({
    employeeId,
    employeeName: name,
    employeeAvatarColor: avatarColor,
    totalHours: Math.round(hours * 10) / 10,
    daysWorked: days.size,
    dailyHours: rangeDates.map((date) => Math.round((byDate.get(date) ?? 0) * 10) / 10),
    dailyWorked: rangeDates.map((date) => days.has(date)),
  })).sort(
    (a, b) =>
      b.totalHours - a.totalHours ||
      b.daysWorked - a.daysWorked ||
      a.employeeName.localeCompare(b.employeeName),
  );
}

/** The latest publish that touched the range, naming its publisher only where allowed. */
export function findLastPublished(
  publishHistoryRows: DashboardPublishHistoryRow[],
  nameByProfileId: Map<string, string>,
  showPublisher: boolean,
  /** Their own publish reads "by you". */
  viewerUserId: string | null = null,
): MobileDashboardResponse["lastPublished"] {
  const latest = publishHistoryRows.reduce<DashboardPublishHistoryRow | null>(
    (best, row) => (best == null || row.published_at > best.published_at ? row : best),
    null,
  );
  if (!latest) return null;
  return {
    publishedAt: latest.published_at,
    publisherName:
      showPublisher && latest.published_by
        ? latest.published_by === viewerUserId
          ? "you"
          : (nameByProfileId.get(latest.published_by) ?? null)
        : null,
  };
}

/** The dashboard's recent activity, built by the same rules as web's (buildDashboardActivity). */
export function buildActivityFeed(
  publishHistoryRows: DashboardPublishHistoryRow[],
  shiftRequests: MobileShiftRequest[],
  acceptedInvitations: DashboardAcceptedInvitationRow[],
  nameByProfileId: Map<string, string>,
  maxItems = MAX_ACTIVITY_ITEMS,
  showPublisher = true,
  /** Who is looking: their own publishes and requests say "You". */
  viewer: { userId: string; empId: string | null } | null = null,
): MobileDashboardResponse["activity"] {
  return buildDashboardActivity({
    publishes: publishHistoryRows.map((row) => ({
      id: row.published_at,
      publishedAt: row.published_at,
      publishedBy: row.published_by,
      publisherName:
        showPublisher && row.published_by ? (nameByProfileId.get(row.published_by) ?? null) : null,
      changes: row.changes,
      changeCount: row.change_count,
      // The app's rows don't open the week, so they name it.
      rangeLabel: `${formatUsDateForActivity(row.start_date)} to ${formatUsDateForActivity(row.end_date)}`,
    })),
    requests: shiftRequests,
    signups: acceptedInvitations.map((invitation) => ({
      id: `${invitation.accepted_at}_${invitation.email}`,
      acceptedAt: invitation.accepted_at,
      email: invitation.email,
      role: invitation.role_to_assign,
    })),
    viewer,
    maxItems,
  }).map(({ id, type, description, timestamp }) => ({ id, type, description, timestamp }));
}

// ── Payload loader ───────────────────────────────────────────────────────

export async function loadMobileDashboardPayload(
  auth: MobileDashboardContext,
  range: MobileScheduleRange,
  deps: {
    fetchMobileCoverageSummary: FetchMobileCoverageSummary;
    fetchMobileShiftRequests: FetchMobileShiftRequests;
    fetchMobileDashboardDraftComparisons?: FetchMobileDashboardDraftComparisons;
    fetchMobileOpenShiftContext: FetchMobileOpenShiftContext;
    fetchMobilePublishHistoryRows: FetchMobilePublishHistoryRows;
    fetchMobileAcceptedInvitationRows: FetchMobileAcceptedInvitationRows;
    fetchProfileNameRowsByIds: FetchProfileNameRowsByIds;
    fetchLinkedEmployeeForUser: FetchLinkedEmployeeForUser;
  },
): Promise<MobileDashboardResponse> {
  // This dashboard is admin/super_admin-only — plain users and management-only
  // accounts get the personal schedule Home tab instead (see AdminHomeScreen
  // routing on the mobile client).
  if (auth.effectiveRole !== "admin" && auth.effectiveRole !== "super_admin") {
    throw new MobileApiAuthorizationError();
  }

  const sections = resolveDashboardSections(auth);
  const orgId = auth.currentOrg.id;
  const dateRange = { startDate: range.startDate, endDate: range.endDate };

  // Staff see only their own requests; a manager's are told apart only to say "You".
  const linkedEmployeePromise = deps.fetchLinkedEmployeeForUser(
    auth.serviceClient,
    orgId,
    auth.userId,
  );
  const loadShiftRequests = async (): Promise<MobileShiftRequest[]> => {
    if (sections.everyRequest) {
      return deps.fetchMobileShiftRequests(auth.serviceClient, {
        orgId,
        includeOpenPickupRequests: false,
        ...dateRange,
      });
    }
    const linkedEmployee = await linkedEmployeePromise;
    if (!linkedEmployee) return [];
    const requests = await deps.fetchMobileShiftRequests(auth.serviceClient, {
      orgId,
      employeeId: linkedEmployee.id,
      includeOpenPickupRequests: true,
      ...dateRange,
    });
    // The open pickups that query adds include ones offered to someone else.
    const id = linkedEmployee.id;
    return requests.filter(
      (request) =>
        request.requesterEmpId === id || request.targetEmpId === id || request.targetEmpId == null,
    );
  };

  const [
    coverageSummary,
    shiftRequests,
    openShiftContext,
    publishHistoryRows,
    acceptedInvitations,
    draftComparisonRows,
    linkedEmployee,
  ] = await Promise.all([
    deps.fetchMobileCoverageSummary(auth.serviceClient, {
      orgId,
      showAll: true,
      timeZone: auth.currentOrg.timezone ?? null,
      ...dateRange,
      includeDrafts: sections.drafts,
    }),
    // Feeds the approvals queue and the activity feed's "request" events.
    loadShiftRequests(),
    deps.fetchMobileOpenShiftContext(auth.serviceClient, orgId),
    sections.publishHistory
      ? deps.fetchMobilePublishHistoryRows(auth.serviceClient, orgId, dateRange)
      : Promise.resolve([]),
    sections.signups
      ? deps.fetchMobileAcceptedInvitationRows(auth.serviceClient, orgId, dateRange)
      : Promise.resolve([]),
    sections.drafts && deps.fetchMobileDashboardDraftComparisons
      ? deps.fetchMobileDashboardDraftComparisons(auth.serviceClient, { orgId, ...dateRange })
      : Promise.resolve([]),
    // A manager's dashboard never fails over a lookup it needs only for "You".
    sections.everyRequest ? linkedEmployeePromise.catch(() => null) : linkedEmployeePromise,
  ]);
  const viewerEmpId = linkedEmployee?.id ?? null;

  const legacyOpenShiftContext = openShiftContext as typeof openShiftContext & {
    assignmentIdByPair?: Map<string, number>;
    assignments?: DashboardAssignmentRow[];
    focusAreaRows?: DashboardFocusAreaRow[];
    shiftCategories?: DashboardShiftCategoryRow[];
    shiftCategoryRows?: DashboardShiftCategoryRow[];
  };
  const shiftCategories =
    legacyOpenShiftContext.shiftCategories ?? legacyOpenShiftContext.shiftCategoryRows ?? [];
  const focusAreas =
    legacyOpenShiftContext.focusAreas ?? legacyOpenShiftContext.focusAreaRows ?? [];
  const assignmentIdByPair = legacyOpenShiftContext.assignmentIdByPair ?? new Map<string, number>();
  const shiftCategoriesById = new Map(shiftCategories.map((row) => [row.id, row]));
  const focusAreaNameById = new Map(focusAreas.map((row) => [row.id, row.name]));
  const assignmentById = new Map(
    (legacyOpenShiftContext.assignments ?? []).map((row) => [row.id, row]),
  );

  const showPublisher = auth.canSeePublisher !== false;
  const publisherIds = showPublisher
    ? Array.from(
        new Set(
          publishHistoryRows
            .map((row) => row.published_by)
            .filter((id): id is string => Boolean(id)),
        ),
      )
    : [];
  const profileNameRows =
    publisherIds.length > 0
      ? await deps.fetchProfileNameRowsByIds(auth.serviceClient, publisherIds)
      : [];
  const nameByProfileId = new Map(
    profileNameRows.map((row) => [
      row.id,
      `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim() || "Someone",
    ]),
  );

  // Applies the same expiry/"already started" checks web's useShiftRequests
  // hook has always applied client-side — mobile previously trusted the raw
  // DB status column alone, so an expired-but-not-yet-cron-flipped or
  // already-started request could count here when web would exclude it.
  const activeShiftRequests = resolveActiveShiftRequests(
    shiftRequests,
    new Date(),
    auth.currentOrg.timezone ?? null,
  );
  const pendingApprovalRequests = sections.approvals
    ? activeShiftRequests.filter((request) => request.status === "pending_approval")
    : [];
  const {
    openShifts,
    totals,
    byFocusArea,
    dailyByFocusArea,
    hasCoverageRequirements,
    publishedWindow,
    scheduleRows,
  } = coverageSummary;
  const openGapCount = openShifts.reduce((sum, shift) => sum + shift.needed, 0);
  const urgentGapCount = openShifts.reduce(
    (sum, shift) => sum + (shift.urgency === "high" ? shift.needed : 0),
    0,
  );
  // With no published date the engine measured nothing and reports 100%,
  // which would read as fully staffed. Web shows a dash there too.
  const coveragePct =
    hasCoverageRequirements && publishedWindow !== "unpublished" ? totals.pct : null;

  return {
    range,
    overtimeThresholdHours: OVERTIME_THRESHOLD_HOURS,
    heroSummary: buildHeroSummary({
      urgentGapCount,
      pendingApprovalsCount: pendingApprovalRequests.length,
      hasCoverageRequirements,
      coverageWindow: publishedWindow,
    }),
    metrics: {
      coveragePct,
      coverageWindow: publishedWindow,
      openGapCount,
      pendingApprovalsCount: pendingApprovalRequests.length,
      draftSummary: deps.fetchMobileDashboardDraftComparisons
        ? summarizeDashboardDraftComparisons(draftComparisonRows, sections.drafts)
        : null,
    },
    coverageBySection: buildCoverageSectionsResponse(byFocusArea, dailyByFocusArea),
    openShifts: openShifts.slice().sort((a, b) => (a.date < b.date ? -1 : 1)),
    activity: buildActivityFeed(
      publishHistoryRows,
      shiftRequests,
      acceptedInvitations,
      nameByProfileId,
      MAX_ACTIVITY_ITEMS,
      showPublisher,
      { userId: auth.userId, empId: viewerEmpId },
    ),
    staffHours: computeStaffHoursForPeriod(
      scheduleRows,
      shiftCategoriesById,
      focusAreaNameById,
      range,
      assignmentById,
      assignmentIdByPair,
      OVERTIME_THRESHOLD_HOURS,
      auth.currentOrg.timezone ?? null,
    ),
    teamHours: computeTeamHoursForRange(
      scheduleRows,
      shiftCategoriesById,
      range,
      assignmentById,
      assignmentIdByPair,
      auth.currentOrg.timezone ?? null,
    ),
    lastPublished: findLastPublished(
      publishHistoryRows,
      nameByProfileId,
      showPublisher,
      auth.userId,
    ),
    actionQueue: pendingApprovalRequests,
  };
}
