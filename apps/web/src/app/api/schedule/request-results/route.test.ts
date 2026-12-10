// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const requireOrgPermissions = vi.fn();
const fetchHiddenStaffIds = vi.fn();
const fetchLinkedEmployeeForUser = vi.fn();
const fetchShiftRequestStories = vi.fn();

vi.mock("@/app/api/shared/permissions", () => ({ requireOrgPermissions, fetchHiddenStaffIds }));
vi.mock("@/features/mobile/server", () => ({ fetchLinkedEmployeeForUser }));
vi.mock("@/features/schedule/server/request-results", () => ({ fetchShiftRequestStories }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

const REQUESTED_ORG = "11111111-1111-4111-8111-111111111111";
const SANDBOX_ORG = "22222222-2222-4222-8222-222222222222";
const EMPLOYEE = "33333333-3333-4333-8333-333333333333";
const HIDDEN = "44444444-4444-4444-8444-444444444444";

const staff = {
  isGridmaster: false,
  isSuperAdmin: false,
  canEditShifts: false,
  canPublishSchedule: false,
  canApproveShiftRequests: false,
};

function authorized(permissions: Partial<typeof staff> = {}, showPublisher = true) {
  return {
    serviceClient: {},
    orgId: SANDBOX_ORG,
    actor: { id: "user-1" },
    permissions: { ...staff, ...permissions },
    scheduleVisibility: { showChangeDetails: true, showPublisher },
  };
}

function get(query: string) {
  return new NextRequest(`http://localhost/api/schedule/request-results?${query}`);
}

const week = `orgId=${REQUESTED_ORG}&startDate=2026-12-06&endDate=2026-12-12`;

describe("/api/schedule/request-results", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchHiddenStaffIds.mockResolvedValue(new Set([HIDDEN]));
    fetchShiftRequestStories.mockResolvedValue({ results: [], departed: [] });
    fetchLinkedEmployeeForUser.mockResolvedValue({ id: EMPLOYEE });
  });

  it.each([
    ["a scheduler", { canEditShifts: true }],
    ["a publisher", { canPublishSchedule: true }],
    ["an approver", { canApproveShiftRequests: true }],
    ["a Super Admin", { isSuperAdmin: true }],
  ])("reads everyone's shifts in the effective organization for %s", async (_who, permissions) => {
    requireOrgPermissions.mockResolvedValue(authorized(permissions));
    const { GET } = await import("./route");
    const response = await GET(get(week));
    expect(response.status).toBe(200);
    expect(fetchShiftRequestStories).toHaveBeenCalledWith(
      {},
      {
        orgId: SANDBOX_ORG,
        employeeId: null,
        showApprover: true,
        hiddenEmployeeIds: [HIDDEN],
        viewerUserId: "user-1",
      },
      { startDate: "2026-12-06", endDate: "2026-12-12" },
    );
    expect(fetchLinkedEmployeeForUser).not.toHaveBeenCalled();
  });

  it("keeps staff to their own shifts and follows the publisher switch", async () => {
    requireOrgPermissions.mockResolvedValue(authorized({}, false));
    const { GET } = await import("./route");
    await GET(get(week));
    expect(fetchLinkedEmployeeForUser).toHaveBeenCalledWith({}, SANDBOX_ORG, "user-1");
    expect(fetchShiftRequestStories).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ employeeId: EMPLOYEE, showApprover: false }),
      expect.anything(),
    );
  });

  it("answers nothing to someone with no staff record", async () => {
    requireOrgPermissions.mockResolvedValue(authorized());
    fetchLinkedEmployeeForUser.mockResolvedValue(null);
    const { GET } = await import("./route");
    const response = await GET(get(week));
    expect(await response.json()).toEqual({ results: [], departed: [] });
    expect(fetchShiftRequestStories).not.toHaveBeenCalled();
  });

  it.each([
    ["no dates", `orgId=${REQUESTED_ORG}`],
    ["an end before the start", `orgId=${REQUESTED_ORG}&startDate=2026-12-12&endDate=2026-12-06`],
    ["more than 62 days", `orgId=${REQUESTED_ORG}&startDate=2026-01-01&endDate=2026-12-31`],
    ["a bad organization", "orgId=nope&startDate=2026-12-06&endDate=2026-12-12"],
  ])("refuses %s", async (_why, query) => {
    const { GET } = await import("./route");
    const response = await GET(get(query));
    expect(response.status).toBe(400);
    expect(requireOrgPermissions).not.toHaveBeenCalled();
  });

  it("passes an auth refusal through", async () => {
    requireOrgPermissions.mockResolvedValue({ response: new Response(null, { status: 403 }) });
    const { GET } = await import("./route");
    expect((await GET(get(week))).status).toBe(403);
  });

  it("answers 500 when the read fails", async () => {
    requireOrgPermissions.mockResolvedValue(authorized({ canEditShifts: true }));
    fetchShiftRequestStories.mockRejectedValue(new Error("boom"));
    const { GET } = await import("./route");
    expect((await GET(get(week))).status).toBe(500);
  });
});
