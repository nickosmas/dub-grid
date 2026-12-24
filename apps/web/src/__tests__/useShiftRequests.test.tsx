import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useShiftRequests } from "@/hooks/useShiftRequests";
import type { ShiftRequest } from "@/types";

const mockFetchShiftRequests = vi.fn();
const mockClaimShiftRequest = vi.fn();
const mockCreateShiftRequest = vi.fn();
const mockRespondToShiftRequest = vi.fn();
const mockResolveShiftRequest = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockCaptureException = vi.fn();

vi.mock("@/features/schedule/client", () => ({
  cancelShiftRequest: vi.fn(),
  claimShiftRequest: (...args: unknown[]) => mockClaimShiftRequest(...args),
  createShiftRequest: (...args: unknown[]) => mockCreateShiftRequest(...args),
  fetchShiftRequests: (...args: unknown[]) => mockFetchShiftRequests(...args),
  resolveShiftRequest: (...args: unknown[]) => mockResolveShiftRequest(...args),
  respondToShiftRequest: (...args: unknown[]) => mockRespondToShiftRequest(...args),
  volunteerForOpenShift: vi.fn(),
}));

// The hook no longer opens a channel of its own; it lives under the org's
// shiftRequests query prefix, which the shared org realtime channel
// invalidates (build plan item 29). Any use of the raw channel API here
// would be a regression.
const mockCreateBrowserRealtimeChannel = vi.fn();
vi.mock("@/features/account/client", () => ({
  createBrowserRealtimeChannel: (...args: unknown[]) => mockCreateBrowserRealtimeChannel(...args),
  removeBrowserRealtimeChannel: vi.fn(),
}));

// react-query delivers results through a batched notify timer, and this
// suite runs on fake timers, so a resolved fetch only reaches the hook once
// pending timers are flushed too.
async function flush() {
  await act(async () => {
    await Promise.resolve();
    await vi.runOnlyPendingTimersAsync();
  });
}

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

vi.mock("@/lib/sentry", () => ({
  captureException: (...args: unknown[]) => mockCaptureException(...args),
}));

function buildRequest(overrides: Partial<ShiftRequest> = {}): ShiftRequest {
  return {
    id: "request-1",
    orgId: "org-1",
    type: "pickup",
    status: "open",
    requesterEmpId: "requester-1",
    requesterName: "Alex Taylor",
    requesterShiftDate: "2026-04-18",
    requesterState: {
      kind: "worked",
      segments: [{ shiftId: 5, jobId: 8, position: 0 }],
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId: null,
      fromRecurring: false,
    },
    requesterPresentation: {
      label: "Day Shift",
      focusAreaId: 11,
      focusAreaName: "Skilled Nursing",
      displayFocusAreaName: "Skilled Nursing",
      startTime: null,
      endTime: null,
      segments: [
        {
          shiftId: 5,
          jobId: 8,
          label: "D",
          shiftName: "Day Shift",
          jobName: "Nurse",
          startTime: "15:00:00",
          endTime: "23:00:00",
          displayFocusAreaName: "Skilled Nursing",
        },
      ],
    },
    requesterShiftIds: [5],
    requesterJobIds: [8],
    requesterSegments: [
      {
        shiftId: 5,
        jobId: 8,
        label: "D",
        shiftName: "Day Shift",
        jobName: "Nurse",
        startTime: "15:00:00",
        endTime: "23:00:00",
      },
    ],
    requesterAssignmentDefinitionIds: [21],
    requesterShiftLabel: "Day Shift",
    requesterFocusAreaId: 11,
    requesterCustomStartTime: null,
    requesterCustomEndTime: null,
    targetEmpId: null,
    targetName: null,
    targetShiftDate: null,
    targetState: null,
    targetPresentation: null,
    targetShiftIds: null,
    targetJobIds: null,
    targetSegments: null,
    targetAssignmentDefinitionIds: null,
    targetShiftLabel: null,
    targetFocusAreaId: null,
    targetCustomStartTime: null,
    targetCustomEndTime: null,
    absenceTypeId: null,
    parentRequestId: null,
    adminUserId: null,
    adminNote: null,
    expiresAt: "2099-04-19T00:00:00.000Z",
    resolvedAt: null,
    createdAt: "2026-04-17T00:00:00.000Z",
    updatedAt: "2026-04-17T00:00:00.000Z",
    ...overrides,
  };
}

describe("useShiftRequests", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-18T12:00:00.000Z"));
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("hides started active requests using the organization timezone", async () => {
    mockFetchShiftRequests.mockResolvedValue([
      buildRequest({
        id: "started-request",
        requesterPresentation: {
          label: "Morning Pickup",
          focusAreaId: 11,
          focusAreaName: "Skilled Nursing",
          displayFocusAreaName: "Skilled Nursing",
          startTime: null,
          endTime: null,
          segments: [
            {
              shiftId: 5,
              jobId: 8,
              label: "M",
              shiftName: "Morning Shift",
              jobName: "Nurse",
              startTime: "04:00:00",
              endTime: "12:00:00",
              displayFocusAreaName: "Skilled Nursing",
            },
          ],
        },
      }),
      buildRequest({
        id: "future-request",
      }),
    ]);

    const { result } = renderHook(
      () => useShiftRequests("org-1", new Map(), "claimer-1", false, "America/Los_Angeles"),
      { wrapper },
    );

    await flush();

    expect(result.current.requests.map((request) => request.id)).toEqual(["future-request"]);
    expect(result.current.openPickups.map((request) => request.id)).toEqual(["future-request"]);
  });

  it("re-renders on the 30-second tick only when a same-day request drops out", async () => {
    mockFetchShiftRequests.mockResolvedValue([buildRequest({ id: "later-today" })]);
    let renders = 0;
    const { result } = renderHook(
      () => {
        renders += 1;
        return useShiftRequests("org-1", new Map(), "claimer-1", false, "America/Los_Angeles");
      },
      { wrapper },
    );
    await flush();
    expect(result.current.requests.map((request) => request.id)).toEqual(["later-today"]);

    // React may render once more on the first bail-out; after that, a tick
    // that drops nothing must not render at all.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    const settled = renders;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60 * 60_000);
    });
    expect(renders).toBe(settled);

    // The 3 PM Los Angeles shift starts at 22:00 UTC.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60 * 60_000);
    });
    expect(renders).toBeGreaterThan(settled);
    expect(result.current.requests).toEqual([]);
  });

  it("refetches requests after a successful claim even without realtime", async () => {
    mockFetchShiftRequests
      .mockResolvedValueOnce([buildRequest({ id: "claimable-request" })])
      .mockResolvedValueOnce([]);
    mockClaimShiftRequest.mockResolvedValue({ autoApproved: false });

    const { result } = renderHook(
      () => useShiftRequests("org-1", new Map(), "claimer-1", false, "America/Los_Angeles"),
      { wrapper },
    );

    await flush();

    await act(async () => {
      await result.current.claim("claimable-request", "claimer-1");
    });
    await flush();

    expect(result.current.requests).toEqual([]);

    expect(mockClaimShiftRequest).toHaveBeenCalledWith("claimable-request", "claimer-1", "org-1");
    expect(mockFetchShiftRequests).toHaveBeenCalledTimes(2);
    expect(mockToastSuccess).toHaveBeenCalledWith("Claim request sent", {
      description: "Your shift is pending approval.",
    });
  });

  it("says the shift is theirs when the claim settled on the spot", async () => {
    mockFetchShiftRequests.mockResolvedValue([]);
    mockClaimShiftRequest.mockResolvedValue({ autoApproved: true });

    const { result } = renderHook(
      () => useShiftRequests("org-1", new Map(), "claimer-1", true, "America/Los_Angeles"),
      { wrapper },
    );
    await flush();

    await act(async () => {
      await result.current.claim("claimable-request", "claimer-1");
    });

    expect(mockToastSuccess).toHaveBeenCalledWith("Shift is yours", {
      description: "The claim was approved and is on the schedule.",
    });
  });

  it("tells the schedule to reload once an action publishes, and not otherwise", async () => {
    mockFetchShiftRequests.mockResolvedValue([]);
    mockResolveShiftRequest.mockResolvedValue(undefined);
    mockClaimShiftRequest.mockResolvedValueOnce({ autoApproved: false });
    mockClaimShiftRequest.mockResolvedValueOnce({ autoApproved: true });
    const onScheduleChanged = vi.fn();

    const { result } = renderHook(
      () =>
        useShiftRequests("org-1", new Map(), "claimer-1", true, "America/Los_Angeles", null, {
          onScheduleChanged,
        }),
      { wrapper },
    );
    await flush();

    await act(async () => {
      await result.current.resolve("request-1", false);
    });
    await act(async () => {
      await result.current.claim("request-2", "claimer-1");
    });
    expect(onScheduleChanged).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.resolve("request-1", true);
    });
    expect(onScheduleChanged).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.claim("request-3", "claimer-1");
    });
    expect(onScheduleChanged).toHaveBeenCalledTimes(2);
  });

  it("names a targeted pickup, not a swap, when the recipient answers", async () => {
    mockFetchShiftRequests.mockResolvedValue([
      buildRequest({ id: "offer", targetEmpId: "claimer-1", targetName: "Sam Lee" }),
      buildRequest({ id: "swap", type: "swap", targetEmpId: "claimer-1", targetName: "Sam Lee" }),
    ]);
    mockRespondToShiftRequest.mockResolvedValue({ autoApproved: true });

    const { result } = renderHook(
      () => useShiftRequests("org-1", new Map(), "claimer-1", false, "America/Los_Angeles"),
      { wrapper },
    );
    await flush();

    await act(async () => {
      await result.current.respond("offer", "claimer-1", true);
    });
    expect(mockToastSuccess).toHaveBeenLastCalledWith("Pickup approved", {
      description: "The shift is on your schedule.",
    });

    await act(async () => {
      await result.current.respond("offer", "claimer-1", false);
    });
    expect(mockToastSuccess).toHaveBeenLastCalledWith("Pickup declined", {
      description: "They'll see your answer.",
    });

    await act(async () => {
      await result.current.respond("swap", "claimer-1", false);
    });
    expect(mockToastSuccess).toHaveBeenLastCalledWith("Swap declined", {
      description: "They'll see your answer.",
    });
  });

  it("keeps a cover asked of someone by name out of the open shifts", async () => {
    mockFetchShiftRequests.mockResolvedValue([
      buildRequest({ id: "public-pickup" }),
      buildRequest({
        id: "targeted-for-me",
        targetEmpId: "claimer-1",
        targetName: "Casey Target",
        targetShiftDate: "2026-04-18",
        absenceTypeId: 7,
      }),
      buildRequest({
        id: "targeted-for-someone-else",
        targetEmpId: "other-emp",
        targetName: "Other Teammate",
        targetShiftDate: "2026-04-18",
        absenceTypeId: 7,
      }),
    ]);

    const { result } = renderHook(
      () => useShiftRequests("org-1", new Map(), "claimer-1", false, "America/Los_Angeles"),
      { wrapper },
    );

    await flush();

    expect(result.current.openPickups.map((request) => request.id)).toEqual(["public-pickup"]);
    expect(result.current.myRequests.map((request) => request.id)).toEqual(["targeted-for-me"]);
    expect(result.current.badgeCount).toBe(1);
  });

  it("leaves the open shift a call-off left out of the caller's own requests", async () => {
    mockFetchShiftRequests.mockResolvedValue([
      buildRequest({ id: "offer", requesterEmpId: "me" }),
      buildRequest({ id: "leftover", requesterEmpId: "me", parentRequestId: "call-off" }),
      buildRequest({
        id: "claimed-leftover",
        requesterEmpId: "me",
        parentRequestId: "call-off-2",
        status: "pending_approval",
        targetEmpId: "claimer-1",
      }),
    ]);

    const { result } = renderHook(
      () => useShiftRequests("org-1", new Map(), "me", true, "America/Los_Angeles"),
      { wrapper },
    );
    await flush();

    expect(result.current.myRequests.map((request) => request.id)).toEqual(["offer"]);
    expect(result.current.openPickups).toEqual([]);
    // The claim on it is theirs to decide.
    expect(result.current.badgeCount).toBe(1);
  });

  it("refreshes the list when an answer is refused", async () => {
    mockFetchShiftRequests
      .mockResolvedValueOnce([buildRequest({ id: "taken" })])
      .mockResolvedValueOnce([]);
    mockClaimShiftRequest.mockRejectedValue(new Error("This request was already approved."));

    const { result } = renderHook(
      () => useShiftRequests("org-1", new Map(), "claimer-1", false, "America/Los_Angeles"),
      { wrapper },
    );
    await flush();
    await act(async () => {
      await result.current.claim("taken", "claimer-1");
    });
    await flush();

    expect(mockToastError).toHaveBeenCalledWith("This request was already approved.");
    expect(result.current.requests).toEqual([]);
  });

  it("promises no instant approval while a Gridmaster acts as someone", async () => {
    mockFetchShiftRequests.mockResolvedValue([]);
    mockCreateShiftRequest.mockResolvedValue({ requestId: "r", autoApproved: false });

    const { result } = renderHook(
      () =>
        useShiftRequests("org-1", new Map(), "me", true, "America/Los_Angeles", null, {
          impersonating: true,
        }),
      { wrapper },
    );
    await flush();
    await act(async () => {
      await result.current.create("swap", "me", "2026-04-20", "claimer-1", "2026-04-21");
    });

    expect(mockToastSuccess).toHaveBeenCalledWith("Swap request sent", {
      description: "If they accept, a manager decides next.",
    });
  });

  it("calls a rejected request declined", async () => {
    mockFetchShiftRequests.mockResolvedValue([]);
    mockResolveShiftRequest.mockResolvedValue(undefined);
    const { result } = renderHook(
      () => useShiftRequests("org-1", new Map(), "me", true, "America/Los_Angeles"),
      { wrapper },
    );
    await flush();
    await act(async () => {
      await result.current.resolve("request-1", false);
    });

    expect(mockToastSuccess).toHaveBeenCalledWith("Request declined");
  });

  it("counts what needs an approver, matching the board's Needs you", async () => {
    mockFetchShiftRequests.mockResolvedValue([
      buildRequest({ id: "public-pickup" }),
      buildRequest({ id: "pending-swap", type: "swap", status: "pending_approval" }),
      buildRequest({
        id: "targeted-for-me",
        targetEmpId: "claimer-1",
        targetName: "Casey Target",
        targetShiftDate: "2026-04-18",
        absenceTypeId: 7,
      }),
    ]);

    const { result } = renderHook(
      () => useShiftRequests("org-1", new Map(), "claimer-1", true, "America/Los_Angeles"),
      { wrapper },
    );

    await flush();

    // The open pickup waits on nobody in particular, so it isn't counted.
    expect(result.current.badgeCount).toBe(2);
  });

  it("omits date filters by default but threads them through when a dateRange is given", async () => {
    mockFetchShiftRequests.mockResolvedValue([]);

    const { rerender } = renderHook(
      ({ dateRange }: { dateRange?: { startDate: string; endDate: string } }) =>
        useShiftRequests("org-1", new Map(), "claimer-1", false, "America/Los_Angeles", dateRange),
      { initialProps: {}, wrapper },
    );

    await flush();

    expect(mockFetchShiftRequests).toHaveBeenLastCalledWith(
      "org-1",
      expect.any(Map),
      expect.not.objectContaining({ startDate: expect.anything() }),
    );

    rerender({ dateRange: { startDate: "2026-04-14", endDate: "2026-04-20" } });

    await flush();

    expect(mockFetchShiftRequests).toHaveBeenLastCalledWith(
      "org-1",
      expect.any(Map),
      expect.objectContaining({ startDate: "2026-04-14", endDate: "2026-04-20" }),
    );
  });

  it("does not open a realtime channel of its own", async () => {
    mockFetchShiftRequests.mockResolvedValue([]);

    renderHook(
      () => useShiftRequests("org-1", new Map(), "claimer-1", false, "America/Los_Angeles"),
      { wrapper },
    );
    await flush();

    expect(mockCreateBrowserRealtimeChannel).not.toHaveBeenCalled();
  });

  it("fetches every status when asked and still reports only the active ones", async () => {
    mockFetchShiftRequests.mockResolvedValue([
      buildRequest({ id: "open-request", status: "open" }),
      buildRequest({ id: "settled-request", status: "approved" }),
    ]);

    const { result } = renderHook(
      () =>
        useShiftRequests(
          "org-1",
          new Map(),
          "claimer-1",
          false,
          "America/Los_Angeles",
          { startDate: "2026-04-14", endDate: "2026-04-20" },
          { includeAllStatuses: true },
        ),
      { wrapper },
    );
    await flush();

    expect(mockFetchShiftRequests).toHaveBeenLastCalledWith(
      "org-1",
      expect.any(Map),
      expect.not.objectContaining({ status: expect.anything() }),
    );
    expect(result.current.allRequests.map((request) => request.id)).toEqual([
      "open-request",
      "settled-request",
    ]);
    expect(result.current.requests.map((request) => request.id)).toEqual(["open-request"]);
  });
});
