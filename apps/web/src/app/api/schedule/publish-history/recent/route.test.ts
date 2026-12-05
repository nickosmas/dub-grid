import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireOrgPermissions = vi.fn();
const organizationsSingle = vi.fn();
const publishHistoryOrder = vi.fn();
const publishHistoryLimit = vi.fn();
/** The second, baseline query: publications older than the result for the dates in question. */
const priorPeriodsLimit = vi.fn();
/** Approved requests' change rows (item 57b). */
const approvalChangesLimit = vi.fn();
const approvalChangeFilters: Array<[string, string, string]> = [];

const fetchHiddenStaffIds = vi.fn(async (..._args: unknown[]) => new Set<string>());
vi.mock("@/app/api/shared/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/api/shared/permissions")>()),
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
  fetchHiddenStaffIds: (...args: unknown[]) => fetchHiddenStaffIds(...args),
}));

import { GET } from "./route";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const ALL_VISIBLE = { showChangeDetails: true, showPublisher: true, showAbsenceNames: true };

function makeRequest(query: Record<string, string>) {
  const url = new URL("http://localhost/api/schedule/publish-history/recent");
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return new NextRequest(url);
}

function createServiceClient() {
  const serviceClient = {
    from: vi.fn((table: string) => {
      if (table === "organizations") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({ single: organizationsSingle })),
          })),
        };
      }
      if (table === "publish_history") {
        return {
          select: vi.fn((columns: string) => {
            if (columns === "start_date, end_date, published_at") {
              const builder = {
                eq: () => builder,
                lte: () => builder,
                gte: () => builder,
                lt: () => builder,
                order: () => builder,
                limit: priorPeriodsLimit,
              };
              return builder;
            }
            return {
              eq: vi.fn(() => ({
                gte: vi.fn(() => ({ order: publishHistoryOrder })),
                lte: vi.fn(() => ({
                  gte: vi.fn(() => ({ order: publishHistoryOrder })),
                })),
              })),
            };
          }),
        };
      }
      if (table === "shift_request_changes") {
        const builder = {
          select: () => builder,
          eq: () => builder,
          gte: (column: string, value: string) => {
            approvalChangeFilters.push(["gte", column, value]);
            return builder;
          },
          lte: (column: string, value: string) => {
            approvalChangeFilters.push(["lte", column, value]);
            return builder;
          },
          order: () => builder,
          limit: approvalChangesLimit,
        };
        return builder;
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };

  organizationsSingle.mockResolvedValue({ data: { timezone: "UTC" } });
  publishHistoryOrder.mockReturnValue({ limit: publishHistoryLimit });
  priorPeriodsLimit.mockResolvedValue({ data: [], error: null });
  approvalChangesLimit.mockResolvedValue({ data: [], error: null });
  approvalChangeFilters.length = 0;
  publishHistoryLimit.mockResolvedValue({
    data: [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        org_id: ORG_ID,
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

  return serviceClient;
}

describe("GET /api/schedule/publish-history/recent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns no entries and skips the publish_history query when there is no last-viewed baseline", async () => {
    const serviceClient = createServiceClient();
    requireOrgPermissions.mockResolvedValue({
      serviceClient,
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: ALL_VISIBLE,
    });

    const response = await GET(makeRequest({ orgId: ORG_ID }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ entries: [] });
    expect(serviceClient.from).not.toHaveBeenCalled();
  });

  it("leaves a hidden staff member's changes out of the banner and its count", async () => {
    const serviceClient = createServiceClient();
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
    publishHistoryLimit.mockResolvedValueOnce({
      data: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          org_id: ORG_ID,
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
      serviceClient,
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: ALL_VISIBLE,
    });

    const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
    const { entries } = await response.json();

    expect(entries[0].changeCount).toBe(1);
    expect(entries[0].changes.map((entry: { empId: string }) => entry.empId)).toEqual(["emp-1"]);
  });

  it("loads publish history since the given timestamp", async () => {
    const serviceClient = createServiceClient();
    requireOrgPermissions.mockResolvedValue({
      serviceClient,
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: { showChangeDetails: true, showPublisher: false, showAbsenceNames: true },
    });

    const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(serviceClient.from).toHaveBeenCalledWith("publish_history");
    expect(body.entries).toEqual([
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        // A viewer the organization hides the publisher from is not told who
        // published; the time and the changes are what the grid needs.
        publishedBy: null,
        startDate: "2026-05-04",
        endDate: "2026-05-10",
        changeCount: 1,
        changes: [
          {
            empId: "emp-1",
            date: "2026-05-04",
            kind: "new",
            isNewAddition: false,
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
          },
        ],
        noteChanges: [],
        publishedAt: "2026-05-06T17:00:00.000Z",
        requestId: null,
      },
    ]);
  });

  it("names the publisher for a caller who can publish", async () => {
    const serviceClient = createServiceClient();
    requireOrgPermissions.mockResolvedValue({
      serviceClient,
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true, canPublishSchedule: true },
      userClient: {},
      scheduleVisibility: ALL_VISIBLE,
    });

    const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.entries[0].publishedBy).toBe("22222222-2222-4222-8222-222222222222");
  });

  it("folds and withholds what changed from a viewer the organization hides it from", async () => {
    const serviceClient = createServiceClient();
    const worked = (shiftId: number) => ({
      kind: "worked",
      segments: [{ shiftId, jobId: 7, position: 0 }],
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId: null,
      fromRecurring: false,
    });
    const change = (
      empId: string,
      kind: string,
      from: ReturnType<typeof worked> | null,
      to: ReturnType<typeof worked> | null,
    ) => ({
      emp_id: empId,
      date: "2026-05-05",
      kind,
      from_state: from,
      to_state: to,
      from_absence_type_id: null,
      to_absence_type_id: null,
      updated_by: "editor-1",
      from_custom_start: null,
      from_custom_end: null,
      to_custom_start: null,
      to_custom_end: null,
    });
    const entry = (id: string, publishedAt: string, changes: ReturnType<typeof change>[]) => ({
      id,
      org_id: ORG_ID,
      published_by: "22222222-2222-4222-8222-222222222222",
      start_date: "2026-05-04",
      end_date: "2026-05-10",
      change_count: changes.length,
      schedule_publish_changes: changes,
      published_at: publishedAt,
    });
    publishHistoryLimit.mockResolvedValueOnce({
      data: [
        entry("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "2026-05-07T17:00:00.000Z", [
          change("emp-reverted", "modified", worked(2), worked(1)),
          change("emp-added", "modified", worked(1), worked(2)),
        ]),
        entry("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "2026-05-06T17:00:00.000Z", [
          change("emp-reverted", "modified", worked(1), worked(2)),
          change("emp-added", "new", null, worked(1)),
        ]),
      ],
      error: null,
    });
    requireOrgPermissions.mockResolvedValue({
      serviceClient,
      orgId: ORG_ID,
      actor: { id: "user-1" },
      permissions: { canViewSchedule: true },
      userClient: {},
      scheduleVisibility: {
        showChangeDetails: false,
        showPublisher: false,
        showAbsenceNames: true,
      },
    });

    const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
    const { entries } = await response.json();

    // A shift edited and edited back is no change at all; one the period's
    // first publish put on the day and then edited reads Changed, from what
    // that publish showed. Neither row carries the earlier shift or its editor.
    for (const current of entries) {
      expect(current.publishedBy).toBeNull();
      expect(current.changes).toHaveLength(1);
      expect(current.changes[0]).toMatchObject({
        empId: "emp-added",
        kind: "modified",
        detailsHidden: true,
        fromState: null,
        updatedBy: null,
      });
    }
    expect(entries[0].changes[0].toState).toEqual(worked(2));
  });

  it("returns published note changes separately from cell changes", async () => {
    const serviceClient = createServiceClient();
    publishHistoryLimit.mockResolvedValue({
      data: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          org_id: ORG_ID,
          published_by: "22222222-2222-4222-8222-222222222222",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          change_count: 2,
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
      scheduleVisibility: ALL_VISIBLE,
    });

    const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
    const body = await response.json();

    // A note row carries no cell state, so it must not reach the shift-change
    // paths — or it lands on the grid as a "New" with nothing in it.
    expect(body.entries[0].changes).toEqual([]);
    expect(body.entries[0].noteChanges).toEqual([
      {
        empId: "emp-1",
        date: "2026-05-04",
        kind: "new",
        // Only publication of this period, so the note is baseline, not an
        // addition — the same rule its neighbouring shifts follow.
        isNewAddition: false,
        indicatorTypeId: 7,
        focusAreaId: 3,
        indicatorName: "Float",
        indicatorColor: "#ff0000",
        updatedBy: null,
      },
    ]);
  });

  it("marks a note added by a later publish of an already-published date", async () => {
    const serviceClient = createServiceClient();
    const noteRow = {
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
    };
    publishHistoryLimit.mockResolvedValue({
      data: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          org_id: ORG_ID,
          published_by: "22222222-2222-4222-8222-222222222222",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          change_count: 1,
          schedule_publish_changes: [noteRow],
          published_at: "2026-05-07T17:00:00.000Z",
        },
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          org_id: ORG_ID,
          published_by: "22222222-2222-4222-8222-222222222222",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          change_count: 0,
          schedule_publish_changes: [],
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
      scheduleVisibility: ALL_VISIBLE,
    });

    const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
    const body = await response.json();

    expect(body.entries[0].noteChanges[0].isNewAddition).toBe(true);
  });

  it("marks a cell added to a week first published before the last visit as an addition", async () => {
    const serviceClient = createServiceClient();
    publishHistoryLimit.mockResolvedValue({
      data: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          org_id: ORG_ID,
          published_by: "22222222-2222-4222-8222-222222222222",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          change_count: 1,
          schedule_publish_changes: [
            {
              emp_id: "emp-1",
              date: "2026-05-06",
              kind: "new",
              from_state: null,
              to_state: { kind: "worked", segments: [{ shiftId: 1, jobId: 10, position: 0 }] },
              from_absence_type_id: null,
              to_absence_type_id: null,
              updated_by: null,
              from_custom_start: null,
              from_custom_end: null,
              to_custom_start: null,
              to_custom_end: null,
            },
          ],
          published_at: "2026-05-07T17:00:00.000Z",
        },
      ],
      error: null,
    });
    // The week's first publication predates `since`, so it is not in the
    // result; the baseline query is what knows about it.
    priorPeriodsLimit.mockResolvedValue({
      data: [
        {
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          published_at: "2026-05-01T09:00:00.000Z",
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
      scheduleVisibility: ALL_VISIBLE,
    });

    const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
    const body = await response.json();

    expect(body.entries[0].changes[0].isNewAddition).toBe(true);
    expect(priorPeriodsLimit).toHaveBeenCalledTimes(1);
  });

  it("skips the baseline query when every new change already has an older covering row", async () => {
    const serviceClient = createServiceClient();
    publishHistoryLimit.mockResolvedValue({
      data: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          org_id: ORG_ID,
          published_by: "22222222-2222-4222-8222-222222222222",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          change_count: 1,
          schedule_publish_changes: [
            {
              emp_id: "emp-1",
              date: "2026-05-06",
              kind: "new",
              from_state: null,
              to_state: { kind: "worked", segments: [{ shiftId: 1, jobId: 10, position: 0 }] },
              from_absence_type_id: null,
              to_absence_type_id: null,
              updated_by: null,
              from_custom_start: null,
              from_custom_end: null,
              to_custom_start: null,
              to_custom_end: null,
            },
          ],
          published_at: "2026-05-07T17:00:00.000Z",
        },
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          org_id: ORG_ID,
          published_by: "22222222-2222-4222-8222-222222222222",
          start_date: "2026-05-04",
          end_date: "2026-05-10",
          change_count: 0,
          schedule_publish_changes: [],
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
      scheduleVisibility: ALL_VISIBLE,
    });

    const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
    const body = await response.json();

    expect(body.entries[0].changes[0].isNewAddition).toBe(true);
    expect(priorPeriodsLimit).not.toHaveBeenCalled();
  });

  describe("approved requests (item 57b)", () => {
    const REQUEST_ID = "33333333-3333-4333-8333-333333333333";
    const APPROVER_ID = "44444444-4444-4444-8444-444444444444";
    const approvalRow = (empId: string, date: string, kind: string) => ({
      shift_request_id: REQUEST_ID,
      approved_by: APPROVER_ID,
      approved_at: "2026-05-07T09:00:00.000Z",
      emp_id: empId,
      date,
      kind,
      from_state: null,
      to_state: null,
      from_absence_type_id: null,
      to_absence_type_id: null,
      updated_by: APPROVER_ID,
      from_custom_start: null,
      from_custom_end: null,
      to_custom_start: null,
      to_custom_end: null,
      shift_requests: {
        type: "pickup",
        requester_emp_id: "emp-3",
        target_emp_id: "emp-2",
        parent_request_id: null,
      },
    });
    const signedIn = (serviceClient: unknown, scheduleVisibility = ALL_VISIBLE) =>
      requireOrgPermissions.mockResolvedValue({
        serviceClient,
        orgId: ORG_ID,
        actor: { id: "user-1" },
        permissions: { canViewSchedule: true },
        userClient: {},
        scheduleVisibility,
      });

    it("returns one entry per approved request, newest first, beside the publishes", async () => {
      const serviceClient = createServiceClient();
      approvalChangesLimit.mockResolvedValue({
        data: [
          approvalRow("emp-2", "2026-05-08", "new"),
          approvalRow("emp-3", "2026-05-08", "deleted"),
        ],
        error: null,
      });
      signedIn(serviceClient);

      const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
      const { entries } = await response.json();

      expect(entries.map((entry: { requestId: string | null }) => entry.requestId)).toEqual([
        REQUEST_ID,
        null,
      ]);
      expect(entries[0]).toMatchObject({
        id: REQUEST_ID,
        publishedBy: APPROVER_ID,
        publishedAt: "2026-05-07T09:00:00.000Z",
        startDate: "2026-05-08",
        endDate: "2026-05-08",
        changeCount: 2,
      });
      expect(entries[0].changes.map((change: { empId: string }) => change.empId)).toEqual([
        "emp-2",
        "emp-3",
      ]);
      expect(entries[0].changes[0].approvedRequest).toEqual({
        requestId: REQUEST_ID,
        type: "pickup",
        requesterEmpId: "emp-3",
        targetEmpId: "emp-2",
        fromCallOff: false,
      });
      expect(entries[1].changes[0].approvedRequest).toBeUndefined();
      expect(approvalChangeFilters).toEqual([["gte", "approved_at", "2026-05-05T00:00:00.000Z"]]);
    });

    it("keeps a request whose changed days fall in the date range", async () => {
      const serviceClient = createServiceClient();
      signedIn(serviceClient);

      await GET(
        makeRequest({
          orgId: ORG_ID,
          includeCurrent: "true",
          startDate: "2026-05-03",
          endDate: "2026-05-09",
        }),
      );

      expect(approvalChangeFilters).toEqual([
        ["gte", "date", "2026-05-03"],
        ["lte", "date", "2026-05-09"],
      ]);
    });

    it("hides the approver from a viewer the organization hides the publisher from", async () => {
      const serviceClient = createServiceClient();
      approvalChangesLimit.mockResolvedValue({
        data: [approvalRow("emp-2", "2026-05-08", "new")],
        error: null,
      });
      signedIn(serviceClient, { ...ALL_VISIBLE, showPublisher: false });

      const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
      const { entries } = await response.json();

      expect(entries[0].publishedBy).toBeNull();
      expect(entries[0].changes[0].updatedBy).toBeNull();
    });

    it("leaves out an approval that only changed hidden staff", async () => {
      const serviceClient = createServiceClient();
      approvalChangesLimit.mockResolvedValue({
        data: [approvalRow("emp-hidden", "2026-05-08", "new")],
        error: null,
      });
      fetchHiddenStaffIds.mockResolvedValueOnce(new Set(["emp-hidden"]));
      signedIn(serviceClient);

      const response = await GET(makeRequest({ orgId: ORG_ID, since: "2026-05-05T00:00:00.000Z" }));
      const { entries } = await response.json();

      expect(entries.map((entry: { requestId: string | null }) => entry.requestId)).toEqual([null]);
    });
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
