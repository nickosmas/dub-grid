import { queryOptions, type QueryClient } from "@tanstack/react-query";

import type { AccountPermissionsResponse } from "@/features/account/client";
import type { OrganizationBootstrap } from "@/features/organization/client";
import type { Permissions } from "@/features/permissions/client";
import {
  fetchDayStaffingNeeds,
  fetchPublishHistory,
  fetchPublishedDateRanges,
  fetchRecentPublishHistory,
  fetchShiftRequests,
  fetchShifts,
} from "@/features/schedule/client";
import { buildAbsenceTypeLabelMap } from "@/hooks/useOrganizationData";
import { serializeLabelMap, shiftRequestsQueryKey } from "@/hooks/useShiftRequests";
import { buildAssignableShiftDisplayMap } from "@/lib/assignable-shifts";
import { queryKeys } from "@/lib/query-keys";
import { getScheduleStartForSpan } from "@/lib/schedule-view";
import { addDays, formatDateKey } from "@/lib/utils";
import type { PublishChange, PublishHistoryEntryWithName, ShiftMap } from "@/types";
import { mergeCellPublishChanges } from "@/lib/shift-change-web";

import { dashboardScheduleNotesQueryOptions } from "./useDashboardScheduleNotes";

/**
 * On the user dashboard the hero highlights your current or next shift, which
 * may fall outside the period being browsed, so always load this many days
 * forward from today.
 */
export const HERO_LOOKAHEAD_DAYS = 21;

/**
 * Two windows further apart than this load separately rather than as one span:
 * a span from today to a period a year away exceeds what the schedule API
 * serves, and fetches every day between.
 */
export const JOINED_WINDOW_MAX_DAYS = 120;

export interface DateWindow {
  start: string;
  end: string;
}

export interface DashboardWindows {
  /** Shifts and schedule notes: the previous period through this one, plus the hero lookahead. */
  schedule: DateWindow[];
  /** The browsed period: requests and publish history. */
  period: DateWindow;
  /** The previous period's start to this one's end, so both coverage figures filter alike. */
  publishedRanges: DateWindow;
  /** The browsed period, plus on the user dashboard today through the hero lookahead. */
  recentChanges: DateWindow[];
}

function daysBetween(start: string, end: string): number {
  return Math.round(
    (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000,
  );
}

/** One span covering both windows when they sit close together, else each on its own. */
export function joinDateWindows(a: DateWindow, b: DateWindow | null): DateWindow[] {
  if (!b) return [a];
  const start = a.start < b.start ? a.start : b.start;
  const end = a.end > b.end ? a.end : b.end;
  return daysBetween(start, end) <= JOINED_WINDOW_MAX_DAYS ? [{ start, end }] : [a, b];
}

export function dashboardWindows(input: {
  todayKey: string;
  isUserDashboardMode: boolean;
  periodStart: Date;
  periodDays: number;
}): DashboardWindows {
  const { todayKey, isUserDashboardMode, periodStart, periodDays } = input;
  const periodEnd = addDays(periodStart, periodDays - 1);
  const prevPeriodStart = addDays(periodStart, -periodDays);
  const today = new Date(`${todayKey}T00:00:00`);
  const lookahead = isUserDashboardMode
    ? { start: todayKey, end: formatDateKey(addDays(today, HERO_LOOKAHEAD_DAYS)) }
    : null;
  const period = { start: formatDateKey(periodStart), end: formatDateKey(periodEnd) };
  // Through the Saturday of the period's last week, for weekly overtime.
  const lastWeekEnd = addDays(periodEnd, 6 - periodEnd.getDay());
  return {
    schedule: joinDateWindows(
      { start: formatDateKey(prevPeriodStart), end: formatDateKey(lastWeekEnd) },
      lookahead,
    ),
    period,
    publishedRanges: { start: formatDateKey(prevPeriodStart), end: period.end },
    recentChanges: joinDateWindows(period, lookahead),
  };
}

/** The week the dashboard opens on. */
export function dashboardDefaultPeriodStart(today: Date): Date {
  return getScheduleStartForSpan({ date: today, span: 1, payPeriodStartDate: null });
}

/** Who the schedule API answers with drafts; drafts are never cached under a viewer's key. */
export function isDashboardScheduler(permissions: Pick<Permissions, "level" | "canEditShifts">) {
  return permissions.level >= 2 || permissions.canEditShifts;
}

export function dashboardLabelsKey(
  assignmentLabelMap: Map<number, string>,
  absenceTypeMap: Map<number, string>,
): string {
  return `${serializeLabelMap(assignmentLabelMap)}|${serializeLabelMap(absenceTypeMap)}`;
}

export function dashboardKey(orgId: string) {
  return [...queryKeys.shifts.all(orgId), "dashboard"] as const;
}

/**
 * The schedule API renders labels into each cell and withholds drafts from
 * anyone who cannot edit shifts, so both belong in the key. Under the
 * organization's shifts so the realtime schedule invalidation refreshes it.
 */
export function dashboardShiftsQueryOptions(input: {
  orgId: string;
  isScheduler: boolean;
  window: DateWindow;
  assignmentLabelMap: Map<number, string>;
  absenceTypeMap: Map<number, string>;
  labelsKey: string;
}) {
  const { orgId, isScheduler, window, assignmentLabelMap, absenceTypeMap, labelsKey } = input;
  return queryOptions<ShiftMap>({
    queryKey: [
      ...dashboardKey(orgId),
      "cells",
      window.start,
      window.end,
      isScheduler ? "editor" : "viewer",
      labelsKey,
    ],
    queryFn: () =>
      fetchShifts(orgId, isScheduler, assignmentLabelMap, absenceTypeMap, window.start, window.end),
  });
}

/** The windows' shifts as one map; a far period and today's lookahead load apart. */
export function combineShiftMaps(
  results: readonly { data?: ShiftMap; isPending: boolean; isError: boolean }[],
) {
  const isPending = results.some((result) => result.isPending);
  const hasFailed = results.some((result) => result.isError && result.data === undefined);
  if (results.length === 1) return { data: results[0].data, isPending, hasFailed };
  const loaded = results.filter((result) => result.data);
  if (loaded.length === 0) return { data: undefined, isPending, hasFailed };
  const data: ShiftMap = Object.assign({}, ...loaded.map((result) => result.data));
  return { data, isPending, hasFailed };
}

type PublishedRange = Awaited<ReturnType<typeof fetchPublishedDateRanges>>[number];

/**
 * Open shifts added from Day, as published, which the Short card and coverage
 * count beside the requirements. Under the schedule's own key, so the
 * schedule's invalidation refreshes it.
 */
export function dashboardStaffingNeedsQueryOptions(orgId: string, window: DateWindow) {
  return queryOptions({
    queryKey: queryKeys.shifts.needs(orgId, window.start, window.end, false),
    queryFn: () => fetchDayStaffingNeeds(orgId, window.start, window.end),
  });
}

export function dashboardPublishedRangesQueryOptions(orgId: string, window: DateWindow) {
  return queryOptions<PublishedRange[]>({
    queryKey: [...dashboardKey(orgId), "publishedRanges", window.start, window.end],
    queryFn: () => fetchPublishedDateRanges(orgId, window.start, window.end),
  });
}

/**
 * Publishes overlapping the period, for the admin Activity Feed and publish
 * banner. Only asked for by viewers the route lets read it.
 */
export function dashboardPublishHistoryQueryOptions(orgId: string, window: DateWindow) {
  return queryOptions<PublishHistoryEntryWithName[]>({
    queryKey: [...queryKeys.org.publishHistory(orgId), "dashboard", window.start, window.end],
    queryFn: () =>
      fetchPublishHistory(orgId, 100, 0, { startDate: window.start, endDate: window.end }).catch(
        () => [],
      ),
  });
}

/**
 * One published change per cell, compared with the cell before its first
 * publish in the window: staff are assumed to have seen nothing in between.
 */
export function dashboardRecentChangesQueryOptions(
  orgId: string,
  window: DateWindow,
  isScheduler: boolean,
) {
  return queryOptions<Map<string, PublishChange>>({
    queryKey: [
      ...dashboardKey(orgId),
      "recentChanges",
      window.start,
      window.end,
      isScheduler ? "editor" : "viewer",
    ],
    queryFn: async () => {
      const entries = await fetchRecentPublishHistory(orgId, null, true, {
        startDate: window.start,
        endDate: window.end,
      }).catch(() => []);
      const byCell = new Map<string, PublishChange[]>();
      for (let entryIndex = entries.length - 1; entryIndex >= 0; entryIndex -= 1) {
        for (const change of entries[entryIndex].changes) {
          const key = `${change.empId}_${change.date}`;
          const list = byCell.get(key);
          if (list) list.push(change);
          else byCell.set(key, [change]);
        }
      }
      const changes = new Map<string, PublishChange>();
      for (const [key, cellChanges] of byCell) {
        const merged = mergeCellPublishChanges(cellChanges);
        if (merged) changes.set(key, merged);
      }
      return changes;
    },
  });
}

/**
 * The period's requests in every status, as the dashboard's useShiftRequests
 * asks for them, so a prefetch and the hook share one cache entry.
 */
export function dashboardShiftRequestsQueryOptions(
  orgId: string,
  window: DateWindow,
  assignmentLabelMap: Map<number, string>,
) {
  return {
    queryKey: shiftRequestsQueryKey(
      orgId,
      window.start,
      window.end,
      true,
      serializeLabelMap(assignmentLabelMap),
    ),
    queryFn: () =>
      fetchShiftRequests(orgId, assignmentLabelMap, {
        startDate: window.start,
        endDate: window.end,
      }),
    staleTime: 15_000,
  };
}

export interface DashboardPeriodQueryInput {
  orgId: string;
  isScheduler: boolean;
  canReadPublishHistory: boolean;
  /** A manager's Home counts open shifts added from Day; a staff Home doesn't read them. */
  readsStaffingNeeds: boolean;
  windows: DashboardWindows;
  assignmentLabelMap: Map<number, string>;
  absenceTypeMap: Map<number, string>;
  labelsKey: string;
}

/**
 * Everything the Home reads for one period. Resolves once each is in the
 * cache (a failure counts as settled), so the Home can switch periods without a blank
 * page in between.
 */
export async function loadDashboardPeriod(
  queryClient: QueryClient,
  input: DashboardPeriodQueryInput,
): Promise<void> {
  const { orgId, isScheduler, windows, assignmentLabelMap, absenceTypeMap, labelsKey } = input;
  // A period already cached shows at once and refreshes behind the scenes.
  const stale = { revalidateIfStale: true } as const;
  await Promise.allSettled([
    ...windows.schedule.map((window) =>
      queryClient.ensureQueryData({
        ...dashboardShiftsQueryOptions({
          orgId,
          isScheduler,
          window,
          assignmentLabelMap,
          absenceTypeMap,
          labelsKey,
        }),
        ...stale,
      }),
    ),
    queryClient.ensureQueryData({
      ...dashboardPublishedRangesQueryOptions(orgId, windows.publishedRanges),
      ...stale,
    }),
    ...windows.schedule.map((window) =>
      queryClient.ensureQueryData({
        ...dashboardScheduleNotesQueryOptions(orgId, window),
        ...stale,
      }),
    ),
    ...windows.recentChanges.map((window) =>
      queryClient.ensureQueryData({
        ...dashboardRecentChangesQueryOptions(orgId, window, isScheduler),
        ...stale,
      }),
    ),
    queryClient.ensureQueryData({
      ...dashboardShiftRequestsQueryOptions(orgId, windows.period, assignmentLabelMap),
      ...stale,
    }),
    input.readsStaffingNeeds
      ? queryClient.ensureQueryData({
          ...dashboardStaffingNeedsQueryOptions(orgId, windows.publishedRanges),
          ...stale,
        })
      : null,
    input.canReadPublishHistory
      ? queryClient.ensureQueryData({
          ...dashboardPublishHistoryQueryOptions(orgId, windows.period),
          ...stale,
        })
      : null,
  ]);
}

/**
 * Starts the dashboard's default week from the sign-in's bootstrap and
 * permissions, under the keys DashboardView reads, so the first screen does
 * not wait for the view to mount before asking. Anyone the dashboard will not
 * open for (onboarding, a locked organization, a management-only account, an
 * admin previewing as a user) is left alone; a key that does not match what
 * the view later computes is only an unused request.
 */
export function primeDashboardQueries(
  queryClient: QueryClient,
  input: {
    bootstrap: OrganizationBootstrap;
    access: AccountPermissionsResponse;
    userViewActive: boolean;
    now: Date;
  },
): void {
  const { bootstrap, access, userViewActive, now } = input;
  const org = bootstrap.org;
  const { permissions } = access;
  if (!org || bootstrap.isGridmaster || userViewActive) return;
  const gate = bootstrap.entryGate;
  if (!gate.onboardingCompleted || !gate.adminOnboardingCompleted || gate.billingLocked) return;
  if (permissions.role === "user" && access.isManagementUser && !access.isOnSchedule) return;

  const orgId = org.id;
  const isUserDashboardMode = permissions.level < 2;
  const isScheduler = isDashboardScheduler(permissions);
  const windows = dashboardWindows({
    todayKey: formatDateKey(now),
    isUserDashboardMode,
    periodStart: dashboardDefaultPeriodStart(now),
    periodDays: 7,
  });
  const assignmentLabelMap = buildAssignableShiftDisplayMap({
    assignments: bootstrap.allAssignmentDefinitions ?? [],
    shiftCategories: bootstrap.shiftCategories ?? [],
    jobs: bootstrap.jobs ?? [],
    focusAreas: bootstrap.focusAreas ?? [],
    shiftDisplayMode: org.shiftDisplayMode ?? "code",
  });
  const absenceTypeMap = buildAbsenceTypeLabelMap(
    bootstrap.allAbsenceTypes ?? [],
    org.shiftDisplayMode,
  );

  for (const window of windows.schedule) {
    void queryClient.prefetchQuery(
      dashboardShiftsQueryOptions({
        orgId,
        isScheduler,
        window,
        assignmentLabelMap,
        absenceTypeMap,
        labelsKey: dashboardLabelsKey(assignmentLabelMap, absenceTypeMap),
      }),
    );
    void queryClient.prefetchQuery(dashboardScheduleNotesQueryOptions(orgId, window));
  }
  void queryClient.prefetchQuery(
    dashboardPublishedRangesQueryOptions(orgId, windows.publishedRanges),
  );
  for (const window of windows.recentChanges) {
    void queryClient.prefetchQuery(dashboardRecentChangesQueryOptions(orgId, window, isScheduler));
  }
  void queryClient.prefetchQuery(
    dashboardShiftRequestsQueryOptions(orgId, windows.period, assignmentLabelMap),
  );
  if (isUserDashboardMode) return;
  if (permissions.canViewDashboardAnalytics) {
    void queryClient.prefetchQuery(dashboardPublishHistoryQueryOptions(orgId, windows.period));
  }
}
