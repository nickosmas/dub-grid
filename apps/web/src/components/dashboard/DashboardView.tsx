"use client";

import { queryKeys } from "@/lib/query-keys";
import { useState, useMemo, useEffect, useCallback } from "react";
import { homeTourSteps } from "@/features/guides/home-tour";
import { PageTour } from "@/features/guides/PageTour";
import { toPublishedShiftMap } from "@/lib/schedule-cells";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { publishedDatedNeeds } from "@/lib/day-staffing-needs";
import { selfUserId } from "@/lib/organization-view-cookie";
import { useAuth } from "@/components/AuthProvider";
import { useShiftRequests, useMediaQuery, MOBILE, TABLET } from "@/hooks";

import type { Permissions, WebPermissions } from "@/hooks";
import type {
  Organization,
  FocusArea,
  AssignmentDefinition,
  ShiftCategory,
  JobDefinition,
  CoverageRequirement,
  Employee,
  AbsenceType,
  ShiftMap,
  PublishChange,
  PublishHistoryEntryWithName,
  NamedItem,
  Department,
  IndicatorType,
} from "@/types";
import {
  buildPublishedDateSet,
  filterPublishedDates,
  getPublishedWindowState,
} from "@/lib/schedule-logic";
import type { PublishedWindowState } from "@/lib/schedule-logic";
import {
  getDatesInRange,
  addDays,
  filterShiftsByWeek,
  computeAllEmployeeHours,
  computeOTAlerts,
  countShifts,
  countStaffScheduled,
  computeCoveragePctAndSlots,
  computeWeeklyStats,
  computeCoverageBySection,
  computeOpenShifts,
} from "@/lib/dashboard-stats";
import { hasEffectiveCoverageRequirements } from "@dubgrid/schedule-core";
import { getScheduleStartForSpan, realignTwoWeekScheduleStart } from "@/lib/schedule-view";
import { createAssignmentDefinitionIdByPairMap } from "@/lib/shift-job-segments";
import { formatDateKey } from "@/lib/utils";
import {
  dashboardLabelsKey,
  dashboardPublishHistoryQueryOptions,
  dashboardPublishedRangesQueryOptions,
  dashboardRecentChangesQueryOptions,
  dashboardShiftsQueryOptions,
  dashboardStaffingNeedsQueryOptions,
  combineShiftMaps,
  dashboardWindows,
  isDashboardScheduler,
  loadDashboardPeriod,
  type DashboardPeriodQueryInput,
} from "./dashboardQueries";

export type ViewMode = "week" | "2weeks" | "month";

import { formatCompactRangeLabel, type PeriodRange } from "@/lib/period-presets";
import UserDashboard from "./UserDashboard";
import TeamSections from "./team/TeamSections";
import { coverageCounts } from "./team/teamModel";
import { describeHomeTeamFigure } from "./home/homeCardModel";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/Button";
import DashboardChecklist from "./DashboardChecklist";
import ProgressBar from "@/components/ProgressBar";
import DashboardLoading, { dashboardFrameStyles } from "./DashboardLoading";
import { useDashboardScheduleNotes } from "./useDashboardScheduleNotes";
import { compareJobsByQualificationSeniority } from "@/lib/assignable-shifts";
import { isRegularStaffSystemJob } from "@/lib/system-jobs";
import { awayRangesById, withoutAwayDays } from "@/app/(app)/schedule/_lib/away-coverage";
export type DashboardRoleVariant = "user" | "admin" | "super-admin";

const NO_SHIFTS: ShiftMap = {};
const NO_RANGES: { startDate: string; endDate: string }[] = [];
const NO_PUBLISHES: PublishHistoryEntryWithName[] = [];
const NO_CHANGES = new Map<string, PublishChange>();

function combineChangeMaps(results: readonly { data?: Map<string, PublishChange> }[]) {
  if (results.length === 1) return { data: results[0].data };
  const merged = new Map<string, PublishChange>();
  for (const result of results)
    for (const [key, change] of result.data ?? []) merged.set(key, change);
  return { data: merged };
}

interface DashboardViewProps {
  org: Organization;
  focusAreas: FocusArea[];
  assignments: AssignmentDefinition[];
  /** Every definition, archived included; defaults to the active list. */
  allAssignmentDefinitions?: AssignmentDefinition[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  coverageRequirements: CoverageRequirement[];
  assignmentLabelMap: Map<number, string>;
  assignmentNameMap: Map<number, string>;
  assignmentById: Map<number, AssignmentDefinition>;
  absenceTypeMap: Map<number, string>;
  absenceTypes: AbsenceType[];
  certifications: NamedItem[];
  orgRoles: NamedItem[];
  departments: Department[];
  employees: Employee[];
  permissions: WebPermissions;
  indicatorTypes: IndicatorType[];
}

export function hasDashboardAdminCapability(permissions: Pick<Permissions, "level">): boolean {
  return permissions.level >= 2;
}

export function getDashboardRoleVariant(
  permissions: Pick<Permissions, "level" | "isUserViewActive">,
): DashboardRoleVariant {
  if (permissions.isUserViewActive) {
    return "user";
  }

  if (permissions.level >= 3) {
    return "super-admin";
  }

  if (permissions.level >= 2) {
    return "admin";
  }

  return "user";
}

export interface DashboardHeroMetric {
  label: string;
  value: string;
  detail?: string;
  href: string;
}

/** A period's length: 7 or 14 days, or the days of the month it starts. */
export function getDashboardPeriodDays(viewMode: ViewMode, periodStart: Date): number {
  if (viewMode === "month") {
    return new Date(periodStart.getFullYear(), periodStart.getMonth() + 1, 0).getDate();
  }
  return viewMode === "2weeks" ? 14 : 7;
}

/** The period before or after: the same length back or ahead, or a calendar month. */
export function stepDashboardPeriod(periodStart: Date, viewMode: ViewMode, step: 1 | -1): Date {
  if (viewMode === "month") {
    return new Date(periodStart.getFullYear(), periodStart.getMonth() + step, 1);
  }
  return addDays(periodStart, step * (viewMode === "2weeks" ? 14 : 7));
}

/** Names the period by its dates unless it holds today, so another week never reads "this week". */
export function getDashboardPeriodLabel(
  viewMode: ViewMode,
  range: PeriodRange,
  todayKey: string,
): string {
  if (todayKey < range.startDate || todayKey > range.endDate) {
    return formatCompactRangeLabel(range);
  }
  if (viewMode === "month") return "this month";
  return viewMode === "2weeks" ? "these 2 weeks" : "this week";
}

// Weekly overtime threshold. computeEmployeeWeeklyHours evaluates it per
// 7-day chunk of the period, so this stays flat rather than scaling with
// periodDays — scaling it here would let a light week mask a heavy one.
export function getDashboardOvertimeThreshold(_periodDays: number): number {
  return 40;
}

function useMinuteNow(): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timeoutId: number | undefined;

    function scheduleNextTick() {
      const current = new Date();
      const delay = 60_000 - current.getSeconds() * 1000 - current.getMilliseconds();
      timeoutId = window.setTimeout(
        () => {
          setNow(new Date());
          scheduleNextTick();
        },
        Math.max(250, delay),
      );
    }

    scheduleNextTick();

    return () => {
      if (timeoutId != null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, []);

  return now;
}

export default function DashboardView({
  org,
  focusAreas,
  assignments,
  allAssignmentDefinitions,
  shiftCategories,
  jobs,
  coverageRequirements,
  assignmentLabelMap,
  assignmentNameMap,
  assignmentById,
  absenceTypeMap,
  absenceTypes,
  certifications,
  orgRoles,
  departments,
  employees,
  permissions,
  indicatorTypes,
}: DashboardViewProps) {
  const { user: authUser } = useAuth();
  const isMobile = useMediaQuery(MOBILE);
  const isTablet = useMediaQuery(TABLET);
  const hasAdminCapability = hasDashboardAdminCapability(permissions);
  const dashboardRoleVariant = getDashboardRoleVariant(permissions);
  const isUserDashboardMode = dashboardRoleVariant === "user";

  // ─── View mode + period navigation ─────────────────────
  // The Home's card switches between 2 Weeks and Month (61f).
  const [viewMode, setViewMode] = useState<ViewMode>("2weeks");

  // The 2-week view aligns to the org's biweekly pay-period anchor (when set),
  // matching the schedule page, so it shows the full published pay period
  // rather than an arbitrary "current week + next week" window.
  const payPeriodStartDate = org.payPeriodStartDate ?? null;
  const alignPeriodStart = useCallback(
    (date: Date, mode: ViewMode): Date => {
      if (mode === "month") return new Date(date.getFullYear(), date.getMonth(), 1);
      if (mode === "2weeks") {
        return getScheduleStartForSpan({ date, span: 2, payPeriodStartDate });
      }
      // Same shared Sunday-week-start math "2 weeks" mode uses above (span 1
      // always resolves to it regardless of payPeriodStartDate), instead of a
      // second, independently-maintained local implementation.
      return getScheduleStartForSpan({ date, span: 1, payPeriodStartDate });
    },
    [payPeriodStartDate],
  );

  const [periodStart, setPeriodStart] = useState<Date>(() =>
    getScheduleStartForSpan({ date: new Date(), span: 1, payPeriodStartDate: null }),
  );
  useEffect(() => {
    if (viewMode !== "2weeks") return;
    setPeriodStart((current) => realignTwoWeekScheduleStart(current, 2, payPeriodStartDate));
  }, [viewMode, payPeriodStartDate]);
  const periodDays = getDashboardPeriodDays(viewMode, periodStart);
  const overtimeThreshold = getDashboardOvertimeThreshold(periodDays);
  const currentTime = useMinuteNow();
  // Day-granular "today" key: changes only at midnight, so it can drive the
  // fetch window / hero look-ahead without re-running every minute.
  const todayKey = formatDateKey(currentTime);

  const periodEnd = useMemo(() => addDays(periodStart, periodDays - 1), [periodStart, periodDays]);
  const periodDates = useMemo(
    () => getDatesInRange(periodStart, periodDays),
    [periodStart, periodDays],
  );
  const prevPeriodStart = useMemo(
    () => addDays(periodStart, -periodDays),
    [periodStart, periodDays],
  );

  const periodStartKey = useMemo(() => formatDateKey(periodStart), [periodStart]);
  const periodEndKey = useMemo(() => formatDateKey(periodEnd), [periodEnd]);
  const periodLabel = getDashboardPeriodLabel(
    viewMode,
    { startDate: periodStartKey, endDate: periodEndKey },
    todayKey,
  );
  const prevPeriodStartKey = useMemo(() => formatDateKey(prevPeriodStart), [prevPeriodStart]);
  const prevPeriodEndKey = useMemo(() => formatDateKey(addDays(periodStart, -1)), [periodStart]);

  const periodDateKeys = useMemo(() => periodDates.map(formatDateKey), [periodDates]);
  const prevPeriodDateKeys = useMemo(
    () => getDatesInRange(prevPeriodStart, periodDays).map(formatDateKey),
    [prevPeriodStart, periodDays],
  );

  const prevPeriodLabel =
    viewMode === "month" ? "last month" : viewMode === "2weeks" ? "last 2 weeks" : "last week";

  // The period asked for while its data loads. The page keeps showing the
  // current one until then, rather than dropping back to the placeholder.
  const [pendingPeriod, setPendingPeriod] = useState<{ mode: ViewMode; start: Date } | null>(null);
  const targetMode = pendingPeriod?.mode ?? viewMode;
  const targetStart = pendingPeriod?.start ?? periodStart;
  const goToPeriod = useCallback(
    (mode: ViewMode, start: Date) => {
      const shown = mode === viewMode && start.getTime() === periodStart.getTime();
      setPendingPeriod(shown ? null : { mode, start });
    },
    [periodStart, viewMode],
  );
  const handlePrev = useCallback(
    () => goToPeriod(targetMode, stepDashboardPeriod(targetStart, targetMode, -1)),
    [goToPeriod, targetMode, targetStart],
  );
  const handleNext = useCallback(
    () => goToPeriod(targetMode, stepDashboardPeriod(targetStart, targetMode, 1)),
    [goToPeriod, targetMode, targetStart],
  );
  const handleViewModeChange = useCallback(
    (mode: ViewMode) => {
      // Keep today in view when the current period holds it.
      const end = addDays(targetStart, getDashboardPeriodDays(targetMode, targetStart) - 1);
      const today = new Date();
      const holdsToday = today >= targetStart && today <= addDays(end, 1);
      goToPeriod(mode, alignPeriodStart(holdsToday ? today : targetStart, mode));
    },
    [alignPeriodStart, goToPeriod, targetMode, targetStart],
  );
  const handleToday = useCallback(() => {
    goToPeriod(targetMode, alignPeriodStart(new Date(), targetMode));
  }, [alignPeriodStart, goToPeriod, targetMode]);

  // ─── Data fetching ──────────────────────────────────────
  const orgId = org.id;
  const isScheduler = isDashboardScheduler(permissions);
  const publishedAssignmentIdByPair = useMemo(
    () =>
      createAssignmentDefinitionIdByPairMap(allAssignmentDefinitions ?? assignments, {
        includeArchived: true,
      }),
    [allAssignmentDefinitions, assignments],
  );

  const windows = useMemo(
    // Every role's Home looks ahead from today for its shift card (61d).
    () => dashboardWindows({ todayKey, isUserDashboardMode: true, periodStart, periodDays }),
    [periodDays, periodStart, todayKey],
  );
  const scheduleNotes = useDashboardScheduleNotes(orgId, windows.schedule);

  const labelsKey = useMemo(
    () => dashboardLabelsKey(assignmentLabelMap, absenceTypeMap),
    [assignmentLabelMap, absenceTypeMap],
  );
  const shiftsQuery = useQueries({
    queries: windows.schedule.map((window) =>
      dashboardShiftsQueryOptions({
        orgId,
        isScheduler,
        window,
        assignmentLabelMap,
        absenceTypeMap,
        labelsKey,
      }),
    ),
    combine: combineShiftMaps,
  });
  const publishedRangesQuery = useQuery(
    dashboardPublishedRangesQueryOptions(orgId, windows.publishedRanges),
  );
  // Added open shifts as published (item 64b): the dashboard counts what staff see.
  const staffingNeedsQuery = useQuery({
    ...dashboardStaffingNeedsQueryOptions(orgId, windows.publishedRanges),
    enabled: !isUserDashboardMode,
  });
  const datedNeeds = useMemo(
    () => publishedDatedNeeds(staffingNeedsQuery.data ?? []),
    [staffingNeedsQuery.data],
  );
  // Skipped on the user dashboard: the Activity Feed and the publish banner it
  // feeds are both admin-only. The permission check mirrors what the route
  // enforces, so a permissionless admin never fires a request it would 403.
  const canReadPublishHistory = !isUserDashboardMode && permissions.canViewDashboardAnalytics;
  const publishHistoryQuery = useQuery({
    ...dashboardPublishHistoryQueryOptions(orgId, windows.period),
    enabled: canReadPublishHistory,
  });
  const recentChangesQuery = useQueries({
    queries: windows.recentChanges.map((window) =>
      dashboardRecentChangesQueryOptions(orgId, window, isScheduler),
    ),
    combine: combineChangeMaps,
  });

  const allShifts = shiftsQuery.data ?? NO_SHIFTS;
  const publishedDateRanges = publishedRangesQuery.data ?? NO_RANGES;
  const activityPublishHistory = canReadPublishHistory
    ? (publishHistoryQuery.data ?? NO_PUBLISHES)
    : NO_PUBLISHES;
  const publishHistory = activityPublishHistory[0] ?? null;
  const recentPublishedChanges = recentChangesQuery.data ?? NO_CHANGES;
  const queryClient = useQueryClient();
  const periodQueryInput = useCallback(
    (mode: ViewMode, start: Date): DashboardPeriodQueryInput => ({
      orgId,
      isScheduler,
      canReadPublishHistory,
      readsStaffingNeeds: !isUserDashboardMode,
      assignmentLabelMap,
      absenceTypeMap,
      labelsKey,
      windows: dashboardWindows({
        todayKey,
        isUserDashboardMode: true,
        periodStart: start,
        periodDays: getDashboardPeriodDays(mode, start),
      }),
    }),
    [
      absenceTypeMap,
      assignmentLabelMap,
      canReadPublishHistory,
      isScheduler,
      isUserDashboardMode,
      labelsKey,
      orgId,
      todayKey,
    ],
  );
  // Switch once the asked-for period is loaded; a later step replaces it.
  useEffect(() => {
    if (!pendingPeriod) return;
    let current = true;
    void loadDashboardPeriod(
      queryClient,
      periodQueryInput(pendingPeriod.mode, pendingPeriod.start),
    ).then(() => {
      if (!current) return;
      setViewMode(pendingPeriod.mode);
      setPeriodStart(pendingPeriod.start);
      setPendingPeriod(null);
    });
    return () => {
      current = false;
    };
  }, [pendingPeriod, periodQueryInput, queryClient]);
  // The periods either side load in the background, so a step shows at once.
  useEffect(() => {
    if (pendingPeriod) return;
    const timer = setTimeout(() => {
      for (const step of [-1, 1] as const) {
        const start = stepDashboardPeriod(periodStart, viewMode, step);
        void loadDashboardPeriod(queryClient, periodQueryInput(viewMode, start));
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [pendingPeriod, periodQueryInput, periodStart, queryClient, viewMode]);

  const shiftsLoading =
    shiftsQuery.isPending ||
    publishedRangesQuery.isPending ||
    (canReadPublishHistory && publishHistoryQuery.isPending);

  // Without them an empty page would say nobody is scheduled (F-305), and
  // without the added open shifts a short day would read as covered.
  const scheduleFailed =
    shiftsQuery.hasFailed ||
    (publishedRangesQuery.isError && publishedRangesQuery.data === undefined) ||
    (staffingNeedsQuery.isError && staffingNeedsQuery.data === undefined);

  // Shift requests
  const currentEmpId = useMemo(() => {
    const selfId = selfUserId(authUser?.id);
    return selfId ? (employees.find((e) => e.userId === selfId)?.id ?? null) : null;
  }, [employees, authUser]);

  const currentEmployee = useMemo(
    () => (currentEmpId ? employees.find((e) => e.id === currentEmpId) : undefined),
    [employees, currentEmpId],
  );

  const shiftRequests = useShiftRequests(
    orgId,
    assignmentLabelMap,
    currentEmpId,
    permissions.canApproveShiftRequests,
    org.timezone ?? null,
    // Period-scoped to match mobile's Pending Approvals/Activity Feed
    // semantics instead of an org-wide, unbounded fetch. Every status, so the
    // activity feed reads the same result (`allRequests`) instead of the
    // separate fetch it used to make for the same window (build plan 29).
    { startDate: periodStartKey, endDate: periodEndKey },
    {
      includeAllStatuses: true,
      impersonating: permissions.isImpersonating,
      approvalRequired: org.requestsNeedApproval,
    },
  );

  // ─── Filter shifts by period ─────────────────────────────
  const currentPeriodShifts = useMemo(
    () => filterShiftsByWeek(allShifts, periodStartKey, periodEndKey),
    [allShifts, periodStartKey, periodEndKey],
  );

  const prevPeriodShifts = useMemo(
    () => filterShiftsByWeek(allShifts, prevPeriodStartKey, prevPeriodEndKey),
    [allShifts, prevPeriodStartKey, prevPeriodEndKey],
  );
  const publishedDateSet = useMemo(
    () => buildPublishedDateSet(publishedDateRanges),
    [publishedDateRanges],
  );
  const hasCoverageRequirements = useMemo(
    () =>
      datedNeeds.length > 0 || hasEffectiveCoverageRequirements(coverageRequirements, assignments),
    [coverageRequirements, assignments, datedNeeds],
  );
  const publishedWindowState = useMemo<PublishedWindowState>(
    () => getPublishedWindowState(periodDates, publishedDateSet),
    [periodDates, publishedDateSet],
  );
  const publishedPeriodDates = useMemo(
    () =>
      hasCoverageRequirements ? filterPublishedDates(periodDates, publishedDateSet) : periodDates,
    [hasCoverageRequirements, periodDates, publishedDateSet],
  );
  const prevPeriodDatesRange = useMemo(
    () => getDatesInRange(prevPeriodStart, periodDays),
    [prevPeriodStart, periodDays],
  );
  // Mirrors publishedPeriodDates above so the previous period's coverage %
  // (used for the week-over-week delta) applies the same published-date
  // filter as the current period instead of comparing filtered vs unfiltered.
  const publishedPrevPeriodDates = useMemo(
    () =>
      hasCoverageRequirements
        ? filterPublishedDates(prevPeriodDatesRange, publishedDateSet)
        : prevPeriodDatesRange,
    [hasCoverageRequirements, prevPeriodDatesRange, publishedDateSet],
  );

  // ─── Computations ───────────────────────────────────────
  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === "active"),
    [employees],
  );
  // Someone Away counts too in a period that holds shifts of theirs, up to the
  // day they left and from the day they're back.
  const countedEmployees = useMemo(() => {
    const scheduled = new Set(
      Object.entries(allShifts)
        .filter(([, entry]) => !entry.isDelete)
        .map(([key]) => key.slice(0, key.lastIndexOf("_"))),
    );
    return employees.filter((e) => e.status === "active" || scheduled.has(e.id));
  }, [allShifts, employees]);
  const awayRanges = useMemo(
    () => awayRangesById(employees, org.timezone ?? null),
    [employees, org.timezone],
  );
  const currentCoverageShifts = useMemo(
    () => withoutAwayDays(currentPeriodShifts, awayRanges),
    [currentPeriodShifts, awayRanges],
  );
  const prevCoverageShifts = useMemo(
    () => withoutAwayDays(prevPeriodShifts, awayRanges),
    [prevPeriodShifts, awayRanges],
  );

  const absenceTypeById = useMemo(
    () => new Map(absenceTypes.map((at) => [at.id, at])),
    [absenceTypes],
  );

  // Break-aware hour computation maps
  const categoryById = useMemo(
    () => new Map(shiftCategories.map((c) => [c.id, c])),
    [shiftCategories],
  );
  // Working with lists the most senior job first, as the phone does.
  const jobRankById = useMemo(
    () =>
      new Map(
        jobs
          .filter((job) => !isRegularStaffSystemJob(job))
          .sort((left, right) =>
            compareJobsByQualificationSeniority(left, right, orgRoles, certifications),
          )
          .map((job, index) => [job.id, index]),
      ),
    [certifications, jobs, orgRoles],
  );
  // The viewer's own hours on the Home count only what is published.
  const viewerHours = useMemo(
    () =>
      currentEmployee
        ? (computeAllEmployeeHours(
            [currentEmployee],
            periodDateKeys,
            toPublishedShiftMap(currentPeriodShifts),
            assignmentById,
            overtimeThreshold,
            categoryById,
            org.timezone ?? null,
          )[0]?.totalHours ?? 0)
        : 0,
    [
      currentEmployee,
      periodDateKeys,
      currentPeriodShifts,
      assignmentById,
      categoryById,
      overtimeThreshold,
      org.timezone,
    ],
  );
  // Employee hours (current + prev period)
  const currentHours = useMemo(
    () =>
      // Every loaded day, so a week the period cuts still counts in full.
      computeAllEmployeeHours(
        countedEmployees,
        periodDateKeys,
        allShifts,
        assignmentById,
        overtimeThreshold,
        categoryById,
        org.timezone ?? null,
      ),
    [
      countedEmployees,
      periodDateKeys,
      allShifts,
      assignmentById,
      categoryById,
      overtimeThreshold,
      org.timezone,
    ],
  );

  // Admin/super-admin only (staff-hours expanded panel + weekly stat deltas);
  // UserDashboard never opens either, so skip the per-employee pass entirely.
  const prevHours = useMemo(
    () =>
      isUserDashboardMode
        ? []
        : computeAllEmployeeHours(
            countedEmployees,
            prevPeriodDateKeys,
            prevPeriodShifts,
            assignmentById,
            overtimeThreshold,
            categoryById,
            org.timezone ?? null,
          ),
    [
      isUserDashboardMode,
      countedEmployees,
      prevPeriodDateKeys,
      prevPeriodShifts,
      assignmentById,
      categoryById,
      overtimeThreshold,
      org.timezone,
    ],
  );

  // OT alerts — admin/super-admin only (weekly stat card + expanded panels).
  const otAlerts = useMemo(
    () => (isUserDashboardMode ? [] : computeOTAlerts(currentHours, countedEmployees, focusAreas)),
    [isUserDashboardMode, currentHours, countedEmployees, focusAreas],
  );

  const prevOtCount = useMemo(
    () =>
      isUserDashboardMode ? 0 : computeOTAlerts(prevHours, countedEmployees, focusAreas).length,
    [isUserDashboardMode, prevHours, countedEmployees, focusAreas],
  );

  // Coverage by section — admin/super-admin only (UserDashboard never renders
  // DashboardHero, the coverage stat card, or the coverage expanded panel).
  const coverageResult = useMemo(
    () =>
      isUserDashboardMode
        ? { sections: [], totals: { totalRequired: 0, totalFilled: 0, pct: 100, openSlots: 0 } }
        : computeCoverageBySection(
            focusAreas,
            publishedPeriodDates,
            currentCoverageShifts,
            countedEmployees,
            coverageRequirements,
            assignments,
            shiftCategories,
            org.coverageRuleConfig,
            datedNeeds,
          ),
    [
      isUserDashboardMode,
      datedNeeds,
      focusAreas,
      publishedPeriodDates,
      currentCoverageShifts,
      countedEmployees,
      coverageRequirements,
      assignments,
      shiftCategories,
      org.coverageRuleConfig,
    ],
  );
  const sectionCoverage = coverageResult.sections;

  // Stat cards — admin/super-admin only. coverageResult.totals is already the
  // 100%-empty default in user mode, so currentCoverage falls out cheap; skip
  // the second full coverage pass for the previous period too.
  const periodStats = useMemo(() => {
    const currentCoverage = coverageResult.totals;
    const prevCoverage = isUserDashboardMode
      ? { pct: 100, openSlots: 0 }
      : computeCoveragePctAndSlots(
          focusAreas,
          assignments,
          coverageRequirements,
          publishedPrevPeriodDates,
          countedEmployees,
          prevCoverageShifts,
          shiftCategories,
          org.coverageRuleConfig,
          datedNeeds,
        );

    return computeWeeklyStats(
      {
        shiftCount: countShifts(currentPeriodShifts, assignmentById),
        coveragePct: currentCoverage.pct,
        openSlots: currentCoverage.openSlots,
        staffScheduled: countStaffScheduled(currentPeriodShifts, assignmentById),
        otCount: otAlerts.length,
      },
      {
        shiftCount: countShifts(prevPeriodShifts, assignmentById),
        coveragePct: prevCoverage.pct,
        staffScheduled: countStaffScheduled(prevPeriodShifts, assignmentById),
        otCount: prevOtCount,
      },
      activeEmployees.length,
    );
  }, [
    isUserDashboardMode,
    coverageResult,
    currentPeriodShifts,
    prevPeriodShifts,
    assignmentById,
    focusAreas,
    assignments,
    coverageRequirements,
    publishedPrevPeriodDates,
    prevCoverageShifts,
    countedEmployees,
    activeEmployees.length,
    otAlerts.length,
    prevOtCount,
    shiftCategories,
    org.coverageRuleConfig,
    datedNeeds,
  ]);

  // Open shifts compare the current schedule directly against coverage requirements.
  const openShifts = useMemo(() => {
    const pendingCoverageGapVolunteerRequests = shiftRequests.requests.filter(
      (request) =>
        request.type === "pickup" &&
        request.status === "pending_approval" &&
        request.targetEmpId == null &&
        request.parentRequestId == null,
    );

    return computeOpenShifts(
      focusAreas,
      assignments,
      coverageRequirements,
      publishedPeriodDates,
      countedEmployees,
      currentCoverageShifts,
      assignmentById,
      assignmentNameMap,
      shiftCategories,
      org.coverageRuleConfig,
      {
        now: currentTime,
        timeZone: org.timezone ?? null,
        datedNeeds,
      },
    ).flatMap((openShift) => {
      const openShiftDate = formatDateKey(openShift.date);
      const matchingRequestIds = new Set<string>();

      for (const request of pendingCoverageGapVolunteerRequests) {
        if (request.requesterShiftDate !== openShiftDate) {
          continue;
        }
        if (request.requesterFocusAreaId !== openShift.focusAreaId) {
          continue;
        }

        if (
          request.requesterAssignmentDefinitionIds.some((assignmentId) =>
            openShift.eligibleAssignmentDefinitionIds.includes(assignmentId),
          )
        ) {
          matchingRequestIds.add(request.id);
        }
      }

      const remainingNeeded = openShift.needed - matchingRequestIds.size;

      return remainingNeeded > 0 ? [{ ...openShift, needed: remainingNeeded }] : [];
    });
  }, [
    datedNeeds,
    focusAreas,
    assignments,
    coverageRequirements,
    publishedPeriodDates,
    countedEmployees,
    currentCoverageShifts,
    assignmentById,
    assignmentNameMap,
    shiftCategories,
    currentTime,
    org.coverageRuleConfig,
    org.timezone,
    shiftRequests.requests,
  ]);

  // ─── Draft counts ──────────────────────────────────────
  const { draftNewCount, draftModifiedCount, draftDeletedCount } = useMemo(() => {
    let newCount = 0;
    let modifiedCount = 0;
    let deletedCount = 0;
    for (const key of Object.keys(currentPeriodShifts)) {
      const shift = currentPeriodShifts[key];
      if (shift.isDraft) {
        if (shift.draftKind === "new") newCount++;
        else if (shift.draftKind === "modified") modifiedCount++;
        else if (shift.draftKind === "deleted") deletedCount++;
      }
    }
    return {
      draftNewCount: newCount,
      draftModifiedCount: modifiedCount,
      draftDeletedCount: deletedCount,
    };
  }, [currentPeriodShifts]);

  const isCoverageUnpublished = publishedWindowState === "unpublished";

  // ─── Render ─────────────────────────────────────────────
  // On a wide enough viewport the user dashboard becomes a fixed two-pane
  // layout: the page itself never scrolls, and each pane scrolls on its own.
  const frame = dashboardFrameStyles(isMobile, isTablet);
  const userLockLayout = frame.locked;
  const contentStyle = frame.content;

  if (shiftsLoading) {
    return (
      <div style={frame.page}>
        <div style={contentStyle}>
          <DashboardLoading isMobile={isMobile} isTablet={isTablet} />
        </div>
      </div>
    );
  }

  if (scheduleFailed) {
    return (
      <div style={frame.page}>
        <div style={contentStyle}>
          <EmptyState
            heading="Couldn't load your schedule"
            description="Check your connection and try again."
            action={
              <Button
                type="button"
                className="dg-btn dg-btn-secondary"
                onClick={() =>
                  // Added open shifts can be the read that failed, and sit beside the dashboard's own key.
                  void queryClient.refetchQueries({
                    queryKey: queryKeys.shifts.all(orgId),
                    type: "active",
                  })
                }
              >
                Try again
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  // ─── Shared props for role-specific dashboards ─────────
  // Impersonation keeps the gridmaster's identity under the target's
  // permissions, so a personal greeting would name the wrong person. The
  // banner above says whose view this is.
  const greetingName = permissions.isImpersonating
    ? null
    : currentEmployee?.firstName?.trim() || authUser?.email?.split("@")[0] || null;
  const contentProps = {
    org,
    focusAreas,
    assignments,
    shiftCategories,
    jobs,
    coverageRequirements,
    hasCoverageRequirements,
    assignmentLabelMap,
    assignmentNameMap,
    assignmentById,
    publishedAssignmentIdByPair,
    employees,
    activeEmployees,
    permissions,
    viewMode,
    periodDates,
    periodStart,
    periodEnd,
    periodLabel,
    prevPeriodLabel,
    currentPeriodShifts,
    allShifts,
    recentPublishedChanges,
    publishedDateRanges,
    periodStats,
    sectionCoverage,
    openShifts,
    otAlerts,
    currentHours,
    viewerHours,
    jobRankById,
    prevHours,
    publishedWindowState,
    overtimeThreshold,
    shiftRequests,
    currentEmpId,
    currentEmployee,
    publishHistory,
    draftNewCount,
    draftModifiedCount,
    draftDeletedCount,
    absenceTypeById,
    scheduleNotes,
    indicatorTypes,
    isMobile,
    isTablet,
    onPrevPeriod: handlePrev,
    onNextPeriod: handleNext,
    onThisPeriod: handleToday,
    onViewModeChange: handleViewModeChange,
    greetingName,
  };

  // One Home for every role: managers see their team beside their own week
  // (owner, 2026-12-01, item 61d).
  // What waits on a manager opens the Home; the rest of the team follows
  // their own week (owner, 2026-12-06).
  const teamRole = dashboardRoleVariant === "user" ? null : dashboardRoleVariant;
  const teamSections = teamRole ? (
    <TeamSections {...contentProps} role={teamRole} part="rest" />
  ) : null;
  const teamNeedsYou = teamRole ? (
    <TeamSections {...contentProps} role={teamRole} part="needs-you" />
  ) : null;
  const teamFigure = teamRole
    ? describeHomeTeamFigure({
        counts: isCoverageUnpublished ? null : coverageCounts(sectionCoverage),
        shortAhead: openShifts.reduce((sum, shift) => sum + shift.needed, 0),
        hasRequirements: hasCoverageRequirements,
        canManageCoverage: permissions.canManageCoverageRequirements,
      })
    : null;

  return (
    <div style={frame.page}>
      <ProgressBar loading={pendingPeriod != null} />
      {/* The Home's card carries the period controls (items 61a, 61d). */}

      {/* Content */}
      <div data-tour="dashboard-cards" style={contentStyle}>
        {/* Onboarding checklist — shown until all setup steps are complete */}
        {!isUserDashboardMode &&
          hasAdminCapability &&
          (() => {
            const setupSteps = [
              {
                done: focusAreas.length > 0,
                label: `Configure ${org.focusAreaLabel || "schedule areas"}`,
                href: "/settings?section=staff-departments",
              },
              {
                done: departments.length > 0,
                label: "Add departments",
                href: "/settings?section=staff-departments",
              },
              {
                done: orgRoles.length > 0,
                label: `Add ${org.roleLabel || "roles"}`,
                href: "/settings?section=staff-roles",
              },
              {
                done: certifications.length > 0,
                label: `Add ${org.certificationLabel || "certifications"}`,
                href: "/settings?section=staff-certifications",
              },
              {
                done: assignments.length > 0,
                label: "Add shifts and jobs",
                href: "/settings?section=schedule-jobs",
              },
              {
                done: employees.length > 0,
                label: "Add employees",
                href: "/people",
              },
              {
                done: employees.length > 0 && assignments.length > 0,
                label: "Create your first schedule",
                href: "/schedule",
              },
            ];
            const allDone = setupSteps.every((s) => s.done);
            if (allDone) return null;
            return <DashboardChecklist steps={setupSteps} />;
          })()}

        {/* Users see a "setup in progress" message if no employee record */}
        {employees.length === 0 && !isUserDashboardMode && !hasAdminCapability && (
          <EmptyState
            heading="Your organization is being set up"
            description="Your schedule shows here once setup is finished."
          />
        )}

        {/* ─── Role-specific dashboard content ─────────────── */}
        <UserDashboard
          {...contentProps}
          needsYou={teamNeedsYou}
          team={teamSections}
          teamFigure={teamFigure}
        />
        <PageTour
          orgId={org.id}
          tours={{
            "home-tour": () =>
              homeTourSteps({
                canApprove: permissions.canApproveShiftRequests,
                approvalRequired: org.requestsNeedApproval !== false,
              }),
          }}
        />
      </div>
    </div>
  );
}
