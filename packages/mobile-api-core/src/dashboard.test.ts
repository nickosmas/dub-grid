import { describe, expect, it, vi } from "vitest";
import type { MobileOpenShift, MobileShiftRequest } from "@dubgrid/contracts";
import {
  computeCoverageCategorySnapshots,
  summarizeCoverageByFocusArea,
  summarizeCoverageTotals,
  type CoverageByFocusAreaEntry,
} from "@dubgrid/schedule-core";
import { MobileApiAuthorizationError } from "./read";
import {
  buildActivityFeed,
  buildCoverageSectionsResponse,
  buildHeroSummary,
  classifyDashboardDraftChange,
  computeStaffHoursForPeriod,
  computeTeamHoursForRange,
  findLastPublished,
  loadMobileDashboardPayload,
  summarizeDashboardDraftComparisons,
  summarizeDashboardDraftChanges,
  type DashboardPublishHistoryRow,
  type DashboardScheduleCellRow,
  type DashboardShiftCategoryRow,
  type MobileCoverageSummary,
  type MobileDashboardViewerPermissions,
} from "./dashboard";

const NO_DASHBOARD_PERMISSIONS: MobileDashboardViewerPermissions = {
  canEditShifts: false,
  canApproveShiftRequests: false,
  canManageEmployees: false,
  canViewDashboardAnalytics: false,
};

const ALL_DASHBOARD_PERMISSIONS: MobileDashboardViewerPermissions = {
  canEditShifts: true,
  canApproveShiftRequests: true,
  canManageEmployees: true,
  canViewDashboardAnalytics: true,
};

function viewerPermissions(
  overrides: Partial<MobileDashboardViewerPermissions> = {},
): MobileDashboardViewerPermissions {
  return { ...NO_DASHBOARD_PERMISSIONS, ...overrides };
}

describe("summarizeDashboardDraftChanges", () => {
  it("keeps zero distinct from redaction when an editor has no draft changes", () => {
    expect(summarizeDashboardDraftChanges([], true)).toEqual({
      newCount: 0,
      modifiedCount: 0,
      deletedCount: 0,
      total: 0,
    });
  });

  it("counts each web draft classification", () => {
    expect(
      summarizeDashboardDraftChanges(["new", "modified", "modified", "deleted"], true),
    ).toEqual({
      newCount: 1,
      modifiedCount: 2,
      deletedCount: 1,
      total: 4,
    });
  });

  it("redacts draft information when the member cannot edit the schedule", () => {
    expect(summarizeDashboardDraftChanges(["new"], false)).toBeNull();
  });
});

describe("dashboard draft comparison semantics", () => {
  const workedState = {
    kind: "worked" as const,
    absenceTypeId: null,
    customStartTime: null,
    customEndTime: null,
    seriesId: null,
    fromRecurring: false,
    segments: [{ shiftId: 1, jobId: 2, position: 0, isMentored: false }],
  };

  it("matches web's new, modified, and deleted classifications", () => {
    expect(
      classifyDashboardDraftChange({
        draftState: workedState,
        draftDeleted: false,
        publishedState: null,
      }),
    ).toBe("new");
    expect(
      classifyDashboardDraftChange({
        draftState: { ...workedState, customEndTime: "15:00" },
        draftDeleted: false,
        publishedState: workedState,
      }),
    ).toBe("modified");
    expect(
      classifyDashboardDraftChange({
        draftState: null,
        draftDeleted: true,
        publishedState: workedState,
      }),
    ).toBe("deleted");
  });

  it("does not count an unchanged draft or a deletion without a published cell", () => {
    expect(
      summarizeDashboardDraftComparisons(
        [
          { draftState: workedState, draftDeleted: false, publishedState: workedState },
          { draftState: null, draftDeleted: true, publishedState: null },
        ],
        true,
      ),
    ).toEqual({ newCount: 0, modifiedCount: 0, deletedCount: 0, total: 0 });
  });
});

function makeOpenShift(overrides: Partial<MobileOpenShift> = {}): MobileOpenShift {
  return {
    id: "shift-1",
    date: "2026-05-11",
    focusAreaId: 1,
    focusAreaName: "ICU",
    needed: 1,
    urgency: null,
    state: {
      kind: "worked",
      segments: [],
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId: null,
      fromRecurring: false,
    },
    presentation: { label: "D", segments: [] } as unknown as MobileOpenShift["presentation"],
    canVolunteer: true,
    volunteerBlockReason: null,
    ...overrides,
  };
}

function makeCoverageSummary(
  overrides: Partial<MobileCoverageSummary> = {},
): MobileCoverageSummary {
  return {
    openShifts: [],
    totals: { totalRequired: 0, totalFilled: 0, pct: 100, openSlots: 0 },
    byFocusArea: [],
    hasCoverageRequirements: false,
    publishedWindow: "published",
    scheduleRows: [],
    ...overrides,
  };
}

describe("buildCoverageSectionsResponse", () => {
  it("derives openSlots from filled/required, worst coverage first", () => {
    const byFocusArea: CoverageByFocusAreaEntry[] = [
      { focusAreaId: 1, focusAreaName: "ICU", requiredTotal: 4, filledTotal: 4, pct: 100 },
      { focusAreaId: 2, focusAreaName: "ER", requiredTotal: 6, filledTotal: 2, pct: 33 },
    ];

    expect(buildCoverageSectionsResponse(byFocusArea)).toEqual([
      {
        focusAreaId: 2,
        focusAreaName: "ER",
        requiredTotal: 6,
        filledTotal: 2,
        pct: 33,
        openSlots: 4,
        daily: [],
      },
      {
        focusAreaId: 1,
        focusAreaName: "ICU",
        requiredTotal: 4,
        filledTotal: 4,
        pct: 100,
        openSlots: 0,
        daily: [],
      },
    ]);
  });

  it("returns every section without truncating past a fixed count", () => {
    // Regression guard: this previously hard-capped at 10 sections
    // regardless of how many an org actually has, which the client's
    // "Show more" expansion could never reveal past.
    const byFocusArea: CoverageByFocusAreaEntry[] = Array.from({ length: 14 }, (_, i) => ({
      focusAreaId: i + 1,
      focusAreaName: `Section ${i + 1}`,
      requiredTotal: 2,
      filledTotal: 1,
      pct: 50,
    }));

    expect(buildCoverageSectionsResponse(byFocusArea)).toHaveLength(14);
  });

  it("carries each section's daily grid when the summary provides one", () => {
    const byFocusArea: CoverageByFocusAreaEntry[] = [
      { focusAreaId: 1, focusAreaName: "ICU", filledTotal: 3, requiredTotal: 6, pct: 50 },
    ];
    const daily = new Map([
      [
        1,
        [
          { dateKey: "2026-09-21", filledCount: 3, requiredCount: 3, status: "green" as const },
          { dateKey: "2026-09-22", filledCount: 0, requiredCount: 3, status: "red" as const },
        ],
      ],
    ]);

    expect(buildCoverageSectionsResponse(byFocusArea, daily)[0].daily).toEqual(daily.get(1));
    expect(buildCoverageSectionsResponse(byFocusArea)[0].daily).toEqual([]);
  });
});

describe("computeStaffHoursForPeriod", () => {
  const shiftCategoriesById = new Map<number, DashboardShiftCategoryRow>([
    [10, { id: 10, start_time: "07:00", end_time: "19:00", break_minutes: null }], // 12h shift
  ]);
  const focusAreaNameById = new Map<number, string>([[12, "ICU"]]);
  const range = { startDate: "2026-05-11", endDate: "2026-05-17" };

  function makeRow(overrides: Partial<DashboardScheduleCellRow> = {}): DashboardScheduleCellRow {
    return {
      emp_id: "emp-1",
      date: "2026-05-11",
      focus_area_id: 12,
      state: {
        kind: "worked",
        segments: [{ shiftId: 10, jobId: 0 }],
        customStartTime: null,
        customEndTime: null,
      },
      employees: { id: "emp-1", first_name: "Alex", last_name: "Rivera" },
      ...overrides,
    };
  }

  it("flags an employee who exceeds the weekly overtime threshold", () => {
    const rows = [
      makeRow({ date: "2026-05-11" }),
      makeRow({ date: "2026-05-12" }),
      makeRow({ date: "2026-05-13" }),
      makeRow({ date: "2026-05-14" }), // 4 x 12h = 48h this week
    ];

    const result = computeStaffHoursForPeriod(rows, shiftCategoriesById, focusAreaNameById, range);

    expect(result).toEqual([
      {
        employeeId: "emp-1",
        employeeName: "Alex Rivera",
        totalHours: 48,
        overtimeHours: 8,
        focusAreaId: 12,
        focusAreaName: "ICU",
      },
    ]);
  });

  it("counts the fall-back night's repeated hour toward overtime", () => {
    const nights = new Map<number, DashboardShiftCategoryRow>([
      [10, { id: 10, start_time: "19:00", end_time: "07:00", break_minutes: null }],
    ]);
    const week = { startDate: "2026-10-25", endDate: "2026-10-31" };
    const rows = ["2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31"].map((date) =>
      makeRow({ date }),
    );
    const hours = (timeZone: string | null) =>
      computeStaffHoursForPeriod(
        rows,
        nights,
        focusAreaNameById,
        week,
        undefined,
        undefined,
        undefined,
        timeZone,
      )[0];

    expect(hours("America/Los_Angeles")).toMatchObject({ totalHours: 49, overtimeHours: 9 });
    expect(hours(null)).toMatchObject({ totalHours: 48, overtimeHours: 8 });
  });

  it("omits employees who stay under the threshold", () => {
    const rows = [makeRow({ date: "2026-05-11" }), makeRow({ date: "2026-05-12" })]; // 24h

    expect(computeStaffHoursForPeriod(rows, shiftCategoriesById, focusAreaNameById, range)).toEqual(
      [],
    );
  });

  it("ignores absence and deleted cells", () => {
    const rows = [
      makeRow({
        date: "2026-05-11",
        state: { kind: "absence", segments: [], customStartTime: null, customEndTime: null },
      }),
    ];

    expect(computeStaffHoursForPeriod(rows, shiftCategoriesById, focusAreaNameById, range)).toEqual(
      [],
    );
  });

  it("uses a custom time override when present instead of the shift category default", () => {
    const rows = [
      makeRow({
        date: "2026-05-11",
        state: {
          kind: "worked",
          segments: [{ shiftId: 10, jobId: 0 }],
          customStartTime: "07:00",
          customEndTime: "15:00", // 8h, not the category's 12h
        },
      }),
      makeRow({ date: "2026-05-12" }), // 12h default
      makeRow({ date: "2026-05-13" }), // 12h default
      makeRow({ date: "2026-05-14" }), // 12h default -> 44h total this week
    ];

    const result = computeStaffHoursForPeriod(rows, shiftCategoriesById, focusAreaNameById, range);
    expect(result).toEqual([
      {
        employeeId: "emp-1",
        employeeName: "Alex Rivera",
        totalHours: 44,
        overtimeHours: 4,
        focusAreaId: 12,
        focusAreaName: "ICU",
      },
    ]);
  });

  it("deducts the shift category's break minutes, matching web's dashboard-stats.ts", () => {
    const categoriesWithBreak = new Map<number, DashboardShiftCategoryRow>([
      [10, { id: 10, start_time: "07:00", end_time: "19:00", break_minutes: 30 }], // 12h - 30m = 11.5h
    ]);
    const rows = [
      makeRow({ date: "2026-05-11" }),
      makeRow({ date: "2026-05-12" }),
      makeRow({ date: "2026-05-13" }),
      makeRow({ date: "2026-05-14" }), // 4 x 11.5h = 46h this week
    ];

    const result = computeStaffHoursForPeriod(rows, categoriesWithBreak, focusAreaNameById, range);

    expect(result).toEqual([
      {
        employeeId: "emp-1",
        employeeName: "Alex Rivera",
        totalHours: 46,
        overtimeHours: 6,
        focusAreaId: 12,
        focusAreaName: "ICU",
      },
    ]);
  });

  it("attributes an employee working across multiple focus areas to whichever they logged the most hours in", () => {
    const rows = [
      // 3 shifts in ICU (12h each = 36h), 1 shift in ER (12h) — ICU wins.
      makeRow({ date: "2026-05-11", focus_area_id: 12 }),
      makeRow({ date: "2026-05-12", focus_area_id: 12 }),
      makeRow({ date: "2026-05-13", focus_area_id: 12 }),
      makeRow({ date: "2026-05-14", focus_area_id: 7 }),
    ];
    const namesById = new Map<number, string>([
      [12, "ICU"],
      [7, "ER"],
    ]);

    const result = computeStaffHoursForPeriod(rows, shiftCategoriesById, namesById, range);

    expect(result[0]).toMatchObject({ focusAreaId: 12, focusAreaName: "ICU" });
  });
});

describe("buildActivityFeed", () => {
  function makeRow(
    overrides: Partial<DashboardPublishHistoryRow> = {},
  ): DashboardPublishHistoryRow {
    return {
      published_by: "profile-1",
      start_date: "2026-05-11",
      end_date: "2026-05-17",
      published_at: "2026-05-10T12:00:00.000Z",
      change_count: 0,
      changes: [],
      ...overrides,
    };
  }

  it("resolves the publisher name and sorts most recent first", () => {
    const nameByProfileId = new Map([["profile-1", "Jordan Lee"]]);
    const rows = [
      makeRow({ published_at: "2026-05-09T12:00:00.000Z" }),
      makeRow({ published_at: "2026-05-10T12:00:00.000Z" }),
    ];

    const result = buildActivityFeed(rows, [], [], nameByProfileId);

    expect(result[0]?.type).toBe("publish");
    expect(result[0]?.description).toBe(
      "Jordan Lee published the schedule for May 11 to May 17 · No shift changes",
    );
    expect(result[0]?.timestamp).toBe("2026-05-10T12:00:00.000Z");
  });

  it("says You for the viewer's own publish", () => {
    const result = buildActivityFeed(
      [makeRow()],
      [],
      [],
      new Map([["profile-1", "Jordan Lee"]]),
      undefined,
      true,
      { userId: "profile-1", empId: null },
    );

    expect(result[0]?.description).toBe(
      "You published the schedule for May 11 to May 17 · No shift changes",
    );
  });

  it("reads as on web when the publisher name can't be resolved", () => {
    const result = buildActivityFeed([makeRow({ published_by: null })], [], [], new Map());

    expect(result[0]?.description).toMatch(/^Schedule published for /);
  });

  it("names nobody when the organization hides who published", () => {
    const nameByProfileId = new Map([["profile-1", "Jordan Lee"]]);
    const result = buildActivityFeed([makeRow()], [], [], nameByProfileId, 100, false);

    expect(result[0]?.description).toBe(
      "Schedule published for May 11 to May 17 · No shift changes",
    );
  });

  it("folds a publish's changes into its description and emits no shift_change items", () => {
    const changes = Array.from({ length: 14 }, (_, i) => ({
      empId: `emp-${i}`,
      date: "2026-05-12",
      kind: i % 2 === 0 ? ("new" as const) : ("deleted" as const),
    }));
    const rows = [makeRow({ changes, change_count: changes.length })];

    const result = buildActivityFeed(rows, [], [], new Map(), 100);

    expect(result).toHaveLength(1);
    expect(result.filter((item) => item.type === "shift_change")).toHaveLength(0);
    expect(result[0]?.description).toBe(
      "Schedule published for May 11 to May 17 · 7 shifts added, 7 removed",
    );
  });

  it("uses the recorded count when the publish carries no per-cell detail", () => {
    const result = buildActivityFeed([makeRow({ change_count: 12 })], [], [], new Map());

    expect(result[0]?.description).toContain("· 12 changes");
  });

  it("turns every shift request into a request item, regardless of status", () => {
    const requests = [
      {
        id: "req-1",
        type: "pickup",
        status: "open",
        requesterName: "Alex Rivera",
        requesterShiftDate: "2026-05-12",
        requesterPresentation: { label: "D", shiftName: "Day Shift", segments: [] },
        createdAt: "2026-05-10T09:00:00.000Z",
      } as unknown as MobileShiftRequest,
    ];

    const result = buildActivityFeed([], requests, [], new Map());

    expect(result[0]).toMatchObject({
      type: "request",
      description: "Pickup request · Day Shift · Open",
      timestamp: "2026-05-10T09:00:00.000Z",
    });
  });

  it("names every shift a request covers, as web does", () => {
    const requests = [
      {
        id: "req-4",
        type: "pickup",
        status: "open",
        requesterName: "Alex Rivera",
        requesterShiftDate: "2026-05-12",
        requesterPresentation: {
          label: "D/E",
          shiftName: null,
          segments: [{ shiftName: "Day Shift" }, { shiftName: "Evening Shift" }],
        },
        createdAt: "2026-05-10T09:00:00.000Z",
      } as unknown as MobileShiftRequest,
    ];

    const result = buildActivityFeed([], requests, [], new Map());

    expect(result[0]?.description).toBe("Pickup request · Day Shift + Evening Shift · Open");
  });

  it("names the shift from its segment when the cell carries only the code", () => {
    const requests = [
      {
        id: "req-3",
        type: "pickup",
        status: "approved",
        requesterName: "Alex Rivera",
        requesterShiftDate: "2026-05-12",
        requesterPresentation: {
          label: "E",
          shiftName: null,
          segments: [{ shiftName: "Evening Shift" }],
        },
        createdAt: "2026-05-10T09:00:00.000Z",
      } as unknown as MobileShiftRequest,
    ];

    const result = buildActivityFeed([], requests, [], new Map());

    expect(result[0]?.description).toBe("Pickup request · Evening Shift · Approved");
  });

  it("reads a resolved request's status as copy, never the raw token", () => {
    const requests = [
      {
        id: "req-2",
        type: "swap",
        status: "approved",
        requesterName: "Alex Rivera",
        requesterShiftDate: "2026-05-12",
        requesterPresentation: { label: "D", shiftName: "Day Shift", segments: [] },
        createdAt: "2026-05-10T09:00:00.000Z",
      } as unknown as MobileShiftRequest,
    ];

    const result = buildActivityFeed([], requests, [], new Map());

    expect(result[0]?.description).toBe("Swap request · Alex Rivera · Approved");
  });

  it("turns accepted invitations into user_signup items", () => {
    const result = buildActivityFeed(
      [],
      [],
      [
        {
          email: "jane@example.com",
          role_to_assign: "admin",
          accepted_at: "2026-05-10T09:00:00.000Z",
        },
      ],
      new Map(),
    );

    expect(result[0]).toMatchObject({
      type: "user_signup",
      description: "New member · jane@example.com · Admin",
      timestamp: "2026-05-10T09:00:00.000Z",
    });
  });

  it("interleaves all 4 types sorted by timestamp, most recent first", () => {
    const rows = [makeRow({ published_at: "2026-05-10T08:00:00.000Z" })];
    const requests = [
      {
        id: "req-1",
        type: "swap",
        status: "pending_approval",
        requesterName: "Alex Rivera",
        requesterShiftDate: "2026-05-12",
        requesterPresentation: { label: "D", shiftName: "Day Shift", segments: [] },
        createdAt: "2026-05-10T12:00:00.000Z",
      } as unknown as MobileShiftRequest,
    ];
    const invitations = [
      {
        email: "jane@example.com",
        role_to_assign: "user",
        accepted_at: "2026-05-10T06:00:00.000Z",
      },
    ];

    const result = buildActivityFeed(rows, requests, invitations, new Map());

    expect(result.map((item) => item.type)).toEqual(["request", "publish", "user_signup"]);
  });
});

describe("buildHeroSummary", () => {
  it("prioritizes urgent open coverage gaps", () => {
    const result = buildHeroSummary({
      urgentGapCount: 2,
      pendingApprovalsCount: 3,
      hasCoverageRequirements: true,
      coverageWindow: "published",
    });

    expect(result.title).toBe("2 urgent coverage gaps");
    expect(result.statusLabel).toBe("Attention");
  });

  it("does not escalate to Attention for gaps that are not urgent", () => {
    // Matches web's hero headline: only high-urgency gaps trigger the
    // top-priority alert — low/medium-urgency gaps alone fall through to the
    // next priority tier instead of reading as "Attention".
    const result = buildHeroSummary({
      urgentGapCount: 0,
      pendingApprovalsCount: 0,
      hasCoverageRequirements: true,
      coverageWindow: "published",
    });

    expect(result.statusLabel).toBe("Healthy");
  });

  it("falls back to pending approvals when there are no urgent gaps", () => {
    const result = buildHeroSummary({
      urgentGapCount: 0,
      pendingApprovalsCount: 1,
      hasCoverageRequirements: true,
      coverageWindow: "published",
    });

    expect(result.title).toBe("1 request awaiting approval");
  });

  it("flags unconfigured coverage requirements", () => {
    const result = buildHeroSummary({
      urgentGapCount: 0,
      pendingApprovalsCount: 0,
      hasCoverageRequirements: false,
      coverageWindow: "published",
    });

    expect(result.statusLabel).toBe("Setup");
  });

  it("says an unpublished period is pending publish before asking for setup", () => {
    const result = buildHeroSummary({
      urgentGapCount: 0,
      pendingApprovalsCount: 0,
      hasCoverageRequirements: false,
      coverageWindow: "unpublished",
    });

    expect(result.statusLabel).toBe("Pending publish");
  });

  it("reports healthy when there is nothing to flag", () => {
    const result = buildHeroSummary({
      urgentGapCount: 0,
      pendingApprovalsCount: 0,
      hasCoverageRequirements: true,
      coverageWindow: "published",
    });

    expect(result.statusLabel).toBe("Healthy");
  });
});

describe("loadMobileDashboardPayload", () => {
  const range = { startDate: "2026-05-11", endDate: "2026-05-17" };

  function makeDeps() {
    return {
      fetchMobileCoverageSummary: vi.fn().mockResolvedValue(makeCoverageSummary()),
      fetchMobileShiftRequests: vi.fn().mockResolvedValue([]),
      fetchMobileDashboardDraftComparisons: vi.fn().mockResolvedValue([]),
      fetchMobileOpenShiftContext: vi.fn().mockResolvedValue({
        shiftCategoryRows: [],
        coverageRequirementRows: [],
        focusAreaRows: [],
      }),
      fetchMobilePublishHistoryRows: vi.fn().mockResolvedValue([]),
      fetchMobileAcceptedInvitationRows: vi.fn().mockResolvedValue([]),
      fetchProfileNameRowsByIds: vi.fn().mockResolvedValue([]),
      fetchLinkedEmployeeForUser: vi.fn().mockResolvedValue(null),
    };
  }

  it("rejects a plain user role", async () => {
    const auth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "user",
      permissions: viewerPermissions({ canEditShifts: false }),
      serviceClient: {} as never,
    };

    await expect(loadMobileDashboardPayload(auth, range, makeDeps())).rejects.toBeInstanceOf(
      MobileApiAuthorizationError,
    );
  });

  it("lists pending approvals in actionQueue for both admin and super_admin", async () => {
    const deps = makeDeps();
    const pendingRequest = {
      id: "req-1",
      type: "pickup",
      status: "pending_approval",
      requesterName: "Alex Rivera",
      // Far-future/never-expiring so resolveActiveShiftRequests's expiry and
      // "already started" checks don't filter this out regardless of when
      // the test actually runs.
      requesterShiftDate: "2099-01-01",
      requesterPresentation: { label: "D", shiftName: "Day Shift", segments: [] },
      expiresAt: "2099-01-02T00:00:00.000Z",
      createdAt: "2026-05-10T09:00:00.000Z",
    } as unknown as MobileShiftRequest;
    deps.fetchMobileShiftRequests.mockResolvedValue([pendingRequest]);

    const adminAuth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "admin",
      permissions: viewerPermissions({ canApproveShiftRequests: true }),
      serviceClient: {} as never,
    };
    const adminPayload = await loadMobileDashboardPayload(adminAuth, range, deps);
    expect(deps.fetchMobileShiftRequests).toHaveBeenCalledTimes(1);
    expect(adminPayload.actionQueue).toEqual([pendingRequest]);
    expect(adminPayload.metrics.pendingApprovalsCount).toBe(1);

    deps.fetchMobileShiftRequests.mockClear();
    const superAdminAuth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "super_admin",
      permissions: viewerPermissions({ canEditShifts: false }),
      serviceClient: {} as never,
    };
    const superAdminPayload = await loadMobileDashboardPayload(superAdminAuth, range, deps);
    expect(deps.fetchMobileShiftRequests).toHaveBeenCalledTimes(1);
    expect(superAdminPayload.actionQueue).toEqual([pendingRequest]);
    expect(superAdminPayload.metrics.pendingApprovalsCount).toBe(1);
  });

  it("loads draft metrics only for a schedule editor and scopes the read to the requested org", async () => {
    const deps = makeDeps();
    deps.fetchMobileDashboardDraftComparisons.mockResolvedValue([
      {
        draftState: {
          kind: "worked",
          absenceTypeId: null,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: false,
          segments: [{ shiftId: 1, jobId: 2, position: 0, isMentored: false }],
        },
        draftDeleted: false,
        publishedState: null,
      },
    ]);
    const editorAuth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "admin",
      permissions: viewerPermissions({ canEditShifts: true }),
      serviceClient: {} as never,
    };

    const editorPayload = await loadMobileDashboardPayload(editorAuth, range, deps);

    expect(deps.fetchMobileDashboardDraftComparisons).toHaveBeenCalledWith(
      {},
      { orgId: "org-1", startDate: "2026-05-11", endDate: "2026-05-17" },
    );
    expect(editorPayload.metrics.draftSummary).toEqual({
      newCount: 1,
      modifiedCount: 0,
      deletedCount: 0,
      total: 1,
    });

    const viewerPayload = await loadMobileDashboardPayload(
      { ...editorAuth, permissions: viewerPermissions() },
      range,
      deps,
    );
    expect(viewerPayload.metrics.draftSummary).toBeNull();
    expect(deps.fetchMobileDashboardDraftComparisons).toHaveBeenCalledTimes(1);
  });

  it("returns open shifts and the action queue in full, not capped at a fixed count", async () => {
    // Regression guard: openShifts and actionQueue previously hard-capped at
    // 10 items regardless of an org's actual gap/request count, which the
    // client's "Show more" expansion could never reveal past.
    const deps = makeDeps();
    const manyOpenShifts = Array.from({ length: 16 }, (_, i) =>
      makeOpenShift({ id: `shift-${i + 1}` }),
    );
    deps.fetchMobileCoverageSummary.mockResolvedValue(
      makeCoverageSummary({ openShifts: manyOpenShifts }),
    );
    const manyPendingRequests = Array.from({ length: 13 }, (_, i) => ({
      id: `req-${i + 1}`,
      type: "pickup",
      status: "pending_approval",
      requesterName: "Alex Rivera",
      requesterShiftDate: "2099-01-01",
      requesterPresentation: { label: "D", shiftName: "Day Shift", segments: [] },
      expiresAt: "2099-01-02T00:00:00.000Z",
      createdAt: "2026-05-10T09:00:00.000Z",
    })) as unknown as MobileShiftRequest[];
    deps.fetchMobileShiftRequests.mockResolvedValue(manyPendingRequests);

    const adminAuth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "admin",
      permissions: ALL_DASHBOARD_PERMISSIONS,
      serviceClient: {} as never,
    };
    const payload = await loadMobileDashboardPayload(adminAuth, range, deps);

    expect(payload.openShifts).toHaveLength(16);
    expect(payload.actionQueue).toHaveLength(13);
  });

  it("passes through the coverage summary's real totals/byFocusArea instead of re-deriving them", async () => {
    const deps = makeDeps();
    deps.fetchMobileCoverageSummary.mockResolvedValue(
      makeCoverageSummary({
        openShifts: [
          makeOpenShift({
            id: "s1",
            date: "2026-05-11",
            focusAreaId: 1,
            focusAreaName: "ICU",
            needed: 3,
          }),
        ],
        totals: { totalRequired: 70, totalFilled: 67, pct: 96, openSlots: 3 },
        byFocusArea: [
          { focusAreaId: 1, focusAreaName: "ICU", requiredTotal: 70, filledTotal: 67, pct: 96 },
        ],
        hasCoverageRequirements: true,
      }),
    );
    const auth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "admin",
      permissions: ALL_DASHBOARD_PERMISSIONS,
      serviceClient: {} as never,
    };

    const payload = await loadMobileDashboardPayload(auth, range, deps);

    expect(payload.metrics.coveragePct).toBe(96);
    expect(payload.metrics.openGapCount).toBe(3);
    expect(payload.coverageBySection).toEqual([
      {
        focusAreaId: 1,
        focusAreaName: "ICU",
        requiredTotal: 70,
        filledTotal: 67,
        pct: 96,
        openSlots: 3,
        daily: [],
      },
    ]);
  });

  it("sources staffHours from the coverage summary's scheduleRows instead of a separate fetch", async () => {
    const deps = makeDeps();
    const shiftCategoryRow = {
      id: 10,
      start_time: "07:00",
      end_time: "19:00",
      break_minutes: null,
    };
    deps.fetchMobileOpenShiftContext.mockResolvedValue({
      shiftCategoryRows: [shiftCategoryRow],
      coverageRequirementRows: [],
      focusAreaRows: [{ id: 12, name: "ICU" }],
    });
    const row: DashboardScheduleCellRow = {
      emp_id: "emp-1",
      date: "2026-05-11",
      focus_area_id: 12,
      state: {
        kind: "worked",
        segments: [{ shiftId: 10, jobId: 0 }],
        customStartTime: null,
        customEndTime: null,
      },
      employees: { id: "emp-1", first_name: "Alex", last_name: "Rivera" },
    };
    deps.fetchMobileCoverageSummary.mockResolvedValue(
      makeCoverageSummary({ scheduleRows: [row, row, row, row] }), // 4 x 12h = 48h -> 8h OT
    );
    const auth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "admin",
      permissions: ALL_DASHBOARD_PERMISSIONS,
      serviceClient: {} as never,
    };

    const payload = await loadMobileDashboardPayload(auth, range, deps);

    expect(payload.staffHours).toEqual([
      {
        employeeId: "emp-1",
        employeeName: "Alex Rivera",
        totalHours: 48,
        overtimeHours: 8,
        focusAreaId: 12,
        focusAreaName: "ICU",
      },
    ]);
    // No separate schedule-rows dependency exists anymore — coverage summary
    // is the single fetch both coverage math and staff hours are derived from.
    expect(deps.fetchMobileCoverageSummary).toHaveBeenCalledTimes(1);
  });

  it("reports a null coveragePct when no coverage requirements are configured", async () => {
    const deps = makeDeps();
    const auth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "admin",
      permissions: ALL_DASHBOARD_PERMISSIONS,
      serviceClient: {} as never,
    };

    const payload = await loadMobileDashboardPayload(auth, range, deps);

    expect(payload.metrics.coveragePct).toBeNull();
    expect(payload.heroSummary.statusLabel).toBe("Setup");
  });

  it("reports no coverage figure for a period with no published date", async () => {
    const deps = makeDeps();
    // The engine measured no dates, so its totals read 100%; that is not a
    // coverage figure, it is the absence of one.
    deps.fetchMobileCoverageSummary.mockResolvedValue(
      makeCoverageSummary({ hasCoverageRequirements: true, publishedWindow: "unpublished" }),
    );
    const auth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "admin",
      permissions: ALL_DASHBOARD_PERMISSIONS,
      serviceClient: {} as never,
    };

    const payload = await loadMobileDashboardPayload(auth, range, deps);

    expect(payload.metrics.coveragePct).toBeNull();
    expect(payload.metrics.coverageWindow).toBe("unpublished");
    expect(payload.heroSummary.statusLabel).toBe("Pending publish");
  });

  it("keeps the figure for a partly published period and says so", async () => {
    const deps = makeDeps();
    deps.fetchMobileCoverageSummary.mockResolvedValue(
      makeCoverageSummary({
        hasCoverageRequirements: true,
        publishedWindow: "partial",
        totals: { totalRequired: 10, totalFilled: 8, pct: 80, openSlots: 2 },
      }),
    );
    const auth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "admin",
      permissions: ALL_DASHBOARD_PERMISSIONS,
      serviceClient: {} as never,
    };

    const payload = await loadMobileDashboardPayload(auth, range, deps);

    expect(payload.metrics.coveragePct).toBe(80);
    expect(payload.metrics.coverageWindow).toBe("partial");
  });
});

describe("dashboard sections follow the viewer's permissions", () => {
  const range = { startDate: "2026-05-11", endDate: "2026-05-17" };
  const pendingRequest = {
    id: "req-1",
    type: "pickup",
    status: "pending_approval",
    requesterName: "Alex Rivera",
    requesterShiftDate: "2099-01-01",
    requesterPresentation: { label: "D", shiftName: "Day Shift", segments: [] },
    expiresAt: "2099-01-02T00:00:00.000Z",
    createdAt: "2026-05-10T09:00:00.000Z",
  } as unknown as MobileShiftRequest;
  const publishRow: DashboardPublishHistoryRow = {
    published_by: "publisher-1",
    start_date: "2026-05-11",
    end_date: "2026-05-17",
    published_at: "2026-05-12T09:00:00.000Z",
    change_count: 1,
    changes: [{ empId: "emp-1", date: "2026-05-12", kind: "new" }],
  };
  const signup = {
    email: "new.hire@example.com",
    role_to_assign: "user",
    accepted_at: "2026-05-13T09:00:00.000Z",
  };

  function makeDeps() {
    return {
      fetchMobileCoverageSummary: vi.fn().mockResolvedValue(makeCoverageSummary()),
      fetchMobileShiftRequests: vi.fn().mockResolvedValue([pendingRequest]),
      fetchMobileDashboardDraftComparisons: vi.fn().mockResolvedValue([]),
      fetchMobileOpenShiftContext: vi.fn().mockResolvedValue({ focusAreaRows: [] }),
      fetchMobilePublishHistoryRows: vi.fn().mockResolvedValue([publishRow]),
      fetchMobileAcceptedInvitationRows: vi.fn().mockResolvedValue([signup]),
      fetchProfileNameRowsByIds: vi.fn().mockResolvedValue([]),
      fetchLinkedEmployeeForUser: vi.fn().mockResolvedValue({ id: "emp-me" }),
    };
  }

  function adminWith(permissions: MobileDashboardViewerPermissions) {
    return {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "admin",
      permissions,
      serviceClient: {} as never,
    };
  }

  const activityTypes = (payload: { activity: Array<{ type: string }> }) =>
    payload.activity.map((item) => item.type).sort();

  it("gives an admin with every view off no approvals, publishes, sign-ups or drafts", async () => {
    const deps = makeDeps();

    const payload = await loadMobileDashboardPayload(
      adminWith(NO_DASHBOARD_PERMISSIONS),
      range,
      deps,
    );

    expect(payload.actionQueue).toEqual([]);
    expect(payload.metrics.pendingApprovalsCount).toBe(0);
    expect(payload.heroSummary.statusLabel).not.toBe("Approval");
    expect(payload.metrics.draftSummary).toBeNull();
    expect(deps.fetchMobilePublishHistoryRows).not.toHaveBeenCalled();
    expect(deps.fetchMobileAcceptedInvitationRows).not.toHaveBeenCalled();
    expect(deps.fetchMobileDashboardDraftComparisons).not.toHaveBeenCalled();
    expect(deps.fetchMobileCoverageSummary.mock.calls[0][1]).toMatchObject({
      includeDrafts: false,
    });
    // Only their own requests and open pickups, as web's request list allows.
    expect(deps.fetchMobileShiftRequests).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ employeeId: "emp-me", includeOpenPickupRequests: true }),
    );
    expect(activityTypes(payload)).toEqual(["request"]);
  });

  it("leaves out an open pickup offered to someone else", async () => {
    const deps = makeDeps();
    const offered = (id: string, targetEmpId: string | null) =>
      ({
        ...pendingRequest,
        id,
        status: "open",
        requesterEmpId: "emp-other",
        targetEmpId,
      }) as unknown as MobileShiftRequest;
    deps.fetchMobileShiftRequests.mockResolvedValue([
      offered("to-anyone", null),
      offered("to-me", "emp-me"),
      offered("to-someone-else", "emp-third"),
    ]);

    const payload = await loadMobileDashboardPayload(
      adminWith(NO_DASHBOARD_PERMISSIONS),
      range,
      deps,
    );

    expect(payload.activity.map((item) => item.id).sort()).toEqual(["req_to-anyone", "req_to-me"]);
  });

  it("shows no request events to such an admin without a staff record", async () => {
    const deps = makeDeps();
    deps.fetchLinkedEmployeeForUser.mockResolvedValue(null);

    const payload = await loadMobileDashboardPayload(
      adminWith(NO_DASHBOARD_PERMISSIONS),
      range,
      deps,
    );

    expect(deps.fetchMobileShiftRequests).not.toHaveBeenCalled();
    expect(payload.activity).toEqual([]);
  });

  it("lists pending approvals only with Approve requests on", async () => {
    const deps = makeDeps();

    const payload = await loadMobileDashboardPayload(
      adminWith(viewerPermissions({ canApproveShiftRequests: true })),
      range,
      deps,
    );

    expect(payload.actionQueue).toEqual([pendingRequest]);
    expect(payload.metrics.pendingApprovalsCount).toBe(1);
    expect(deps.fetchMobileShiftRequests.mock.calls[0][1]).not.toHaveProperty("employeeId");
  });

  it("adds publishes only with Dashboard: View on", async () => {
    const deps = makeDeps();

    const payload = await loadMobileDashboardPayload(
      adminWith(viewerPermissions({ canViewDashboardAnalytics: true })),
      range,
      deps,
    );

    expect(deps.fetchMobilePublishHistoryRows).toHaveBeenCalledTimes(1);
    expect(activityTypes(payload)).toEqual(["publish", "request"]);
    expect(payload.actionQueue).toEqual([]);
  });

  it("adds sign-ups and every request only with Staff: Edit on", async () => {
    const deps = makeDeps();

    const payload = await loadMobileDashboardPayload(
      adminWith(viewerPermissions({ canManageEmployees: true })),
      range,
      deps,
    );

    expect(deps.fetchMobileAcceptedInvitationRows).toHaveBeenCalledTimes(1);
    expect(deps.fetchMobileShiftRequests.mock.calls[0][1]).not.toHaveProperty("employeeId");
    expect(activityTypes(payload)).toEqual(["request", "user_signup"]);
  });

  it("says You for a manager's own request among everyone's", async () => {
    const deps = makeDeps();
    const own = { ...pendingRequest, id: "req-own", type: "swap", requesterEmpId: "emp-me" };
    const other = { ...pendingRequest, type: "swap", requesterEmpId: "emp-alex" };
    deps.fetchMobileShiftRequests.mockResolvedValue([own, other]);

    const payload = await loadMobileDashboardPayload(
      adminWith(viewerPermissions({ canManageEmployees: true })),
      range,
      deps,
    );

    const requests = payload.activity.filter((item) => item.type === "request");
    expect(requests.map((item) => item.description).sort()).toEqual([
      "Swap request · Alex Rivera · Awaiting approval",
      "Swap request · You · Awaiting approval",
    ]);
  });

  it("keeps a manager's dashboard when their own employee can't be read", async () => {
    const deps = makeDeps();
    deps.fetchLinkedEmployeeForUser.mockRejectedValue(new Error("lookup failed"));

    const payload = await loadMobileDashboardPayload(
      adminWith(viewerPermissions({ canManageEmployees: true })),
      range,
      deps,
    );

    expect(activityTypes(payload)).toEqual(["request", "user_signup"]);
  });

  it("counts drafts in coverage and hours only with Schedule: Edit on", async () => {
    const deps = makeDeps();

    await loadMobileDashboardPayload(
      adminWith(viewerPermissions({ canEditShifts: true })),
      range,
      deps,
    );

    expect(deps.fetchMobileCoverageSummary.mock.calls[0][1]).toMatchObject({
      includeDrafts: true,
    });
    expect(deps.fetchMobileDashboardDraftComparisons).toHaveBeenCalledTimes(1);
  });

  it("gives a super_admin everything whatever the flags say", async () => {
    const deps = makeDeps();

    const payload = await loadMobileDashboardPayload(
      { ...adminWith(NO_DASHBOARD_PERMISSIONS), effectiveRole: "super_admin" },
      range,
      deps,
    );

    expect(payload.actionQueue).toEqual([pendingRequest]);
    expect(payload.metrics.draftSummary).not.toBeNull();
    expect(deps.fetchMobileCoverageSummary.mock.calls[0][1]).toMatchObject({
      includeDrafts: true,
    });
    expect(activityTypes(payload)).toEqual(["publish", "request", "user_signup"]);
  });
});

describe("cross-platform coverage parity", () => {
  // Regression test for the web-vs-mobile dashboard divergence: mobile used
  // to re-derive coverage % from `required - openGaps` instead of counting
  // real assignments. Now both loadMobileDashboardPayload (via
  // fetchMobileCoverageSummary) and web's dashboard-stats.ts feed the exact
  // same computeCoverageCategorySnapshots() into
  // summarizeCoverageTotals()/summarizeCoverageByFocusArea() from
  // @dubgrid/schedule-core, so a fixture with partial (mentored) coverage
  // credit must produce identical numbers regardless of which platform's
  // dependency shape wraps it.
  it("produces the same coveragePct/coverageBySection web would compute for the same fixture", async () => {
    const fa = { id: 1, name: "ICU" };
    const cat = { id: 1, name: "Day" };
    const mentoredCode = { id: 10, label: "D", sortOrder: 1, categoryId: 1, focusAreaId: 1 };
    const req = { focusAreaId: 1, assignmentId: 10, dayOfWeek: null, minStaff: 3 };
    const date = new Date(2026, 4, 11); // Monday
    const employeesByFocusArea = new Map([
      [1, [{ id: "emp-1" }, { id: "emp-2" }, { id: "emp-3" }]],
    ]);
    const coverageCreditForKey = (empId: string) => (empId === "emp-2" ? 0.5 : 1); // emp-2 mentored

    const snapshots = computeCoverageCategorySnapshots({
      focusAreas: [fa],
      shiftCategories: [cat],
      assignments: [mentoredCode],
      requirements: [req],
      dates: [date],
      employeesByFocusArea,
      assignmentIdsForKey: () => [10],
      assignmentIdsByFocusArea: new Map([[1, new Set([10])]]),
      coverageCreditForKey,
    });
    const webTotals = summarizeCoverageTotals(snapshots);
    const webByFocusArea = summarizeCoverageByFocusArea(snapshots, [fa]);

    const deps = {
      fetchMobileCoverageSummary: vi.fn().mockResolvedValue(
        makeCoverageSummary({
          openShifts: [],
          totals: webTotals,
          byFocusArea: webByFocusArea,
          hasCoverageRequirements: true,
        }),
      ),
      fetchMobileShiftRequests: vi.fn().mockResolvedValue([]),
      fetchMobileOpenShiftContext: vi.fn().mockResolvedValue({
        shiftCategoryRows: [],
        coverageRequirementRows: [],
        focusAreaRows: [],
      }),
      fetchMobilePublishHistoryRows: vi.fn().mockResolvedValue([]),
      fetchMobileAcceptedInvitationRows: vi.fn().mockResolvedValue([]),
      fetchProfileNameRowsByIds: vi.fn().mockResolvedValue([]),
      fetchLinkedEmployeeForUser: vi.fn().mockResolvedValue(null),
    };
    const auth = {
      currentOrg: { id: "org-1" },
      userId: "user-1",
      effectiveRole: "admin",
      permissions: ALL_DASHBOARD_PERMISSIONS,
      serviceClient: {} as never,
    };
    const range = { startDate: "2026-05-11", endDate: "2026-05-11" };

    const payload = await loadMobileDashboardPayload(auth, range, deps);

    expect(webTotals.totalFilled).toBe(2.5); // 1 + 0.5 + 1, capped nowhere since required=3
    expect(payload.metrics.coveragePct).toBe(webTotals.pct);
    expect(payload.coverageBySection).toEqual(buildCoverageSectionsResponse(webByFocusArea));
  });
});

describe("computeTeamHoursForRange", () => {
  const categories = new Map<number, DashboardShiftCategoryRow>([
    [10, { id: 10, start_time: "07:00", end_time: "15:00", break_minutes: null }],
  ]);
  const range = { startDate: "2026-12-13", endDate: "2026-12-19" };
  const row = (empId: string, date: string, first = "Dana"): DashboardScheduleCellRow => ({
    emp_id: empId,
    date,
    focus_area_id: 1,
    state: {
      kind: "worked",
      segments: [{ shiftId: 10, jobId: 0 }],
      customStartTime: null,
      customEndTime: null,
    },
    employees: { id: empId, first_name: first, last_name: "Brooks" },
  });

  it("lists everyone who works, busiest first, with their days", () => {
    const rows = [
      row("emp-a", "2026-12-14", "Ann"),
      row("emp-b", "2026-12-14"),
      row("emp-b", "2026-12-15"),
      row("emp-b", "2026-12-16"),
    ];
    expect(computeTeamHoursForRange(rows, categories, range)).toEqual([
      {
        employeeId: "emp-b",
        employeeName: "Dana Brooks",
        employeeAvatarColor: null,
        totalHours: 24,
        daysWorked: 3,
        dailyHours: [0, 8, 8, 8, 0, 0, 0],
        dailyWorked: [false, true, true, true, false, false, false],
      },
      {
        employeeId: "emp-a",
        employeeName: "Ann Brooks",
        employeeAvatarColor: null,
        totalHours: 8,
        daysWorked: 1,
        dailyHours: [0, 8, 0, 0, 0, 0, 0],
        dailyWorked: [false, true, false, false, false, false, false],
      },
    ]);
  });

  it("carries each person's stored avatar color", () => {
    const base = row("emp-a", "2026-12-14");
    const colored = { ...base, employees: { ...base.employees!, avatar_color: 7 } };
    const [person] = computeTeamHoursForRange(
      [colored as DashboardScheduleCellRow],
      categories,
      range,
    );
    expect(person?.employeeAvatarColor).toBe(7);
  });

  it("counts no day outside the range and no absence", () => {
    const absent: DashboardScheduleCellRow = {
      ...row("emp-b", "2026-12-17"),
      state: { kind: "absent", absenceTypeId: 1 } as unknown as DashboardScheduleCellRow["state"],
    };
    const rows = [row("emp-b", "2026-12-12"), row("emp-b", "2026-12-14"), absent];
    expect(computeTeamHoursForRange(rows, categories, range)).toEqual([
      {
        employeeId: "emp-b",
        employeeName: "Dana Brooks",
        employeeAvatarColor: null,
        totalHours: 8,
        daysWorked: 1,
        dailyHours: [0, 8, 0, 0, 0, 0, 0],
        dailyWorked: [false, true, false, false, false, false, false],
      },
    ]);
  });

  it("marks a shiftless job's day as worked, with no hours", () => {
    const office: DashboardScheduleCellRow = {
      ...row("emp-b", "2026-12-13"),
      state: {
        kind: "worked",
        segments: [{ shiftId: null, jobId: 33 }],
        customStartTime: null,
        customEndTime: null,
      } as unknown as DashboardScheduleCellRow["state"],
    };
    const [entry] = computeTeamHoursForRange(
      [office, row("emp-b", "2026-12-15")],
      categories,
      range,
    );
    expect(entry).toMatchObject({
      totalHours: 8,
      daysWorked: 2,
      dailyHours: [0, 0, 8, 0, 0, 0, 0],
      dailyWorked: [true, false, true, false, false, false, false],
    });
  });
});

describe("findLastPublished", () => {
  const publish = (at: string, by: string | null): DashboardPublishHistoryRow => ({
    published_by: by,
    start_date: "2026-12-13",
    end_date: "2026-12-19",
    published_at: at,
    change_count: 0,
    changes: [],
  });
  const names = new Map([
    ["p-1", "Nico Kosmas"],
    ["p-2", "Sam Lee"],
  ]);

  it("names the latest publish and its publisher", () => {
    const rows = [
      publish("2026-12-10T09:00:00.000Z", "p-1"),
      publish("2026-12-11T15:00:00.000Z", "p-2"),
    ];
    expect(findLastPublished(rows, names, true)).toEqual({
      publishedAt: "2026-12-11T15:00:00.000Z",
      publisherName: "Sam Lee",
    });
  });

  it("says you when the viewer published it", () => {
    expect(
      findLastPublished([publish("2026-12-10T09:00:00.000Z", "p-1")], names, true, "p-1"),
    ).toEqual({ publishedAt: "2026-12-10T09:00:00.000Z", publisherName: "you" });
    expect(
      findLastPublished([publish("2026-12-10T09:00:00.000Z", "p-1")], names, false, "p-1"),
    ).toEqual({ publishedAt: "2026-12-10T09:00:00.000Z", publisherName: null });
  });

  it("hides the publisher where the organization hides it, and is null with no publish", () => {
    expect(findLastPublished([publish("2026-12-10T09:00:00.000Z", "p-1")], names, false)).toEqual({
      publishedAt: "2026-12-10T09:00:00.000Z",
      publisherName: null,
    });
    expect(findLastPublished([], names, true)).toBeNull();
  });
});
