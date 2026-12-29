import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const validateCsrfOrigin = vi.fn();
const requireOrgPermissions = vi.fn();
const dispatchNotificationEvent = vi.fn();
const settleShiftRequest = vi.fn();
const afterResponse: Array<() => unknown> = [];

async function runAfterResponse() {
  for (const callback of afterResponse.splice(0)) await callback();
}

const fetchHiddenStaffIds = vi.fn(async (..._args: unknown[]) => new Set<string>());
vi.mock("@/lib/csrf", () => ({
  validateCsrfOrigin: (req: NextRequest) => validateCsrfOrigin(req),
}));

// A sandbox session reads its own copy of the organization, whatever id it sends.
const resolveEffectiveOrgId = vi.fn(
  async (_req: unknown, _userId: string, orgId: string): Promise<string> => orgId,
);
vi.mock("@/app/api/shared/permissions", () => ({
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
  fetchHiddenStaffIds: (...args: unknown[]) => fetchHiddenStaffIds(...args),
  resolveEffectiveOrgId: (req: unknown, userId: string, orgId: string) =>
    resolveEffectiveOrgId(req, userId, orgId),
}));

vi.mock("@/lib/api-auth", () => ({
  requireAuthenticatedUser: async () => ({ user: { id: "actor-user" } }),
}));

vi.mock("@/app/api/shared/schedule", () => ({
  fetchSegmentResolutionMaps: async () => ({
    assignmentIdByPair: new Map(),
    segmentCompatibility: null,
  }),
}));

vi.mock("@/features/notifications/server", () => ({
  dispatchNotificationEventAfterResponse: (...args: unknown[]) => {
    afterResponse.push(() => dispatchNotificationEvent(...args));
  },
}));

vi.mock("@/features/schedule/server/settle-shift-request", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/schedule/server/settle-shift-request")>()),
  settleShiftRequest: (...args: unknown[]) => settleShiftRequest(...args),
}));

const loadRequestWorkLimits = vi.fn();
vi.mock("@/features/schedule/server/request-work-limits", () => ({
  loadRequestWorkLimits: (...args: unknown[]) => loadRequestWorkLimits(...args),
}));

import { POST } from "./route";
import { resolvedWithinClause } from "./history";

describe("POST /api/schedule/requests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    afterResponse.length = 0;
    validateCsrfOrigin.mockReturnValue(null);
  });

  it("rejects CSRF failures before parsing, auth, or notification work", async () => {
    validateCsrfOrigin.mockReturnValueOnce(
      NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    );
    const request = new NextRequest("http://localhost/api/schedule/requests", {
      method: "POST",
      body: "{",
    });

    const response = await POST(request);

    expect(response.status).toBe(403);
    expect(requireOrgPermissions).not.toHaveBeenCalled();
    expect(dispatchNotificationEvent).not.toHaveBeenCalled();
  });

  const ORG_ID = "11111111-1111-4111-8111-111111111111";
  const MY_EMP_ID = "22222222-2222-4222-8222-222222222222";

  function chainableQuery(result: { data: unknown; error: unknown }) {
    const query: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const method of ["select", "eq", "gt", "gte", "lte", "is", "or", "in", "order", "range"]) {
      query[method] = vi.fn(() => query);
    }
    query.maybeSingle = vi.fn(async () => result);
    (query as unknown as { then: unknown }).then = (resolve: (v: unknown) => void) =>
      resolve(result);
    return query;
  }

  function mockFetchContext(permissions: Record<string, boolean>) {
    const requestsQuery = chainableQuery({ data: [], error: null });
    const employeesQuery = chainableQuery({ data: { id: MY_EMP_ID }, error: null });
    // As the real gate does, the organization it answers for is the one asked about.
    requireOrgPermissions.mockImplementation(async (_req: unknown, orgId: string) => ({
      serviceClient: {
        from: (table: string) => (table === "employees" ? employeesQuery : requestsQuery),
      },
      actor: { id: "actor-user" },
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
      orgId,
      permissions,
    }));
    return requestsQuery;
  }

  function fetchRequest() {
    return new NextRequest("http://localhost/api/schedule/requests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "fetchShiftRequests",
        orgId: ORG_ID,
        assignmentLabels: [],
      }),
    });
  }

  it("scopes a staff caller to their own requests plus the open pickup pool", async () => {
    const requestsQuery = mockFetchContext({
      isGridmaster: false,
      isSuperAdmin: false,
      canManageEmployees: false,
      canApproveShiftRequests: false,
      canEditShifts: false,
      canViewSchedule: true,
    });

    const response = await POST(fetchRequest());

    expect(response.status).toBe(200);
    const filters = requestsQuery.or.mock.calls.map((call) => call[0] as string);
    expect(filters).toHaveLength(1);
    // Their own requests, either side of a swap, and nothing else.
    expect(filters[0]).toContain(`requester_emp_id.eq.${MY_EMP_ID}`);
    expect(filters[0]).toContain(`target_emp_id.eq.${MY_EMP_ID}`);
    // Plus the volunteer pool, or the Available shifts tab would come up empty.
    expect(filters[0]).toContain("and(type.eq.pickup,status.eq.open,target_emp_id.is.null)");
  });

  it("tells a staff caller which days other people's waiting requests hold, and nothing else", async () => {
    const waiting = chainableQuery({
      data: [
        {
          requester_emp_id: "ana",
          requester_shift_date: "2026-11-02",
          target_emp_id: "ben",
          target_shift_date: "2026-11-04",
        },
        {
          requester_emp_id: "cy",
          requester_shift_date: "2026-11-03",
          target_emp_id: null,
          target_shift_date: null,
        },
        {
          requester_emp_id: "emp-qa",
          requester_shift_date: "2026-11-05",
          target_emp_id: null,
          target_shift_date: null,
        },
      ],
      error: null,
    });
    fetchHiddenStaffIds.mockResolvedValueOnce(new Set(["emp-qa"]));
    requireOrgPermissions.mockResolvedValueOnce({
      serviceClient: { from: () => waiting },
      actor: { id: "actor-user" },
      orgId: ORG_ID,
      permissions: { canViewSchedule: true },
    });

    const response = await POST(
      new NextRequest("http://localhost/api/schedule/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "fetchWaitingRequestDays", orgId: ORG_ID }),
      }),
    );

    expect(await response.json()).toEqual({
      days: ["ana_2026-11-02", "ben_2026-11-04", "cy_2026-11-03"],
    });
    expect(waiting.in).toHaveBeenCalledWith("status", ["open", "pending_approval"]);
    expect(waiting.eq).toHaveBeenCalledWith("org_id", ORG_ID);
    // One past its end holds no day, even before the cleanup marks it (F-313).
    expect(waiting.gt).toHaveBeenCalledWith("expires_at", expect.any(String));
  });

  it("keeps a staff caller's history to their own requests, whoever they ask about", async () => {
    const requestsQuery = mockFetchContext({
      isGridmaster: false,
      isSuperAdmin: false,
      canManageEmployees: false,
      canApproveShiftRequests: false,
      canEditShifts: false,
      canViewSchedule: true,
    });
    const someoneElse = "33333333-3333-4333-8333-333333333333";

    const response = await POST(
      new NextRequest("http://localhost/api/schedule/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "fetchShiftRequests",
          orgId: ORG_ID,
          assignmentLabels: [],
          status: ["approved", "rejected", "cancelled", "expired"],
          empId: someoneElse,
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(requestsQuery.in).toHaveBeenCalledWith("status", [
      "approved",
      "rejected",
      "cancelled",
      "expired",
    ]);
    // Each `or` narrows the one before: the caller's own scope comes first,
    // and an `empId` can only narrow it further, never widen it.
    const filters = requestsQuery.or.mock.calls.map((call) => call[0] as string);
    expect(filters[0]).toBe(
      `requester_emp_id.eq.${MY_EMP_ID},target_emp_id.eq.${MY_EMP_ID},and(type.eq.pickup,status.eq.open,target_emp_id.is.null)`,
    );
    expect(filters[1]).toBe(`requester_emp_id.eq.${someoneElse},target_emp_id.eq.${someoneElse}`);
  });

  it("reads every request past the database's row cap, newest first (F-172)", async () => {
    const requestsQuery = mockFetchContext({ canViewSchedule: true, isSuperAdmin: true });
    const row = (n: number) => ({
      id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      org_id: ORG_ID,
      type: "pickup",
      status: "approved",
      requester_emp_id: MY_EMP_ID,
      target_emp_id: null,
      requester_shift_date: "2026-11-01",
      requester_state: {
        kind: "absence",
        segments: [],
        absenceTypeId: 1,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      created_at: "2026-11-01T00:00:00Z",
      requester: { first_name: "Ada", last_name: "Lane" },
      target: null,
    });
    const all = Array.from({ length: 1002 }, (_, n) => row(n));
    let page: unknown[] = [];
    requestsQuery.range.mockImplementation((from: number, to: number) => {
      page = all.slice(from, to + 1);
      return requestsQuery;
    });
    (requestsQuery as unknown as { then: unknown }).then = (resolve: (v: unknown) => void) =>
      resolve({ data: page, error: null });

    const response = await POST(fetchRequest());

    expect(response.status).toBe(200);
    const body = (await response.json()) as { requests: unknown[] };
    expect(body.requests).toHaveLength(1002);
    expect(requestsQuery.range.mock.calls).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499],
    ]);
    expect(requestsQuery.order).toHaveBeenCalledWith("created_at", { ascending: false });
    expect(requestsQuery.order).toHaveBeenCalledWith("id", { ascending: false });
  });

  it("reads a sandbox session's requests from its sandbox, not the id it sent", async () => {
    const sandboxOrgId = "44444444-4444-4444-8444-444444444444";
    resolveEffectiveOrgId.mockResolvedValueOnce(sandboxOrgId);
    const requestsQuery = mockFetchContext({ canViewSchedule: true });

    const response = await POST(fetchRequest());

    expect(response.status).toBe(200);
    expect(requireOrgPermissions).toHaveBeenCalledWith(
      expect.anything(),
      sandboxOrgId,
      expect.any(Function),
    );
    expect(requestsQuery.eq).toHaveBeenCalledWith("org_id", sandboxOrgId);
    expect(requestsQuery.eq).not.toHaveBeenCalledWith("org_id", ORG_ID);
  });

  it("leaves an approver's fetch unscoped", async () => {
    const requestsQuery = mockFetchContext({
      isGridmaster: false,
      isSuperAdmin: false,
      canManageEmployees: false,
      canApproveShiftRequests: true,
      canEditShifts: false,
      canViewSchedule: true,
    });

    const response = await POST(fetchRequest());

    expect(response.status).toBe(200);
    expect(requestsQuery.or).not.toHaveBeenCalled();
  });

  it("leaves out requests a hidden staff member made or is the target of", async () => {
    const request = (id: string, requester: string, target: string | null) => ({
      id,
      org_id: ORG_ID,
      type: target ? "swap" : "callout",
      status: "pending",
      requester_emp_id: requester,
      requester_shift_date: "2026-10-20",
      requester_state: {
        kind: "absence",
        segments: [],
        absenceTypeId: 1,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      target_emp_id: target,
      target_shift_date: null,
      target_state: null,
      created_at: "2026-10-19T00:00:00.000Z",
      updated_at: "2026-10-19T00:00:00.000Z",
      expires_at: "2026-10-27T00:00:00.000Z",
      requester: { first_name: "A", last_name: "B" },
      target: null,
    });
    const requestsQuery = mockFetchContext({ isGridmaster: false, canApproveShiftRequests: true });
    (requestsQuery as unknown as { then: unknown }).then = (resolve: (v: unknown) => void) =>
      resolve({
        data: [
          request("r-1", "emp-1", null),
          request("r-2", "emp-qa", null),
          request("r-3", "emp-1", "emp-qa"),
        ],
        error: null,
      });
    fetchHiddenStaffIds.mockResolvedValueOnce(new Set(["emp-qa"]));

    const response = await POST(fetchRequest());

    expect(response.status).toBe(200);
    const { requests } = (await response.json()) as { requests: Array<{ id: string }> };
    expect(requests.map((entry) => entry.id)).toEqual(["r-1"]);
  });

  it("never sends the note left on a request that is open again", async () => {
    const row = (id: string, status: string) => ({
      id,
      org_id: ORG_ID,
      type: "pickup",
      status,
      requester_emp_id: "emp-1",
      requester_shift_date: "2026-10-20",
      requester_state: {
        kind: "absence",
        segments: [],
        absenceTypeId: 1,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      target_emp_id: null,
      target_shift_date: null,
      target_state: null,
      admin_note: "You've missed two shifts",
      created_at: "2026-10-19T00:00:00.000Z",
      updated_at: "2026-10-19T00:00:00.000Z",
      expires_at: "2026-10-27T00:00:00.000Z",
      requester: { first_name: "A", last_name: "B" },
      target: null,
    });
    const requestsQuery = mockFetchContext({ canApproveShiftRequests: true });
    (requestsQuery as unknown as { then: unknown }).then = (resolve: (v: unknown) => void) =>
      resolve({ data: [row("r-1", "open"), row("r-2", "rejected")], error: null });

    const response = await POST(fetchRequest());

    const { requests } = (await response.json()) as {
      requests: Array<{ id: string; adminNote: string | null }>;
    };
    expect(requests.map(({ id, adminNote }) => [id, adminNote])).toEqual([
      ["r-1", null],
      ["r-2", "You've missed two shifts"],
    ]);
  });

  describe("when Settings hides the open shifts call-offs leave", () => {
    const NOT_A_CALLOFF_SHIFT = "parent_request_id.is.null,status.neq.open";

    async function filtersFor(permissions: Record<string, boolean>, calloff = "hidden") {
      const requestsQuery = mockFetchContext(permissions);
      requestsQuery.maybeSingle.mockResolvedValue({
        data: { open_shift_visibility: { coverageGap: "matched", calloff } },
        error: null,
      });
      const response = await POST(fetchRequest());
      expect(response.status).toBe(200);
      return requestsQuery.or.mock.calls.map((call) => call[0] as string);
    }

    it("leaves them out for staff and for approvers who don't staff the schedule", async () => {
      expect(await filtersFor({ canViewSchedule: true })).toContain(NOT_A_CALLOFF_SHIFT);
      expect(await filtersFor({ canApproveShiftRequests: true })).toEqual([NOT_A_CALLOFF_SHIFT]);
    });

    it("keeps them for whoever staffs the schedule, and when the setting shows them", async () => {
      expect(await filtersFor({ canEditShifts: true })).toEqual([]);
      expect(await filtersFor({ canViewSchedule: true }, "matched")).not.toContain(
        NOT_A_CALLOFF_SHIFT,
      );
    });
  });

  it("falls back to the open pool for a caller with no employee record", async () => {
    const requestsQuery = chainableQuery({ data: [], error: null });
    const employeesQuery = chainableQuery({ data: null, error: null });
    requireOrgPermissions.mockImplementation(async () => ({
      serviceClient: {
        from: (table: string) => (table === "employees" ? employeesQuery : requestsQuery),
      },
      actor: { id: "actor-user" },
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
      orgId: ORG_ID,
      permissions: { canViewSchedule: true },
    }));

    const response = await POST(fetchRequest());

    expect(response.status).toBe(200);
    // A management-only account is on nobody's schedule, so "mine" matches
    // nothing and the clause must not degenerate into an unscoped fetch.
    expect(requestsQuery.or).toHaveBeenCalledWith(
      "and(type.eq.pickup,status.eq.open,target_emp_id.is.null)",
    );
  });

  it("captures the pre-resolve target_emp_id and forwards it to the notification dispatch", async () => {
    const REQUEST_ID = "33333333-3333-4333-8333-333333333333";
    const CLAIMANT_EMP_ID = "44444444-4444-4444-8444-444444444444";
    const shiftRequestsQuery = chainableQuery({
      data: { target_emp_id: CLAIMANT_EMP_ID },
      error: null,
    });
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    requireOrgPermissions.mockImplementation(async () => ({
      serviceClient: {
        from: (table: string) =>
          table === "shift_requests"
            ? shiftRequestsQuery
            : chainableQuery({ data: null, error: null }),
      },
      userClient: { rpc },
      actor: { id: "admin-user" },
      scheduleVisibility: { showChangeDetails: true, showPublisher: true, showAbsenceNames: true },
      orgId: ORG_ID,
      permissions: { canApproveShiftRequests: true },
    }));

    const request = new NextRequest("http://localhost/api/schedule/requests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "resolveShiftRequest",
        orgId: ORG_ID,
        requestId: REQUEST_ID,
        approved: false,
      }),
    });

    const response = await POST(request);

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "resolve_shift_request",
      expect.objectContaining({ p_request_id: REQUEST_ID, p_approved: false }),
    );
    await runAfterResponse();
    expect(dispatchNotificationEvent).toHaveBeenCalledWith(
      "admin-user",
      expect.objectContaining({
        action: "shift_request_resolved",
        requestId: REQUEST_ID,
        approved: false,
        previousTargetEmpId: CLAIMANT_EMP_ID,
      }),
    );
  });

  describe("reading the work limits an approval would cross (60c)", () => {
    const REQUEST_ID = "33333333-3333-4333-8333-333333333333";
    const workLimitsRequest = () =>
      new NextRequest("http://localhost/api/schedule/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "fetchShiftRequestWorkLimits",
          orgId: ORG_ID,
          requestId: REQUEST_ID,
        }),
      });

    it("returns who the approval puts over, for an approver only", async () => {
      const serviceClient = { from: vi.fn() };
      requireOrgPermissions.mockImplementation(async () => ({
        serviceClient,
        actor: { id: "admin-user" },
        orgId: ORG_ID,
        permissions: { canApproveShiftRequests: true },
      }));
      const workLimits = [
        {
          employeeId: "emp-2",
          name: "Bob Jones",
          breaks: [{ limit: "row", days: 6, start: "2026-11-24", end: "2026-11-29" }],
        },
      ];
      loadRequestWorkLimits.mockResolvedValueOnce(workLimits);

      const response = await POST(workLimitsRequest());

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ success: true, workLimits });
      expect(loadRequestWorkLimits).toHaveBeenCalledWith(serviceClient, ORG_ID, REQUEST_ID);
      const allows = requireOrgPermissions.mock.calls.at(-1)![2] as (p: object) => boolean;
      expect(allows({ canApproveShiftRequests: true })).toBe(true);
      expect(allows({ canApproveShiftRequests: false, canEditShifts: true })).toBe(false);
    });

    it("refuses a caller who cannot approve requests", async () => {
      requireOrgPermissions.mockImplementation(async () => ({
        response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
      }));
      loadRequestWorkLimits.mockClear();

      const response = await POST(workLimitsRequest());

      expect(response.status).toBe(403);
      expect(loadRequestWorkLimits).not.toHaveBeenCalled();
    });
  });

  describe("reading the days an approval would replace", () => {
    const REQUEST_ID = "33333333-3333-4333-8333-333333333333";

    function draftCellsRequest() {
      return new NextRequest("http://localhost/api/schedule/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "fetchShiftRequestDraftCells",
          orgId: ORG_ID,
          requestId: REQUEST_ID,
        }),
      });
    }

    it("returns the changed days for an approver, as the RPC lists them", async () => {
      const rpc = vi.fn(async () => ({
        data: [
          { emp_id: "emp-1", shift_date: "2026-10-28" },
          { emp_id: "emp-2", shift_date: "2026-10-30" },
        ],
        error: null,
      }));
      requireOrgPermissions.mockImplementation(async () => ({
        userClient: { rpc },
        actor: { id: "admin-user" },
        scheduleVisibility: {
          showChangeDetails: true,
          showPublisher: true,
          showAbsenceNames: true,
        },
        orgId: ORG_ID,
        permissions: { canApproveShiftRequests: true },
      }));

      const response = await POST(draftCellsRequest());

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        success: true,
        draftCells: [
          { empId: "emp-1", date: "2026-10-28" },
          { empId: "emp-2", date: "2026-10-30" },
        ],
      });
      expect(rpc).toHaveBeenCalledWith("shift_request_draft_cells", {
        p_request_id: REQUEST_ID,
      });
      expect(requireOrgPermissions).toHaveBeenCalledWith(
        expect.anything(),
        ORG_ID,
        expect.any(Function),
        { gridmasterNeedsImpersonation: true },
      );
      const allows = requireOrgPermissions.mock.calls[0][2] as (p: object) => boolean;
      expect(allows({ canApproveShiftRequests: true })).toBe(true);
      expect(allows({ canApproveShiftRequests: false, canEditShifts: true })).toBe(false);
    });

    it("refuses a caller who cannot approve requests", async () => {
      requireOrgPermissions.mockImplementation(async () => ({
        response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
      }));

      const response = await POST(draftCellsRequest());

      expect(response.status).toBe(403);
    });

    it("fails rather than reporting no changes when the check fails", async () => {
      const rpc = vi.fn(async () => ({ data: null, error: new Error("boom") }));
      requireOrgPermissions.mockImplementation(async () => ({
        userClient: { rpc },
        actor: { id: "admin-user" },
        scheduleVisibility: {
          showChangeDetails: true,
          showPublisher: true,
          showAbsenceNames: true,
        },
        orgId: ORG_ID,
        permissions: { canApproveShiftRequests: true },
      }));

      const response = await POST(draftCellsRequest());

      expect(response.status).toBeGreaterThanOrEqual(500);
    });
  });

  describe("settling a request an approver is party to", () => {
    const REQUEST_ID = "33333333-3333-4333-8333-333333333333";

    function mockActorContext(permissions: Record<string, boolean>) {
      const rpc = vi.fn(async () => ({ data: null, error: null }));
      const employeesQuery = chainableQuery({ data: { id: MY_EMP_ID }, error: null });
      const auth = {
        serviceClient: { from: () => employeesQuery },
        userClient: { rpc },
        actor: { id: "actor-user" },
        scheduleVisibility: {
          showChangeDetails: true,
          showPublisher: true,
          showAbsenceNames: true,
        },
        orgId: ORG_ID,
        permissions: { canViewSchedule: true, ...permissions },
      };
      requireOrgPermissions.mockImplementation(async () => auth);
      return { rpc, auth };
    }

    function claimRequest() {
      return new NextRequest("http://localhost/api/schedule/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "claimShiftRequest",
          orgId: ORG_ID,
          requestId: REQUEST_ID,
          claimerEmpId: MY_EMP_ID,
        }),
      });
    }

    it("reports the approval instead of pinging the queue when it settled", async () => {
      const { auth } = mockActorContext({});
      settleShiftRequest.mockResolvedValueOnce({
        autoApproved: true,
        approverUserId: "approver-user",
        adminNote: "Auto-approved: Jane Doe can approve shift requests",
      });

      const response = await POST(claimRequest());

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        success: true,
        autoApproved: true,
        waitingBecause: null,
      });
      expect(settleShiftRequest).toHaveBeenCalledWith({
        userClient: auth.userClient,
        serviceClient: auth.serviceClient,
        requestId: REQUEST_ID,
        orgId: ORG_ID,
        impersonating: undefined,
      });
      await runAfterResponse();
      expect(dispatchNotificationEvent).toHaveBeenCalledTimes(1);
      expect(dispatchNotificationEvent).toHaveBeenCalledWith("actor-user", {
        action: "shift_request_resolved",
        orgId: ORG_ID,
        requestId: REQUEST_ID,
        requestType: "pickup",
        approved: true,
        adminNote: "Auto-approved: Jane Doe can approve shift requests",
        autoApproved: true,
      });
    });

    it("falls back to the queue and its notifications when nothing settled", async () => {
      mockActorContext({});
      settleShiftRequest.mockResolvedValueOnce({
        autoApproved: false,
        reason: "no_approver",
      });

      const response = await POST(claimRequest());

      await expect(response.json()).resolves.toEqual({
        success: true,
        autoApproved: false,
        waitingBecause: null,
      });
      await runAfterResponse();
      expect(dispatchNotificationEvent).toHaveBeenCalledWith(
        "actor-user",
        expect.objectContaining({ action: "shift_request_claimed", requestId: REQUEST_ID }),
      );
    });

    it.each([
      ["work_limits", "work_limits"],
      ["unpublished_changes", null],
    ])("tells approvers a claim waits for %s, and the claimer %s", async (reason, heard) => {
      mockActorContext({});
      settleShiftRequest.mockResolvedValueOnce({ autoApproved: false, reason });

      const response = await POST(claimRequest());

      await expect(response.json()).resolves.toEqual({
        success: true,
        autoApproved: false,
        waitingBecause: heard,
      });
      await runAfterResponse();
      expect(dispatchNotificationEvent).toHaveBeenCalledWith(
        "actor-user",
        expect.objectContaining({ action: "shift_request_claimed", approvalReason: reason }),
      );
    });

    it("answers before the approvers' alert is sent", async () => {
      mockActorContext({});
      settleShiftRequest.mockResolvedValueOnce({
        autoApproved: false,
        reason: "no_approver",
      });

      const response = await POST(claimRequest());

      expect(response.status).toBe(200);
      expect(dispatchNotificationEvent).not.toHaveBeenCalled();
      expect(afterResponse).toHaveLength(1);
      await runAfterResponse();
      expect(dispatchNotificationEvent).toHaveBeenCalledWith(
        "actor-user",
        expect.objectContaining({ action: "shift_request_claimed", requestId: REQUEST_ID }),
      );
    });

    it("still succeeds when the settlement itself failed", async () => {
      mockActorContext({});
      settleShiftRequest.mockResolvedValueOnce({
        autoApproved: false,
        reason: "error",
        error: "Cannot approve: overlap",
      });

      const response = await POST(claimRequest());

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        success: true,
        autoApproved: false,
        waitingBecause: null,
      });
      await runAfterResponse();
      expect(dispatchNotificationEvent).toHaveBeenCalledWith(
        "actor-user",
        expect.objectContaining({ action: "shift_request_claimed" }),
      );
    });

    it("does not try to settle a declined swap", async () => {
      mockActorContext({});

      const response = await POST(
        new NextRequest("http://localhost/api/schedule/requests", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "respondToShiftRequest",
            orgId: ORG_ID,
            requestId: REQUEST_ID,
            empId: MY_EMP_ID,
            accept: false,
          }),
        }),
      );

      await expect(response.json()).resolves.toEqual({
        success: true,
        autoApproved: false,
      });
      expect(settleShiftRequest).not.toHaveBeenCalled();
      await runAfterResponse();
      expect(dispatchNotificationEvent).toHaveBeenCalledWith(
        "actor-user",
        expect.objectContaining({ action: "shift_request_responded", accepted: false }),
      );
    });
  });
  describe("reading request history a page at a time", () => {
    const STAFF = {
      isGridmaster: false,
      isSuperAdmin: false,
      canManageEmployees: false,
      canApproveShiftRequests: false,
      canEditShifts: false,
      canViewSchedule: true,
    };
    const REVIEWER = { ...STAFF, canApproveShiftRequests: true };
    const OUTCOME_COUNTS: Record<string, number> = {
      approved: 912,
      rejected: 118,
      cancelled: 97,
      expired: 157,
    };

    interface Recorded {
      head: boolean;
      calls: Array<[string, unknown[]]>;
    }

    function historyRow(n: number, resolvedAt: string) {
      return {
        id: `00000000-0000-4000-8000-${String(1000 - n).padStart(12, "0")}`,
        org_id: ORG_ID,
        type: "pickup",
        status: "approved",
        requester_emp_id: MY_EMP_ID,
        requester_shift_date: "2026-11-20",
        requester_state: {
          kind: "absence",
          segments: [],
          absenceTypeId: 1,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: false,
        },
        target_emp_id: null,
        target_shift_date: null,
        target_state: null,
        resolved_at: resolvedAt,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
        expires_at: "2026-11-21T00:00:00Z",
        requester: { first_name: "Ada", last_name: "Lane" },
        target: null,
      };
    }

    // Every shift_requests query is its own recorder: the page, then each count.
    function mockHistoryContext(
      permissions: Record<string, boolean>,
      pageRows: unknown[],
      employee: { id: string } | null = { id: MY_EMP_ID },
    ) {
      const queries: Recorded[] = [];
      const employeesQuery = chainableQuery({ data: employee, error: null });
      const requestsQuery = () => {
        const recorded: Recorded = { head: false, calls: [] };
        queries.push(recorded);
        const query: Record<string, unknown> = {};
        for (const method of ["eq", "in", "or", "not", "gte", "lt", "order", "range"]) {
          query[method] = (...args: unknown[]) => {
            recorded.calls.push([method, args]);
            return query;
          };
        }
        query.select = (...args: unknown[]) => {
          recorded.head = Boolean((args[1] as { head?: boolean } | undefined)?.head);
          return query;
        };
        query.then = (resolve: (value: unknown) => void) => {
          if (!recorded.head) return resolve({ data: pageRows, error: null });
          const clauses = recorded.calls
            .filter(([method]) => method === "or")
            .map(([, args]) => String(args[0]));
          const status = clauses
            .map((clause) => /^status\.eq\.(\w+)/.exec(clause)?.[1])
            .find(Boolean);
          const isMonth = clauses.some((clause) => clause.startsWith("and(resolved_at.gte."));
          return resolve({
            count: isMonth ? 30 : OUTCOME_COUNTS[status as string],
            error: null,
          });
        };
        return query;
      };
      requireOrgPermissions.mockImplementation(async (_req: unknown, orgId: string) => ({
        serviceClient: {
          from: (table: string) => {
            if (table === "employees") return employeesQuery;
            if (table === "shift_requests") return requestsQuery();
            return chainableQuery({ data: [], error: null });
          },
        },
        actor: { id: "actor-user" },
        scheduleVisibility: {
          showChangeDetails: true,
          showPublisher: true,
          showAbsenceNames: true,
        },
        orgId,
        permissions,
      }));
      return queries;
    }

    function historyRequest(extra: Record<string, unknown> = {}) {
      return new NextRequest("http://localhost/api/schedule/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "fetchShiftRequestHistory",
          orgId: ORG_ID,
          assignmentLabels: [],
          timeZone: "UTC",
          ...extra,
        }),
      });
    }

    const OVER = expect.stringMatching(
      /^status\.in\.\(approved,rejected,cancelled,expired\),and\(status\.in\.\(open,pending_approval\),expires_at\.lte\./,
    );
    const page = (queries: Recorded[]) => queries.find((query) => !query.head)!;
    const callsOf = (query: Recorded, method: string) =>
      query.calls.filter(([name]) => name === method).map(([, args]) => args);

    it("reads 25 decided requests, newest decision first, and where the next page starts", async () => {
      const rows = Array.from({ length: 26 }, (_, n) =>
        historyRow(n, n < 10 ? "2026-12-03T10:00:00.5+00:00" : "2026-11-20T10:00:00+00:00"),
      );
      const queries = mockHistoryContext(REVIEWER, rows);

      const response = await POST(historyRequest());

      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        requests: Array<{ id: string }>;
        nextCursor: { resolvedAt: string; id: string } | null;
        counts: Record<string, number>;
        monthCounts: Record<string, number>;
      };
      expect(body.requests).toHaveLength(25);
      expect(body.nextCursor).toEqual({ resolvedAt: rows[24].resolved_at, id: rows[24].id });
      const pageQuery = page(queries);
      expect(callsOf(pageQuery, "order")).toEqual([
        ["resolved_at", { ascending: false, nullsFirst: true }],
        ["id", { ascending: false }],
      ]);
      // One row past the page says whether there is another.
      expect(callsOf(pageQuery, "range")).toEqual([[0, 25]]);
      // Decided, or still waiting past the time it ran out.
      expect(callsOf(pageQuery, "or")).toEqual([[OVER]]);
      expect(body.counts).toEqual({ ...OUTCOME_COUNTS, all: 1284 });
      // The month count is the whole month's, not the rows on this page.
      expect(body.monthCounts).toEqual({ "2026-12": 30, "2026-11": 30 });
    });

    it("shows a request that ran out as expired before the hourly job marks it", async () => {
      mockHistoryContext(REVIEWER, [
        {
          ...historyRow(0, null as never),
          status: "pending_approval",
          expires_at: "2026-11-20T10:00:00+00:00",
        },
      ]);

      const response = await POST(historyRequest());

      const body = (await response.json()) as {
        requests: Array<{ status: string }>;
        monthCounts: Record<string, number>;
      };
      expect(body.requests[0]!.status).toBe("expired");
      expect(Object.keys(body.monthCounts)).toEqual(["2026-11"]);
    });

    it("has no next page once the last rows are in", async () => {
      mockHistoryContext(REVIEWER, [historyRow(0, "2026-11-20T10:00:00+00:00")]);

      const response = await POST(historyRequest());

      const body = (await response.json()) as { nextCursor: unknown };
      expect(body.nextCursor).toBeNull();
    });

    it("continues after the cursor and leaves the outcome counts to the first page", async () => {
      const queries = mockHistoryContext(REVIEWER, [historyRow(0, "2026-11-20T10:00:00+00:00")]);
      const cursor = { resolvedAt: "2026-12-03T10:00:00.5+00:00", id: historyRow(3, "").id };

      const response = await POST(historyRequest({ cursor }));

      expect(response.status).toBe(200);
      const body = (await response.json()) as { counts: unknown };
      expect(body.counts).toBeNull();
      expect(callsOf(page(queries), "or")).toEqual([
        [OVER],
        [
          `resolved_at.lt."${cursor.resolvedAt}",and(resolved_at.eq."${cursor.resolvedAt}",id.lt.${cursor.id})`,
        ],
      ]);
      // The page, then one count for its month: no outcome counts.
      expect(queries).toHaveLength(2);
    });

    it("reads oldest decision first when asked, continuing after the cursor", async () => {
      const queries = mockHistoryContext(REVIEWER, [historyRow(0, "2026-11-20T10:00:00+00:00")]);
      const cursor = { resolvedAt: "2026-11-03T10:00:00.5+00:00", id: historyRow(3, "").id };

      const response = await POST(historyRequest({ sort: "oldest", cursor }));

      expect(response.status).toBe(200);
      const pageQuery = page(queries);
      expect(callsOf(pageQuery, "order")).toEqual([
        ["resolved_at", { ascending: true, nullsFirst: false }],
        ["id", { ascending: true }],
      ]);
      expect(callsOf(pageQuery, "or")).toEqual([
        [OVER],
        [
          `resolved_at.gt."${cursor.resolvedAt}",and(resolved_at.eq."${cursor.resolvedAt}",id.gt.${cursor.id}),resolved_at.is.null`,
        ],
      ]);
    });

    it("refuses a sort it doesn't know", async () => {
      mockHistoryContext(REVIEWER, []);

      const response = await POST(historyRequest({ sort: "shift" }));

      expect(response.status).toBe(400);
    });

    it("narrows the page and every count with the same filters", async () => {
      const someone = "55555555-5555-4555-8555-555555555555";
      const queries = mockHistoryContext(REVIEWER, [historyRow(0, "2026-11-20T10:00:00+00:00")]);

      await POST(
        historyRequest({
          outcome: "rejected",
          type: "swap",
          people: [someone],
          startDate: "2026-11-01",
          endDate: "2026-11-30",
        }),
      );

      // The page, four outcome counts and one month count.
      expect(queries).toHaveLength(6);
      for (const query of queries) {
        expect(callsOf(query, "eq")).toContainEqual(["type", "swap"]);
        expect(callsOf(query, "or")).toEqual(
          expect.arrayContaining([
            [`requester_emp_id.in.(${someone}),target_emp_id.in.(${someone})`],
            [
              "and(requester_shift_date.gte.2026-11-01,requester_shift_date.lte.2026-11-30)," +
                "and(target_shift_date.gte.2026-11-01,target_shift_date.lte.2026-11-30)",
            ],
          ]),
        );
      }
      // The outcome narrows the page and its months; the outcome counts keep
      // one each, so the control can show what picking another would give.
      const clauses = (query: Recorded) => callsOf(query, "or").map(([clause]) => String(clause));
      const isMonthCount = (query: Recorded) =>
        clauses(query).some((clause) => clause.startsWith("and(resolved_at.gte."));
      expect(clauses(page(queries))).toContain("status.eq.rejected");
      const outcomeCounts = queries.filter((query) => query.head && !isMonthCount(query));
      expect(
        outcomeCounts.map(
          (query) =>
            clauses(query)
              .find((clause) => clause.startsWith("status.eq."))
              ?.match(/^status\.eq\.(\w+)/)?.[1],
        ),
      ).toEqual(["approved", "rejected", "cancelled", "expired"]);
      const monthCount = queries.find(isMonthCount)!;
      expect(clauses(monthCount)).toContain("status.eq.rejected");
      expect(clauses(monthCount)).toContain(
        resolvedWithinClause("2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"),
      );
    });

    it("searches the page and every count, inside staff's own requests", async () => {
      const queries = mockHistoryContext(STAFF, [historyRow(0, "2026-11-20T10:00:00+00:00")]);

      await POST(historyRequest({ search: " Ada swap " }));

      expect(queries).toHaveLength(6);
      for (const query of queries) {
        const filters = callsOf(query, "or");
        expect(filters[0]).toEqual([
          `requester_emp_id.eq.${MY_EMP_ID},target_emp_id.eq.${MY_EMP_ID}`,
        ]);
        expect(filters).toContainEqual([
          expect.stringContaining('first_name.ilike."ada%"'),
          { referencedTable: "target_match_0" },
        ]);
        expect(filters).toContainEqual([expect.stringContaining("type.in.(swap)")]);
      }
    });

    it("opens the one request an alert names, inside staff's own requests", async () => {
      const requestId = "66666666-6666-4666-8666-666666666666";
      const queries = mockHistoryContext(STAFF, [historyRow(0, "2026-11-20T10:00:00+00:00")]);

      await POST(historyRequest({ requestId }));

      for (const query of queries) {
        expect(callsOf(query, "eq")).toContainEqual(["id", requestId]);
        expect(callsOf(query, "or")[0]).toEqual([
          `requester_emp_id.eq.${MY_EMP_ID},target_emp_id.eq.${MY_EMP_ID}`,
        ]);
      }
    });

    it("refuses a request id that isn't one", async () => {
      mockHistoryContext(REVIEWER, []);

      expect((await POST(historyRequest({ requestId: "drop" }))).status).toBe(400);
    });

    it("answers a search nothing could fit without asking for requests", async () => {
      const queries = mockHistoryContext(REVIEWER, []);

      const response = await POST(historyRequest({ search: "Feb 30" }));

      expect(queries).toHaveLength(0);
      expect(await response.json()).toMatchObject({ requests: [], counts: { all: 0 } });
    });

    it("keeps staff to their own requests, whoever they filter by", async () => {
      const someone = "55555555-5555-4555-8555-555555555555";
      const queries = mockHistoryContext(STAFF, [historyRow(0, "2026-11-20T10:00:00+00:00")]);

      await POST(historyRequest({ people: [someone] }));

      for (const query of queries) {
        const filters = callsOf(query, "or").map(([filter]) => filter);
        expect(filters[0]).toBe(`requester_emp_id.eq.${MY_EMP_ID},target_emp_id.eq.${MY_EMP_ID}`);
        expect(filters[1]).toBe(`requester_emp_id.in.(${someone}),target_emp_id.in.(${someone})`);
      }
    });

    it("gives staff with no employee record an empty history, not the organization's", async () => {
      const queries = mockHistoryContext(STAFF, [historyRow(0, "2026-11-20T10:00:00+00:00")], null);

      const response = await POST(historyRequest());

      const body = (await response.json()) as { requests: unknown[]; counts: { all: number } };
      expect(body.requests).toEqual([]);
      expect(body.counts.all).toBe(0);
      expect(queries).toHaveLength(0);
    });

    it("leaves hidden staff out of the page and every count", async () => {
      fetchHiddenStaffIds.mockResolvedValueOnce(new Set(["emp-qa"]));
      const queries = mockHistoryContext(REVIEWER, [historyRow(0, "2026-11-20T10:00:00+00:00")]);

      await POST(historyRequest());

      expect(queries.length).toBeGreaterThan(1);
      for (const query of queries) {
        expect(callsOf(query, "not")).toEqual([["requester_emp_id", "in", "(emp-qa)"]]);
        expect(callsOf(query, "or")).toContainEqual([
          "target_emp_id.is.null,target_emp_id.not.in.(emp-qa)",
        ]);
      }
    });

    it("refuses a time zone that isn't one", async () => {
      mockHistoryContext(REVIEWER, []);

      const response = await POST(historyRequest({ timeZone: "Mars/Olympus" }));

      expect(response.status).toBe(400);
    });
  });
});
