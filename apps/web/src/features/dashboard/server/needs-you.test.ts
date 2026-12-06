// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const fetchHiddenInternalUserIds = vi.fn();
const fetchMobileScheduleComparisonRows = vi.fn();
vi.mock("@dubgrid/data-access", () => ({
  fetchHiddenInternalUserIds: (...args: unknown[]) => fetchHiddenInternalUserIds(...args),
  fetchMobileScheduleComparisonRows: (...args: unknown[]) =>
    fetchMobileScheduleComparisonRows(...args),
}));

const fetchLinkedEmployeeForUser = vi.fn();
const fetchMobileCoverageSummary = vi.fn();
const fetchMobileShiftRequests = vi.fn();
vi.mock("@/features/mobile/server", () => ({
  fetchLinkedEmployeeForUser: (...args: unknown[]) => fetchLinkedEmployeeForUser(...args),
  fetchMobileCoverageSummary: (...args: unknown[]) => fetchMobileCoverageSummary(...args),
  fetchMobileShiftRequests: (...args: unknown[]) => fetchMobileShiftRequests(...args),
}));

import { loadNeedsYouCount } from "./needs-you";

const serviceClient = {
  from: () => ({
    select: () => ({
      eq: () => ({ maybeSingle: async () => ({ data: { timezone: "UTC" }, error: null }) }),
    }),
  }),
} as unknown as SupabaseClient;

const LATER = new Date(Date.now() + 7 * 86_400_000).toISOString();
const NEXT_WEEK = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);

function request(overrides: Record<string, unknown>) {
  return {
    id: String(Math.random()),
    type: "swap",
    status: "open",
    requesterEmpId: "emp-2",
    targetEmpId: "emp-1",
    requesterShiftDate: NEXT_WEEK,
    targetShiftDate: NEXT_WEEK,
    expiresAt: LATER,
    ...overrides,
  };
}

const MANAGER = {
  level: 2,
  isGridmaster: false,
  isSuperAdmin: false,
  canApproveShiftRequests: true,
  canEditShifts: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  fetchHiddenInternalUserIds.mockResolvedValue([]);
  fetchLinkedEmployeeForUser.mockResolvedValue({ id: "emp-1" });
  fetchMobileScheduleComparisonRows.mockResolvedValue([]);
  fetchMobileCoverageSummary.mockResolvedValue({ openShifts: [] });
  fetchMobileShiftRequests.mockResolvedValue([]);
});

describe("loadNeedsYouCount for staff", () => {
  it("counts only active swaps waiting on their answer", async () => {
    fetchMobileShiftRequests.mockResolvedValue([
      request({}),
      request({ status: "pending_approval" }),
      request({ type: "pickup", targetEmpId: null }),
      request({ targetEmpId: "emp-3" }),
      request({ expiresAt: new Date(Date.now() - 60_000).toISOString() }),
    ]);
    const count = await loadNeedsYouCount(serviceClient, {
      orgId: "org-1",
      userId: "user-1",
      permissions: { ...MANAGER, level: 0, canApproveShiftRequests: false, canEditShifts: false },
      asStaff: false,
    });
    expect(count).toBe(1);
    expect(fetchMobileShiftRequests).toHaveBeenCalledWith(
      serviceClient,
      expect.objectContaining({ orgId: "org-1", employeeId: "emp-1" }),
    );
    expect(fetchMobileCoverageSummary).not.toHaveBeenCalled();
  });

  it("is nothing for someone with no staff record", async () => {
    fetchLinkedEmployeeForUser.mockResolvedValue(null);
    const count = await loadNeedsYouCount(serviceClient, {
      orgId: "org-1",
      userId: "user-1",
      permissions: { ...MANAGER, level: 0 },
      asStaff: false,
    });
    expect(count).toBe(0);
  });

  it("counts a manager looking at the app as a user as staff", async () => {
    fetchMobileShiftRequests.mockResolvedValue([request({})]);
    const count = await loadNeedsYouCount(serviceClient, {
      orgId: "org-1",
      userId: "user-1",
      permissions: MANAGER,
      asStaff: true,
    });
    expect(count).toBe(1);
    expect(fetchMobileScheduleComparisonRows).not.toHaveBeenCalled();
  });
});

describe("loadNeedsYouCount for a manager", () => {
  it("counts each approval, plus one for drafts and one for urgent open shifts", async () => {
    fetchMobileShiftRequests.mockResolvedValue([
      request({ status: "pending_approval" }),
      request({ status: "pending_approval" }),
      request({ status: "open" }),
    ]);
    fetchMobileScheduleComparisonRows.mockResolvedValue([
      { draftState: { kind: "work" }, publishedState: null, draftDeleted: false },
    ]);
    fetchMobileCoverageSummary.mockResolvedValue({
      openShifts: [{ urgency: "high" }, { urgency: "low" }],
    });
    const count = await loadNeedsYouCount(serviceClient, {
      orgId: "org-1",
      userId: "user-1",
      permissions: MANAGER,
      asStaff: false,
    });
    expect(count).toBe(4);
    expect(fetchMobileCoverageSummary).toHaveBeenCalledWith(
      serviceClient,
      expect.objectContaining({ orgId: "org-1", includeDrafts: true, showAll: true }),
    );
  });

  it("leaves out approvals and drafts the manager may not act on", async () => {
    fetchMobileShiftRequests.mockResolvedValue([request({ status: "pending_approval" })]);
    fetchMobileCoverageSummary.mockResolvedValue({ openShifts: [{ urgency: "medium" }] });
    const count = await loadNeedsYouCount(serviceClient, {
      orgId: "org-1",
      userId: "user-1",
      permissions: { ...MANAGER, canApproveShiftRequests: false, canEditShifts: false },
      asStaff: false,
    });
    expect(count).toBe(0);
    expect(fetchMobileShiftRequests).not.toHaveBeenCalled();
    expect(fetchMobileScheduleComparisonRows).not.toHaveBeenCalled();
    expect(fetchMobileCoverageSummary).toHaveBeenCalledWith(
      serviceClient,
      expect.objectContaining({ includeDrafts: false }),
    );
  });
});
