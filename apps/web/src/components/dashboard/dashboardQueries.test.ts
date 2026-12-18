import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccountPermissionsResponse } from "@/features/account/client";
import type { OrganizationBootstrap } from "@/features/organization/client";
import { buildPerms } from "@/features/permissions";
import { queryKeys } from "@/lib/query-keys";

import { fetchDayStaffingNeeds, fetchShifts } from "@/features/schedule/client";

import { dashboardWindows, loadDashboardPeriod, primeDashboardQueries } from "./dashboardQueries";

vi.mock("@/features/schedule/client", () => ({
  fetchShifts: vi.fn(async () => ({})),
  fetchPublishedDateRanges: vi.fn(async () => []),
  fetchPublishHistory: vi.fn(async () => []),
  fetchRecentPublishHistory: vi.fn(async () => []),
  fetchShiftRequests: vi.fn(async () => []),
  fetchScheduleNotes: vi.fn(async () => []),
  fetchDayStaffingNeeds: vi.fn(async () => []),
}));
vi.mock("@/features/organization/client", () => ({
  fetchOrganizationInvitations: vi.fn(async () => []),
}));

const ORG_ID = "org-1";
// A Wednesday: the default week runs Sunday 2026-10-11 to Saturday 2026-10-17.
const NOW = new Date(2026, 9, 14, 9, 30);

function bootstrap(overrides: Partial<OrganizationBootstrap> = {}): OrganizationBootstrap {
  return {
    org: { id: ORG_ID, name: "Calm Haven", shiftDisplayMode: "code" },
    isGridmaster: false,
    entryGate: { onboardingCompleted: true, adminOnboardingCompleted: true, billingLocked: false },
    activeEmployeeCount: 3,
    focusAreas: [],
    allAssignmentDefinitions: [],
    allAbsenceTypes: [{ id: 5, label: "VAC", name: "Vacation" }],
    shiftCategories: [],
    jobs: [],
    ...overrides,
  } as unknown as OrganizationBootstrap;
}

function access(
  role: "user" | "admin" | "super_admin",
  overrides: Partial<AccountPermissionsResponse> = {},
): AccountPermissionsResponse {
  return {
    permissions: {
      ...buildPerms(role, ORG_ID, false),
      canEditShifts: role !== "user",
      canViewDashboardAnalytics: role !== "user",
      canManageEmployees: role !== "user",
    },
    isOnSchedule: true,
    isManagementUser: false,
    ...overrides,
  };
}

function primedKeys(queryClient: QueryClient): unknown[][] {
  return queryClient
    .getQueryCache()
    .getAll()
    .map((query) => [...query.queryKey]);
}

describe("dashboardWindows", () => {
  const periodStart = new Date(2026, 9, 11);

  it("loads the previous week through this one for an admin", () => {
    expect(
      dashboardWindows({
        todayKey: "2026-10-14",
        isUserDashboardMode: false,
        periodStart,
        periodDays: 7,
      }),
    ).toEqual({
      schedule: [{ start: "2026-10-04", end: "2026-10-17" }],
      period: { start: "2026-10-11", end: "2026-10-17" },
      publishedRanges: { start: "2026-10-04", end: "2026-10-17" },
      recentChanges: [{ start: "2026-10-11", end: "2026-10-17" }],
    });
  });

  it("reaches three weeks past today on the user dashboard for the next shift", () => {
    const windows = dashboardWindows({
      todayKey: "2026-10-14",
      isUserDashboardMode: true,
      periodStart,
      periodDays: 7,
    });
    expect(windows.schedule).toEqual([{ start: "2026-10-04", end: "2026-11-04" }]);
    expect(windows.recentChanges).toEqual([{ start: "2026-10-11", end: "2026-11-04" }]);
    expect(windows.period).toEqual({ start: "2026-10-11", end: "2026-10-17" });
  });

  it("loads a period far from today apart from today's lookahead", () => {
    const windows = dashboardWindows({
      todayKey: "2026-12-03",
      isUserDashboardMode: true,
      periodStart: new Date(2027, 11, 1),
      periodDays: 31,
    });
    expect(windows.schedule).toEqual([
      // Through Saturday, Jan 1: the last week's overtime counts its whole week.
      { start: "2027-10-31", end: "2028-01-01" },
      { start: "2026-12-03", end: "2026-12-24" },
    ]);
    expect(windows.recentChanges).toEqual([
      { start: "2027-12-01", end: "2027-12-31" },
      { start: "2026-12-03", end: "2026-12-24" },
    ]);
  });
});

describe("primeDashboardQueries", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  afterEach(() => {
    queryClient.clear();
    vi.clearAllMocks();
  });

  it("starts an admin's default week under editor keys, with history, and never invitations", () => {
    primeDashboardQueries(queryClient, {
      bootstrap: bootstrap(),
      access: access("admin"),
      userViewActive: false,
      now: NOW,
    });

    const keys = primedKeys(queryClient);
    const cells = keys.find((key) => key.includes("cells"));
    expect(cells?.slice(0, 7)).toEqual([
      ...queryKeys.shifts.all(ORG_ID),
      "dashboard",
      "cells",
      "2026-10-04",
      "2026-10-17",
      "editor",
    ]);
    expect(String(cells?.[7])).toContain('[5,"VAC"]');
    expect(keys).toContainEqual([
      ...queryKeys.org.publishHistory(ORG_ID),
      "dashboard",
      "2026-10-11",
      "2026-10-17",
    ]);
    expect(keys).not.toContainEqual([...queryKeys.org.invitations(ORG_ID)]);
    expect(keys).toContainEqual([
      ...queryKeys.shifts.all(ORG_ID),
      "scheduleNotes",
      "2026-10-04",
      "2026-10-17",
    ]);
    expect(keys).toContainEqual([
      ...queryKeys.shiftRequests.all(ORG_ID),
      "2026-10-11",
      "2026-10-17",
      "all",
      "[]",
    ]);
  });

  it("keeps a staff member's cells under a viewer key and skips admin-only reads", () => {
    primeDashboardQueries(queryClient, {
      bootstrap: bootstrap(),
      access: access("user"),
      userViewActive: false,
      now: NOW,
    });

    const keys = primedKeys(queryClient);
    const cells = keys.find((key) => key.includes("cells"));
    expect(cells?.slice(3, 7)).toEqual(["cells", "2026-10-04", "2026-11-04", "viewer"]);
    expect(keys.some((key) => key.includes("publishHistory"))).toBe(false);
    expect(keys).not.toContainEqual([...queryKeys.org.invitations(ORG_ID)]);
  });

  it.each([
    [
      "an organization still onboarding",
      {
        bootstrap: bootstrap({
          entryGate: {
            onboardingCompleted: false,
            adminOnboardingCompleted: true,
            billingLocked: false,
          },
        }),
      },
    ],
    [
      "a locked organization",
      {
        bootstrap: bootstrap({
          entryGate: {
            onboardingCompleted: true,
            adminOnboardingCompleted: true,
            billingLocked: true,
          },
        }),
      },
    ],
    ["no organization", { bootstrap: bootstrap({ org: null }) }],
    [
      "a management-only account sent to the schedule",
      { access: access("user", { isManagementUser: true, isOnSchedule: false }) },
    ],
    ["an admin previewing as a user", { userViewActive: true }],
  ])("asks for nothing for %s", (_label, overrides) => {
    primeDashboardQueries(queryClient, {
      bootstrap: bootstrap(),
      access: access("admin"),
      userViewActive: false,
      now: NOW,
      ...overrides,
    });

    expect(primedKeys(queryClient)).toEqual([]);
  });
});

describe("loadDashboardPeriod", () => {
  let queryClient: QueryClient;
  const input = (canReadPublishHistory: boolean, readsStaffingNeeds = false) => ({
    orgId: ORG_ID,
    isScheduler: false,
    canReadPublishHistory,
    readsStaffingNeeds,
    assignmentLabelMap: new Map<number, string>(),
    absenceTypeMap: new Map<number, string>(),
    labelsKey: "|",
    windows: dashboardWindows({
      todayKey: "2026-10-14",
      isUserDashboardMode: true,
      periodStart: new Date(2026, 9, 18),
      periodDays: 14,
    }),
  });

  beforeEach(() => {
    // The app's own freshness window (QueryProvider).
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
  });

  afterEach(() => {
    queryClient.clear();
    vi.clearAllMocks();
  });

  it("loads every query the Home reads for the period", async () => {
    await loadDashboardPeriod(queryClient, input(true));

    const keys = primedKeys(queryClient);
    expect(keys.find((key) => key.includes("cells"))?.slice(4, 6)).toEqual([
      "2026-10-04",
      "2026-11-04",
    ]);
    expect(keys).toContainEqual([
      ...queryKeys.shiftRequests.all(ORG_ID),
      "2026-10-18",
      "2026-10-31",
      "all",
      "[]",
    ]);
    expect(keys.some((key) => key.includes("publishHistory"))).toBe(true);
    expect(keys.some((key) => key.includes("publishedRanges"))).toBe(true);
    expect(keys.some((key) => key.includes("recentChanges"))).toBe(true);
    expect(keys.some((key) => key.includes("scheduleNotes"))).toBe(true);
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .every((query) => query.state.data !== undefined),
    ).toBe(true);
  });

  it("loads the open shifts added from Day with a manager's period, so Short switches with it", async () => {
    await loadDashboardPeriod(queryClient, input(false, true));
    expect(fetchDayStaffingNeeds).toHaveBeenCalledWith(ORG_ID, "2026-10-04", "2026-10-31");
    expect(primedKeys(queryClient)).toContainEqual(
      queryKeys.shifts.needs(ORG_ID, "2026-10-04", "2026-10-31", false),
    );

    queryClient.clear();
    vi.mocked(fetchDayStaffingNeeds).mockClear();
    await loadDashboardPeriod(queryClient, input(false));
    expect(fetchDayStaffingNeeds).not.toHaveBeenCalled();
  });

  it("reuses a period already loaded and settles when a request fails", async () => {
    await loadDashboardPeriod(queryClient, input(false));
    expect(fetchShifts).toHaveBeenCalledTimes(1);
    await loadDashboardPeriod(queryClient, input(false));
    expect(fetchShifts).toHaveBeenCalledTimes(1);

    queryClient.clear();
    vi.mocked(fetchShifts).mockRejectedValueOnce(new Error("offline"));
    await expect(loadDashboardPeriod(queryClient, input(false))).resolves.toBeUndefined();
  });
});
