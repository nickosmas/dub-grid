import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MobileShiftRequest } from "@dubgrid/contracts";
import {
  createMobileShiftRequest,
  loadMobileShiftRequestsPayload,
  updateMobileShiftRequest,
  type MobileShiftRequestSettlement,
  type MobileShiftRequestsContext,
} from "./shift-requests";

const REQUEST_ID = "33333333-3333-4333-8333-333333333333";
const EMP_ID = "22222222-2222-4222-8222-222222222222";

function makeContext(rpcResult: unknown = { data: REQUEST_ID, error: null }) {
  const rpc = vi.fn(async () => rpcResult);
  const row = {
    select: vi.fn(() => row),
    eq: vi.fn(() => row),
    single: vi.fn(async () => ({ data: { type: "swap" }, error: null })),
    maybeSingle: vi.fn(async () => ({ data: { target_emp_id: EMP_ID }, error: null })),
  };
  const serviceClient = { from: vi.fn(() => row) } as unknown as SupabaseClient;
  const auth: MobileShiftRequestsContext = {
    currentOrg: { id: "org-1" },
    permissions: {
      canEditShifts: false,
      canManageEmployees: false,
      canApproveShiftRequests: false,
    },
    serviceClient,
    user: { id: "actor-user" },
    userClient: { rpc } as unknown as SupabaseClient,
  };
  return { auth, rpc };
}

function makeDeps(settlement: MobileShiftRequestSettlement) {
  return {
    dispatchNotificationEvent: vi.fn(async () => undefined),
    settleShiftRequest: vi.fn(async () => settlement),
  };
}

describe("createMobileShiftRequest", () => {
  it("reports the approval and tells the other party when an approver settled it", async () => {
    const { auth } = makeContext();
    const deps = makeDeps({
      autoApproved: true,
      approverUserId: "actor-user",
      adminNote: "Auto-approved: Jane Doe can approve shift requests",
    });

    const result = await createMobileShiftRequest(
      auth,
      {
        type: "calloff",
        requesterEmpId: EMP_ID,
        requesterShiftDate: "2031-04-14",
        absenceTypeId: 1,
      },
      deps,
    );

    expect(result).toEqual({ requestId: REQUEST_ID, autoApproved: true });
    expect(deps.settleShiftRequest).toHaveBeenCalledWith({
      userClient: auth.userClient,
      serviceClient: auth.serviceClient,
      requestId: REQUEST_ID,
      orgId: "org-1",
    });
    expect(deps.dispatchNotificationEvent).toHaveBeenCalledTimes(1);
    expect(deps.dispatchNotificationEvent).toHaveBeenCalledWith("actor-user", {
      action: "shift_request_resolved",
      orgId: "org-1",
      requestId: REQUEST_ID,
      requestType: "calloff",
      approved: true,
      adminNote: "Auto-approved: Jane Doe can approve shift requests",
      autoApproved: true,
    });
  });

  it("keeps the ordinary approver notification when nothing settled", async () => {
    const { auth } = makeContext();
    const deps = makeDeps({ autoApproved: false, reason: "no_approver" });

    const result = await createMobileShiftRequest(
      auth,
      {
        type: "calloff",
        requesterEmpId: EMP_ID,
        requesterShiftDate: "2031-04-14",
        absenceTypeId: 1,
      },
      deps,
    );

    expect(result).toEqual({ requestId: REQUEST_ID, autoApproved: false });
    expect(deps.dispatchNotificationEvent).toHaveBeenCalledWith(
      "actor-user",
      expect.objectContaining({ action: "shift_request_created", requestType: "calloff" }),
    );
  });
});

describe("updateMobileShiftRequest", () => {
  it("settles a claim the same way", async () => {
    const { auth, rpc } = makeContext({ data: null, error: null });
    const deps = makeDeps({ autoApproved: true, approverUserId: "u", adminNote: "n" });

    await expect(
      updateMobileShiftRequest(auth, REQUEST_ID, { action: "claim", claimerEmpId: EMP_ID }, deps),
    ).resolves.toEqual({ autoApproved: true });
    expect(rpc).toHaveBeenCalledWith("claim_shift_request", {
      p_request_id: REQUEST_ID,
      p_claimer_emp_id: EMP_ID,
    });
    expect(deps.dispatchNotificationEvent).toHaveBeenCalledWith(
      "actor-user",
      expect.objectContaining({ action: "shift_request_resolved", autoApproved: true }),
    );
  });

  it("says a claim waits because of work limits, and tells approvers why", async () => {
    const { auth } = makeContext({ data: null, error: null });
    const deps = makeDeps({ autoApproved: false, reason: "work_limits" });

    await expect(
      updateMobileShiftRequest(auth, REQUEST_ID, { action: "claim", claimerEmpId: EMP_ID }, deps),
    ).resolves.toEqual({ autoApproved: false, waitingBecause: "work_limits" });
    expect(deps.dispatchNotificationEvent).toHaveBeenCalledWith(
      "actor-user",
      expect.objectContaining({ action: "shift_request_claimed", approvalReason: "work_limits" }),
    );
  });

  it("tells only approvers that a day has unpublished changes", async () => {
    const { auth } = makeContext({ data: null, error: null });
    const deps = makeDeps({ autoApproved: false, reason: "unpublished_changes" });

    await expect(
      updateMobileShiftRequest(auth, REQUEST_ID, { action: "claim", claimerEmpId: EMP_ID }, deps),
    ).resolves.toEqual({ autoApproved: false });
    expect(deps.dispatchNotificationEvent).toHaveBeenCalledWith(
      "actor-user",
      expect.objectContaining({ approvalReason: "unpublished_changes" }),
    );
  });

  it("never tries to settle a declined response", async () => {
    const { auth } = makeContext({ data: null, error: null });
    const deps = makeDeps({ autoApproved: false, reason: "not_pending" });

    await expect(
      updateMobileShiftRequest(
        auth,
        REQUEST_ID,
        { action: "respond", empId: EMP_ID, accept: false },
        deps,
      ),
    ).resolves.toEqual({ autoApproved: false });
    expect(deps.settleShiftRequest).not.toHaveBeenCalled();
    expect(deps.dispatchNotificationEvent).toHaveBeenCalledWith(
      "actor-user",
      expect.objectContaining({ action: "shift_request_responded", accepted: false }),
    );
  });

  it("settles an accepted response with the request's real type", async () => {
    const { auth } = makeContext({ data: null, error: null });
    const deps = makeDeps({ autoApproved: true, approverUserId: "u", adminNote: "n" });

    await expect(
      updateMobileShiftRequest(
        auth,
        REQUEST_ID,
        { action: "respond", empId: EMP_ID, accept: true },
        deps,
      ),
    ).resolves.toEqual({ autoApproved: true });
    expect(deps.dispatchNotificationEvent).toHaveBeenCalledWith(
      "actor-user",
      expect.objectContaining({ action: "shift_request_resolved", requestType: "swap" }),
    );
  });

  it("reports a manual decision as not auto-approved", async () => {
    const { auth } = makeContext({ data: null, error: null });
    const deps = makeDeps({ autoApproved: false, reason: "not_pending" });

    await expect(
      updateMobileShiftRequest(auth, REQUEST_ID, { action: "resolve", approved: true }, deps),
    ).resolves.toEqual({ autoApproved: false });
    expect(deps.settleShiftRequest).not.toHaveBeenCalled();
  });

  it("remembers who had claimed the shift, since declining it clears them", async () => {
    const { auth } = makeContext({ data: null, error: null });
    const deps = makeDeps({ autoApproved: false, reason: "not_pending" });

    await updateMobileShiftRequest(auth, REQUEST_ID, { action: "resolve", approved: false }, deps);

    expect(deps.dispatchNotificationEvent).toHaveBeenCalledWith(
      "actor-user",
      expect.objectContaining({ approved: false, previousTargetEmpId: EMP_ID }),
    );
  });
});

describe("loadMobileShiftRequestsPayload", () => {
  const PENDING_ID = "44444444-4444-4444-8444-444444444444";
  const APPROVED_ID = "55555555-5555-4555-8555-555555555555";

  function payloadFor(
    permissions: Partial<MobileShiftRequestsContext["permissions"]>,
    rpcResult: unknown,
    loadRequestsWorkLimits?: (...args: unknown[]) => Promise<Map<string, unknown[]>>,
  ) {
    const { auth, rpc } = makeContext(rpcResult);
    auth.permissions = { ...auth.permissions, ...permissions };
    const requests = [
      { id: PENDING_ID, status: "pending_approval" },
      { id: APPROVED_ID, status: "approved" },
    ] as MobileShiftRequest[];
    const load = loadMobileShiftRequestsPayload(
      auth,
      {},
      {
        fetchLinkedEmployeeForUser: vi.fn(async () => null),
        fetchMobileOpenShifts: vi.fn(async () => []),
        fetchMobileScheduleEntries: vi.fn(async () => []),
        fetchMobileShiftRequests: vi.fn(async () => requests),
        ...(loadRequestsWorkLimits
          ? {
              loadRequestsWorkLimits: loadRequestsWorkLimits as NonNullable<
                Parameters<typeof loadMobileShiftRequestsPayload>[2]["loadRequestsWorkLimits"]
              >,
            }
          : {}),
      },
    );
    return { load, rpc, auth };
  }

  it("gives an approver the changed days of each request awaiting approval", async () => {
    const { load, rpc } = payloadFor(
      { canApproveShiftRequests: true },
      { data: [{ emp_id: EMP_ID, shift_date: "2026-10-28" }], error: null },
    );

    const { requests } = await load;

    expect(requests[0].draftCells).toEqual([{ empId: EMP_ID, date: "2026-10-28" }]);
    expect(requests[1]).not.toHaveProperty("draftCells");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("shift_request_draft_cells", { p_request_id: PENDING_ID });
  });

  it("gives an approver the work limits each request awaiting approval would cross (60c)", async () => {
    const person = {
      employeeId: EMP_ID,
      name: "Ana Diaz",
      breaks: [{ limit: "row", days: 6, start: "2026-11-24", end: "2026-11-29" }],
    };
    const loader = vi.fn(async () => new Map([[PENDING_ID, [person]]]));
    const { load, auth } = payloadFor(
      { canApproveShiftRequests: true },
      { data: [], error: null },
      loader,
    );

    const { requests } = await load;

    expect(requests[0].workLimits).toEqual([person]);
    expect(requests[1]).not.toHaveProperty("workLimits");
    expect(loader).toHaveBeenCalledWith(auth.serviceClient, auth.currentOrg.id, [PENDING_ID]);
  });

  it("marks a failed work-limit check as null, and skips it for someone who can't approve", async () => {
    const failing = vi.fn(async () => {
      throw new Error("boom");
    });
    const approver = payloadFor(
      { canApproveShiftRequests: true },
      { data: [], error: null },
      failing,
    );
    expect((await approver.load).requests[0].workLimits).toBeNull();

    const loader = vi.fn(async () => new Map());
    const scheduler = payloadFor({ canEditShifts: true }, { data: [], error: null }, loader);
    expect((await scheduler.load).requests[0]).not.toHaveProperty("workLimits");
    expect(loader).not.toHaveBeenCalled();
  });

  it("keeps the shifts call-offs leave from staff where Settings hides them, never an offer", async () => {
    const offer = { id: PENDING_ID, status: "open", requesterEmpId: "a", parentRequestId: null };
    const left = { ...offer, id: APPROVED_ID, parentRequestId: "calloff-1" };
    const listFor = async (permissions: Partial<MobileShiftRequestsContext["permissions"]>) => {
      const { auth } = makeContext({ data: [], error: null });
      auth.permissions = { ...auth.permissions, ...permissions };
      auth.currentOrg = { ...auth.currentOrg, openShiftVisibility: { calloff: "hidden" } };
      const { requests } = await loadMobileShiftRequestsPayload(
        auth,
        {},
        {
          fetchLinkedEmployeeForUser: vi.fn(async () => ({ id: EMP_ID }) as never),
          fetchMobileOpenShifts: vi.fn(async () => []),
          fetchMobileScheduleEntries: vi.fn(async () => []),
          fetchMobileShiftRequests: vi.fn(
            async () =>
              [offer, left].map((request) => ({
                ...request,
                requesterShiftDate: "2020-01-01",
              })) as MobileShiftRequest[],
          ),
        },
      );
      return requests.map((request) => request.id);
    };

    expect(await listFor({})).toEqual([PENDING_ID]);
    expect(await listFor({ canApproveShiftRequests: true })).toEqual([PENDING_ID]);
    expect(await listFor({ canEditShifts: true })).toEqual([PENDING_ID, APPROVED_ID]);
  });

  it("marks a failed check as null so the warning still shows", async () => {
    const { load } = payloadFor(
      { canApproveShiftRequests: true },
      { data: null, error: new Error("boom") },
    );

    expect((await load).requests[0].draftCells).toBeNull();
  });

  it.each([
    ["staff", {}, false],
    ["an approver", { canApproveShiftRequests: true }, false],
    ["a scheduler", { canEditShifts: true }, true],
  ])(
    "counts open shifts from drafts only for a scheduler: %s",
    async (_who, permissions, drafts) => {
      const { auth } = makeContext({ data: [], error: null });
      auth.permissions = { ...auth.permissions, ...permissions };
      const fetchMobileOpenShifts = vi.fn(async () => []);

      await loadMobileShiftRequestsPayload(
        auth,
        {},
        {
          fetchLinkedEmployeeForUser: vi.fn(async () => ({ id: EMP_ID }) as never),
          fetchMobileOpenShifts,
          fetchMobileScheduleEntries: vi.fn(async () => []),
          fetchMobileShiftRequests: vi.fn(async () => []),
        },
      );

      expect(fetchMobileOpenShifts).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ includeDrafts: drafts }),
      );
    },
  );

  it("lists a request however far ahead its day is, but bounds open pickups to the range", async () => {
    const { auth } = makeContext({ data: [], error: null });
    const OTHER_ID = "66666666-6666-4666-8666-666666666666";
    const mine = {
      id: PENDING_ID,
      status: "pending_approval",
      requesterEmpId: EMP_ID,
      targetEmpId: null,
      requesterShiftDate: "2026-12-20",
    };
    const farPickup = {
      id: APPROVED_ID,
      status: "open",
      type: "pickup",
      requesterEmpId: OTHER_ID,
      targetEmpId: null,
      requesterShiftDate: "2026-12-20",
    };
    const fetchMobileShiftRequests = vi.fn(async () => [mine, farPickup] as never);

    const { requests } = await loadMobileShiftRequestsPayload(
      auth,
      { startDate: "2026-11-17", endDate: "2026-11-30" },
      {
        fetchLinkedEmployeeForUser: vi.fn(async () => ({ id: EMP_ID }) as never),
        fetchMobileOpenShifts: vi.fn(async () => []),
        fetchMobileScheduleEntries: vi.fn(async () => []),
        fetchMobileShiftRequests,
      },
    );

    expect(fetchMobileShiftRequests).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ endDate: expect.anything() }),
    );
    expect(requests.map((request) => request.id)).toEqual([PENDING_ID]);
  });

  it("does not check for a viewer who cannot approve", async () => {
    const { load, rpc } = payloadFor({ canEditShifts: true }, { data: [], error: null });

    const { requests } = await load;

    expect(requests[0]).not.toHaveProperty("draftCells");
    expect(rpc).not.toHaveBeenCalled();
  });
});
