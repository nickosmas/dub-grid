import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireOrgPermissions = vi.fn();
const publishHistoryRange = vi.fn();
const publishHistoryOrder = vi.fn();
const publishHistoryEq = vi.fn();
const profilesIn = vi.fn();
const deletedAccountsIn = vi.fn(async (..._args: unknown[]) => ({
  data: [] as unknown[],
  error: null,
}));
const priorPeriodsLimit = vi.fn();

const fetchHiddenStaffIds = vi.fn(async (..._args: unknown[]) => new Set<string>());
vi.mock("@/app/api/shared/permissions", () => ({
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
  fetchHiddenStaffIds: (...args: unknown[]) => fetchHiddenStaffIds(...args),
}));

import { GET } from "./route";

const ORG_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest(query: Record<string, string>) {
  const url = new URL("http://localhost/api/schedule/publish-history");
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return new NextRequest(url);
}

function createServiceClient() {
  const serviceClient = {
    from: vi.fn((table: string) => {
      if (table === "publish_history") {
        return {
          select: vi.fn(() => ({
            eq: publishHistoryEq,
          })),
        };
      }
      if (table === "profiles") {
        return {
          select: vi.fn(() => ({
            in: profilesIn,
          })),
        };
      }
      if (["employees", "organizations", "absence_types"].includes(table)) {
        const rows = table === "employees" ? [{ id: "emp-2" }] : [];
        const query = {
          eq: () => query,
          maybeSingle: async () => ({ data: null, error: null }),
          then: (resolve: (value: unknown) => unknown) => resolve({ data: rows, error: null }),
        };
        return { select: vi.fn(() => query) };
      }
      if (table === "deleted_accounts") {
        return { select: vi.fn(() => ({ in: deletedAccountsIn })) };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };

  // The page reads select-eq-order-range; the first-publication lookup
  // reads select-eq-lte-gte-lt-order-limit.
  const priorQuery = {
    lte: () => priorQuery,
    gte: () => priorQuery,
    lt: () => priorQuery,
    order: () => priorQuery,
    limit: priorPeriodsLimit,
  };
  publishHistoryEq.mockReturnValue({
    order: publishHistoryOrder,
    lte: () => priorQuery,
  });
  publishHistoryOrder.mockReturnValue({
    range: publishHistoryRange,
  });

  return serviceClient;
}

describe("GET /api/schedule/publish-history", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    publishHistoryRange.mockResolvedValue({
      data: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          published_by: "22222222-2222-4222-8222-222222222222",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          change_count: 1,
          schedule_publish_changes: [
            {
              emp_id: "emp-1",
              date: "2026-05-04",
              kind: "new",
              from_state: null,
              to_state: null,
              from_absence_type_id: null,
              to_absence_type_id: null,
              updated_by: null,
              from_custom_start: null,
              from_custom_end: null,
              to_custom_start: null,
              to_custom_end: null,
            },
          ],
          published_at: "2026-05-06T17:00:00.000Z",
        },
      ],
      error: null,
    });
    priorPeriodsLimit.mockResolvedValue({ data: [], error: null });
    profilesIn.mockResolvedValue({
      data: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          first_name: "Rae",
          last_name: "Wong",
        },
      ],
      error: null,
    });
  });

  it("leaves a hidden staff member's changes out of the list and its count", async () => {
    const change = (empId: string) => ({
      emp_id: empId,
      date: "2026-05-04",
      kind: "new",
      from_state: null,
      to_state: null,
      from_absence_type_id: null,
      to_absence_type_id: null,
      updated_by: null,
      from_custom_start: null,
      from_custom_end: null,
      to_custom_start: null,
      to_custom_end: null,
    });
    publishHistoryRange.mockResolvedValueOnce({
      data: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          published_by: "22222222-2222-4222-8222-222222222222",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          change_count: 2,
          schedule_publish_changes: [change("emp-1"), change("emp-qa")],
          published_at: "2026-05-06T17:00:00.000Z",
        },
      ],
      error: null,
    });
    fetchHiddenStaffIds.mockResolvedValueOnce(new Set(["emp-qa"]));
    requireOrgPermissions.mockResolvedValue({
      serviceClient: createServiceClient(),
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
    });

    const body = await (await GET(makeRequest({ orgId: ORG_ID }))).json();

    expect(body.entries[0].changeCount).toBe(1);
    expect(body.entries[0].changes.map((entry: { empId: string }) => entry.empId)).toEqual([
      "emp-1",
    ]);
  });

  it("keeps absence names from staff where the organization hides them", async () => {
    publishHistoryRange.mockResolvedValueOnce({
      data: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          published_by: "22222222-2222-4222-8222-222222222222",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          change_count: 1,
          schedule_publish_changes: [
            {
              emp_id: "emp-1",
              date: "2026-05-04",
              kind: "new",
              from_state: null,
              to_state: null,
              from_absence_type_id: null,
              to_absence_type_id: 4242,
              updated_by: null,
              from_custom_start: null,
              from_custom_end: null,
              to_custom_start: null,
              to_custom_end: null,
            },
          ],
          published_at: "2026-05-06T17:00:00.000Z",
        },
      ],
      error: null,
    });
    requireOrgPermissions.mockResolvedValue({
      serviceClient: createServiceClient(),
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: false },
    });

    const text = await (await GET(makeRequest({ orgId: ORG_ID }))).text();

    expect(JSON.parse(text).entries).toHaveLength(1);
    expect(text).not.toContain("4242");
  });

  it("loads authorized publish history through org-scoped service queries", async () => {
    const serviceClient = createServiceClient();
    requireOrgPermissions.mockResolvedValue({
      serviceClient,
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
    });

    const response = await GET(makeRequest({ orgId: ORG_ID, limit: "5", offset: "10" }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(requireOrgPermissions).toHaveBeenCalledTimes(1);
    expect(serviceClient.from).toHaveBeenCalledWith("publish_history");
    expect(publishHistoryEq).toHaveBeenCalledWith("org_id", ORG_ID);
    expect(publishHistoryOrder).toHaveBeenCalledWith("published_at", {
      ascending: false,
    });
    expect(publishHistoryRange).toHaveBeenCalledWith(10, 14);
    expect(serviceClient.from).toHaveBeenCalledWith("profiles");
    expect(profilesIn).toHaveBeenCalledWith("id", ["22222222-2222-4222-8222-222222222222"]);
    expect(body.entries).toEqual([
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        publishedBy: "22222222-2222-4222-8222-222222222222",
        publishedByName: "Rae Wong",
        startDate: "2026-05-04",
        endDate: "2026-05-10",
        changeCount: 1,
        changes: [
          {
            empId: "emp-1",
            date: "2026-05-04",
            kind: "new",
            fromState: null,
            toState: null,
            fromAbsenceTypeId: null,
            toAbsenceTypeId: null,
            fromRestOfDayAbsenceTypeId: null,
            toRestOfDayAbsenceTypeId: null,
            updatedBy: null,
            fromCustomStart: null,
            fromCustomEnd: null,
            toCustomStart: null,
            toCustomEnd: null,
            isNewAddition: false,
          },
        ],
        noteChanges: [],
        publishedAt: "2026-05-06T17:00:00.000Z",
      },
    ]);
  });

  it("tells a period's first publication from a later addition, as Show on grid needs", async () => {
    requireOrgPermissions.mockResolvedValue({
      serviceClient: createServiceClient(),
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
    });
    const first = await (await GET(makeRequest({ orgId: ORG_ID }))).json();
    expect(first.entries[0].changes[0].isNewAddition).toBe(false);

    // An older publish on another page already covered May 4.
    priorPeriodsLimit.mockResolvedValueOnce({
      data: [
        { start_date: "2026-05-03", end_date: "2026-05-09", published_at: "2026-05-01T12:00:00Z" },
      ],
      error: null,
    });
    const later = await (await GET(makeRequest({ orgId: ORG_ID }))).json();
    expect(later.entries[0].changes[0].isNewAddition).toBe(true);
  });

  it("returns a note-only publish as a note change rather than an empty entry", async () => {
    const serviceClient = createServiceClient();
    publishHistoryRange.mockResolvedValueOnce({
      data: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          published_by: "22222222-2222-4222-8222-222222222222",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          change_count: 1,
          schedule_publish_changes: [
            {
              emp_id: "emp-1",
              date: "2026-05-04",
              kind: "new",
              from_state: null,
              to_state: {
                type: "note",
                indicatorTypeId: 7,
                focusAreaId: 3,
                indicatorName: "Float",
                indicatorColor: "#ff0000",
              },
              from_absence_type_id: null,
              to_absence_type_id: null,
              updated_by: null,
              from_custom_start: null,
              from_custom_end: null,
              to_custom_start: null,
              to_custom_end: null,
            },
          ],
          published_at: "2026-05-06T17:00:00.000Z",
        },
      ],
      error: null,
    });
    requireOrgPermissions.mockResolvedValue({
      serviceClient,
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
    });

    const response = await GET(makeRequest({ orgId: ORG_ID }));
    const body = await response.json();

    expect(body.entries[0].changes).toEqual([]);
    expect(body.entries[0].noteChanges).toEqual([
      expect.objectContaining({ empId: "emp-1", kind: "new", indicatorName: "Float" }),
    ]);
  });

  it("still names a publisher whose account was deleted", async () => {
    const serviceClient = createServiceClient();
    profilesIn.mockResolvedValueOnce({ data: [], error: null });
    deletedAccountsIn.mockImplementationOnce(async (_column, ids) => ({
      data: (ids as string[]).map((id) => ({
        user_id: id,
        first_name: "Lee",
        last_name: "Leaver",
      })),
      error: null,
    }));
    requireOrgPermissions.mockResolvedValue({
      serviceClient,
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
    });

    const body = await (await GET(makeRequest({ orgId: ORG_ID }))).json();

    expect(body.entries[0].publishedByName).toBe("Lee Leaver");
  });

  it("falls back to Unknown when a publisher profile is missing", async () => {
    const serviceClient = createServiceClient();
    profilesIn.mockResolvedValueOnce({ data: [], error: null });
    requireOrgPermissions.mockResolvedValue({
      serviceClient,
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
    });

    const response = await GET(makeRequest({ orgId: ORG_ID }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.entries[0].publishedByName).toBe("Unknown");
  });

  it("admits management capabilities and refuses plain schedule viewers", async () => {
    const serviceClient = createServiceClient();
    requireOrgPermissions.mockResolvedValue({
      serviceClient,
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
    });

    await GET(makeRequest({ orgId: ORG_ID }));

    // The gate itself is mocked, so evaluate the predicate the route handed it.
    const isAllowed = requireOrgPermissions.mock.calls[0][2] as (
      permissions: Record<string, boolean>,
    ) => boolean;

    // Regular staff: canViewSchedule is true for every authenticated member, so
    // it can't be the gate here. Who published what is a management record.
    expect(isAllowed({ canViewSchedule: true, canViewDashboardAnalytics: false })).toBe(false);

    // authz derives canViewDashboardAnalytics from canEditShifts,
    // canManageEmployees, canPublishSchedule and canApproveShiftRequests, so
    // every scheduler, publisher, approver and staff manager still qualifies.
    expect(isAllowed({ canViewSchedule: true, canViewDashboardAnalytics: true })).toBe(true);
    expect(isAllowed({ isSuperAdmin: true })).toBe(true);
    expect(isAllowed({ isGridmaster: true })).toBe(true);
  });

  it("does not authorize invalid queries", async () => {
    const response = await GET(makeRequest({ orgId: "not-a-uuid" }));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ error: API_ERRORS.INVALID_REQUEST });
    expect(requireOrgPermissions).not.toHaveBeenCalled();
  });

  it("returns permission responses from the org gate", async () => {
    requireOrgPermissions.mockResolvedValue({
      response: NextResponse.json({ error: "Insufficient permissions" }, { status: 403 }),
    });

    const response = await GET(makeRequest({ orgId: ORG_ID }));
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body).toEqual({ error: "Insufficient permissions" });
  });
});
