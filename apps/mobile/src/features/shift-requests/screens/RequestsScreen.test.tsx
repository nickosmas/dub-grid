import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule, createScreenModule } from "../../../test/native";

const useMutation = vi.fn();
const useInfiniteQuery = vi.fn();
const useQuery = vi.fn();
// `useOptimisticMutation` reaches for the client to patch and roll back the
// cache. One shared stub so tests can assert what the lifecycle wrote.
const queryClientStub = {
  cancelQueries: vi.fn(),
  getQueryData: vi.fn(),
  setQueryData: vi.fn(),
  removeQueries: vi.fn(),
  invalidateQueries: vi.fn(),
};
const useQueryClient = vi.fn(() => queryClientStub);
const useAccessToken = vi.fn();
const useBootstrap = vi.fn();
const useLocalSearchParams = vi.fn();
const routerPush = vi.fn();
const pushToast = vi.fn();
const { getShiftRequestHistory, getShiftRequests } = vi.hoisted(() => ({
  getShiftRequestHistory: vi.fn(),
  getShiftRequests: vi.fn(),
}));

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("@tanstack/react-query", () => ({
  onlineManager: {
    isOnline: () => true,
  },
  keepPreviousData: (previousData: unknown) => previousData,
  useInfiniteQuery,
  useMutation,
  // The working list has its own tests; here nobody can see the schedule.
  useQueries: () => [],
  useQuery,
  useQueryClient,
}));

/** The native header's title, which no test renderer draws. */
let headerTitle: string | undefined;
// The native header's search field and bar buttons, as plain elements a test
// can find by label and press.
vi.mock("expo-router", async () => {
  const React = await import("react");
  type ButtonProps = { accessibilityLabel?: string; onPress?: () => void };
  const Toolbar = Object.assign(
    ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    {
      Button: ({ accessibilityLabel, onPress }: ButtonProps) =>
        React.createElement("button", { "aria-label": accessibilityLabel, onClick: onPress }),
      View: ({ children }: { children?: React.ReactNode }) =>
        React.createElement(React.Fragment, null, children),
    },
  );
  const SearchBar = ({
    placeholder,
    onChangeText,
    onFocus,
  }: {
    placeholder?: string;
    onChangeText?: (event: { nativeEvent: { text: string } }) => void;
    onFocus?: () => void;
  }) =>
    React.createElement("input", {
      "aria-label": placeholder,
      onFocus,
      onChange: (event: { target: { value: string } }) =>
        onChangeText?.({ nativeEvent: { text: event.target.value } }),
    });
  return {
    router: { push: routerPush, setParams: vi.fn() },
    Stack: {
      Toolbar,
      SearchBar,
      Screen: ({ options }: { options?: { title?: string } }) => {
        if (options?.title) headerTitle = options.title;
        return null;
      },
    },
    useIsFocused: () => true,
    useLocalSearchParams,
  };
});

let refreshPage: (() => unknown) | undefined;
vi.mock("../../../shared/components/Screen", async () => {
  const React = await import("react");
  const module = createScreenModule(React);
  type ScreenProps = React.ComponentProps<typeof module.Screen> & { onRefresh?: () => unknown };
  return {
    ...module,
    Screen: ({ onRefresh, ...props }: ScreenProps) => {
      if (onRefresh) refreshPage = onRefresh;
      return React.createElement(module.Screen, props);
    },
  };
});

/** Set for a test on the open iPhone Duo: the list, and the pane beside it. */
let splitLayout: { listWidth: number; tall: boolean } | null = null;
vi.mock("../../../shared/layout/SplitView", async (importOriginal) => {
  const React = await import("react");
  return {
    ...(await importOriginal<typeof import("../../../shared/layout/SplitView")>()),
    useSplitLayout: () => splitLayout,
    SplitView: ({ list, detail }: { list: React.ReactNode; detail: React.ReactNode }) =>
      React.createElement(
        React.Fragment,
        null,
        React.createElement("div", { "data-testid": "list" }, list),
        React.createElement("div", { "data-testid": "pane" }, detail),
      ),
  };
});

vi.mock("../../auth/hooks/useAccessToken", () => ({
  useAccessToken,
}));

vi.mock("../../auth/hooks/useBootstrap", () => ({
  useBootstrap,
}));

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast,
  }),
}));

vi.mock("../../../shared/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../shared/lib/api")>();
  return { ...actual, getShiftRequestHistory, getShiftRequests };
});

let RequestsScreen: (typeof import("./RequestsScreen"))["default"];

function buildHistoryRequest(id: string, requesterName: string, requesterShiftDate: string) {
  return {
    id,
    requesterName,
    requesterShiftDate,
    createdAt: `${requesterShiftDate}T18:00:00.000Z`,
    resolvedAt: `${requesterShiftDate}T18:00:00.000Z`,
    status: "approved",
    type: "calloff",
    requesterShiftLabel: "Day",
    // Someone else's request: the viewer's own reads "You" instead of the name.
    requesterEmpId: "emp-7",
    targetEmpId: null,
    requesterPresentation: {
      label: "Day Shift",
      segments: [],
    },
    requesterState: {
      customStartTime: "07:00:00",
      customEndTime: "15:00:00",
    },
  };
}

beforeAll(async () => {
  RequestsScreen = (await import("./RequestsScreen")).default;
});

/** A section's heading on the page, beside the tile that carries the same name. */
const sectionHeading = (name: string) => {
  const heading = screen.getAllByText(name).find((node) => node.getAttribute("role") === "header");
  if (!heading) throw new Error(`No heading named ${name}`);
  return heading;
};

describe("RequestsScreen", () => {
  beforeEach(() => {
    vi.setSystemTime(new Date("2026-04-16T12:00:00.000Z"));
    splitLayout = null;

    useMutation.mockReset();
    useInfiniteQuery.mockReset();
    useQuery.mockReset();
    for (const stub of Object.values(queryClientStub)) {
      stub.mockReset();
    }
    useAccessToken.mockReset();
    useBootstrap.mockReset();
    useLocalSearchParams.mockReset();
    routerPush.mockReset();
    pushToast.mockReset();
    getShiftRequestHistory.mockReset();
    getShiftRequests.mockReset();

    useAccessToken.mockReturnValue("token-123");
    useLocalSearchParams.mockReturnValue({});
    useBootstrap.mockReturnValue({
      data: {
        linkedEmployee: {
          id: "emp-1",
          focusAreaIds: [2],
        },
        currentOrg: {
          timezone: null,
        },
        effectiveRole: "admin",
        permissions: {
          canEditShifts: false,
          canApproveShiftRequests: true,
          canManageEmployees: false,
        },
        absenceTypes: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: { pages: [{ requests: [], nextCursor: null }] },
      error: null,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: vi.fn().mockResolvedValue(undefined),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the loading state before requests are available", async () => {
    useQuery.mockReturnValue({
      data: undefined,
      error: null,
      isFetching: false,
      isLoading: true,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    // Held back briefly so a fast response never flashes a skeleton.
    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();

    // Skeletons carry the loading state on their own; a headline over them
    // repeats what their shape already says.
    expect(await screen.findByTestId("skeleton")).toBeInTheDocument();
    expect(screen.queryByText("Loading shift requests")).not.toBeInTheDocument();
    expect(screen.queryByText(/Bringing your active requests/)).not.toBeInTheDocument();

    // Every tab counts something, and the counts are 0 until the queries land.
    // Painting the real strip here made each badge pop in afterwards and shove
    // the pills along the moment the screen finished loading.
    expect(screen.queryByRole("tab", { name: "Available" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Mine" })).not.toBeInTheDocument();
  });

  it("keeps request tokens in cancellable request closures, not query keys", () => {
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [], range: null, entries: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    render(<RequestsScreen />);
    const signal = new AbortController().signal;
    const requestOptions = useQuery.mock.calls
      .map(([options]) => options)
      .find((options) => options.queryKey?.[1] === "requests" && options.queryKey?.length === 5);
    const historyOptions = useInfiniteQuery.mock.calls[0]?.[0];

    requestOptions.queryFn({ signal });
    historyOptions.queryFn({ pageParam: null, signal });

    expect(JSON.stringify(requestOptions.queryKey)).not.toContain("token-123");
    expect(JSON.stringify(historyOptions.queryKey)).not.toContain("token-123");
    expect(getShiftRequests).toHaveBeenCalledWith(
      "token-123",
      { startDate: "2026-04-16", endDate: "2026-04-29" },
      signal,
    );
    expect(getShiftRequestHistory).toHaveBeenCalledWith(
      "token-123",
      { limit: 25, cursorCreatedAt: undefined, cursorId: undefined },
      signal,
    );
  });

  it("shows a retryable query error state", () => {
    const refetch = vi.fn();
    useQuery.mockReturnValue({
      data: undefined,
      error: new Error("Request failed"),
      isFetching: false,
      isLoading: false,
      refetch,
    });

    render(<RequestsScreen />);

    expect(screen.getByText("Couldn't load requests")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Try again"));
    expect(refetch).toHaveBeenCalled();
  });

  it("shows a success toast after a request action completes", async () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    useQuery.mockReturnValue({
      data: {
        openShifts: [],
        requests: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch,
    });

    render(<RequestsScreen />);

    const mutationConfig = useMutation.mock.calls[0][0] as {
      onSuccess: (
        result: unknown,
        variables: {
          requestId: string;
          body: { action: string; approved?: boolean };
        },
      ) => Promise<void>;
    };

    await act(async () => {
      await mutationConfig.onSuccess(undefined, {
        requestId: "request-1",
        body: { action: "resolve", approved: true },
      });
    });

    expect(pushToast).toHaveBeenCalledWith({
      tone: "success",
      title: "Request approved",
      message: "It's on the schedule.",
    });
  });

  it("marks a resolved request approved in the cache before the request returns", async () => {
    useQuery.mockReturnValue({
      data: { openShifts: [], requests: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    const mutationConfig = useMutation.mock.calls[0][0] as {
      onMutate: (variables: {
        requestId: string;
        body: { action: string; approved?: boolean };
      }) => Promise<unknown>;
    };

    queryClientStub.getQueryData.mockReturnValue({
      openShifts: [],
      requests: [{ id: "request-1", status: "pending_approval" }],
    });

    await act(async () => {
      await mutationConfig.onMutate({
        requestId: "request-1",
        body: { action: "resolve", approved: true },
      });
    });

    // Cancel first, or an in-flight refetch lands on top of the patch.
    expect(queryClientStub.cancelQueries).toHaveBeenCalled();
    const [, updater] = queryClientStub.setQueryData.mock.calls[0];
    expect(
      (updater as (previous: unknown) => { requests: { status: string }[] })({
        openShifts: [],
        requests: [{ id: "request-1", status: "pending_approval" }],
      }).requests[0].status,
    ).toBe("approved");
  });

  it("leaves a claim to the server rather than guessing the resulting status", async () => {
    useQuery.mockReturnValue({
      data: { openShifts: [], requests: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    const mutationConfig = useMutation.mock.calls[0][0] as {
      onMutate: (variables: { requestId: string; body: { action: string } }) => Promise<unknown>;
    };

    await act(async () => {
      await mutationConfig.onMutate({
        requestId: "request-1",
        body: { action: "claim", claimerEmpId: "emp-1" } as never,
      });
    });

    // Claiming cascades into schedule cells the client cannot predict.
    expect(queryClientStub.setQueryData).not.toHaveBeenCalled();
  });

  it("shows the empty state when no requests exist", () => {
    useQuery.mockReturnValue({
      data: {
        requests: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: {
        pages: [
          {
            requests: [buildHistoryRequest("history-1", "Saved History", "2025-12-01")],
            nextCursor: null,
          },
        ],
      },
      error: null,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(screen.getByText("Nothing needs you")).toBeInTheDocument();
    // Past requests floats at the empty page's foot, as on a full one.
    expect(screen.queryByRole("button", { name: "See past requests" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Past requests" }));
    expect(routerPush).toHaveBeenCalledWith("/(tabs)/requests/history");
  });

  it("offers no Past requests when there are none", () => {
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(screen.getByText("Nothing needs you")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "See past requests" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Past requests" })).toBeNull();
  });

  it("keeps Past requests when the history failed to load, so its page can retry", () => {
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: undefined,
      error: new Error("offline"),
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(screen.getByRole("button", { name: "Past requests" })).toBeInTheDocument();
  });

  it("points an empty page at the schedule, where requests start", () => {
    const bootstrap = useBootstrap();
    useBootstrap.mockReturnValue({
      ...bootstrap,
      data: {
        ...bootstrap.data,
        permissions: { ...bootstrap.data.permissions, canViewSchedule: true },
      },
    });
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(screen.getByText("Nothing needs you")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Open shifts you can pick up show here. To drop or swap a shift, open it in Schedule.",
      ),
    ).toBeInTheDocument();
  });

  it("tells the asker, in Your requests, who their request waits on", () => {
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "req-cover",
            requesterName: "Alex Kim",
            requesterShiftDate: "2026-04-18",
            status: "open",
            type: "pickup",
            requesterShiftLabel: "Evening",
            requesterEmpId: "emp-1",
            targetEmpId: "emp-4",
            targetName: "Laura Marshall",
            absenceTypeId: 4,
            requesterPresentation: { label: "Evening Shift" },
          },
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(screen.getByText("Waiting for Laura to respond")).toBeInTheDocument();
  });

  it("points someone without the Schedule tab at Home, where their shifts are", () => {
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: {
        pages: [
          {
            requests: [buildHistoryRequest("history-1", "Saved History", "2025-12-01")],
            nextCursor: null,
          },
        ],
      },
      error: null,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    // No Schedule tab for this viewer, so their own shifts are on Home.
    expect(
      screen.getByText(
        "Open shifts you can pick up show here. To drop or swap a shift, open it on Home.",
      ),
    ).toBeInTheDocument();
  });

  it("shows coverage-gap open shifts on the Requests tab and claims one from its sheet", () => {
    vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
    const mutate = vi.fn();
    const openShift = {
      id: "coverage-gap-1",
      date: "2026-04-19",
      focusAreaId: 2,
      focusAreaName: "Skilled Nursing",
      needed: 1,
      state: {
        kind: "worked",
        segments: [{ shiftId: 1, jobId: 20, position: 0 }],
        absenceTypeId: null,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      presentation: {
        label: "Day Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "07:00:00",
        endTime: "15:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 20,
            shiftName: "Day Shift",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
            isMentored: true,
          },
        ],
      },
    };
    useQuery.mockReturnValue({
      data: {
        openShifts: [openShift],
        requests: [],
        entries: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate,
    });

    const { unmount } = render(<RequestsScreen />);

    // One open shift is a tile with its count over its row, as many are.
    expect(screen.getByRole("button", { name: "Open shifts, 1" })).toBeInTheDocument();
    expect(sectionHeading("Open shifts")).toBeInTheDocument();
    // The row only reads; Claim waits in the sheet it opens.
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Day Shift needs 1 person\./ }));
    expect(screen.getByText("1 person needed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Claim" }));
    // UIKit shows one sheet at a time: the confirmation follows the sheet out.
    act(() => void vi.advanceTimersByTime(600));
    expect(screen.getByText("Claim this shift?")).toBeInTheDocument();
    // This viewer can approve, so the claim lands on the schedule at once.
    expect(
      screen.getByText("You can approve requests, so it goes on the schedule right away."),
    ).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole("alert")).getByRole("button", {
        name: "Claim",
      }),
    );

    expect(mutate).toHaveBeenCalledWith(
      {
        requestId: "coverage-gap-1",
        body: {
          action: "volunteer_open_shift",
          empId: "emp-1",
          shiftDate: "2026-04-19",
          focusAreaId: 2,
          state: openShift.state,
        },
        requestType: null,
      },
      expect.objectContaining({ onSettled: expect.any(Function) }),
    );
    unmount();

    // Its page is the open shift's card. The day is the card's tile: Sunday is
    // next week, so the tile names the month and the time names the weekday.
    useLocalSearchParams.mockReturnValue({ id: "coverage-gap-1" });
    render(<RequestsScreen page />);
    expect(screen.getByLabelText("Sun, Apr 19")).toHaveTextContent("APR19");
    expect(screen.queryByText("Sun, Apr 19")).not.toBeInTheDocument();
    expect(screen.getByText("Day Shift")).toBeInTheDocument();
    const mentoredJobPill = screen.getByLabelText("Job Nurse mentored assignment");
    expect(mentoredJobPill).toHaveTextContent("Nurse");
    expect(mentoredJobPill).toHaveTextContent("(Mentored)");
    expect(mentoredJobPill).not.toHaveTextContent("(MENTORED)");
    expect(screen.queryByLabelText("Mentored assignment")).not.toBeInTheDocument();
    expect(screen.getByText(/^Skilled Nursing · \d+ needed$/)).toBeInTheDocument();
    expect(screen.getAllByText("Sun 7:00 AM - 3:00 PM")).toHaveLength(1);
    const pageText = document.body.textContent ?? "";
    // Shift name, then its job pill on the same row, then the time, then the
    // focus area and how many are needed.
    expect(pageText.indexOf("Day Shift")).toBeLessThan(pageText.indexOf("Nurse"));
    expect(pageText.indexOf("Nurse")).toBeLessThan(pageText.indexOf("Sun 7:00 AM - 3:00 PM"));
    expect(pageText.indexOf("7:00 AM - 3:00 PM")).toBeLessThan(pageText.indexOf("Skilled Nursing"));
  });

  it("lists a claim waiting on a manager once, with your requests", () => {
    const state = {
      kind: "worked",
      focusAreaId: 2,
      segments: [{ shiftId: 1, jobId: 20, position: 0 }],
      customStartTime: null,
      customEndTime: null,
    };
    const presentation = {
      label: "Day Shift",
      focusAreaId: 2,
      startTime: "07:00:00",
      endTime: "15:00:00",
      segments: [],
    };
    const bootstrap = useBootstrap();
    useBootstrap.mockReturnValue({
      ...bootstrap,
      data: {
        ...bootstrap.data,
        effectiveRole: "user",
        permissions: { canEditShifts: false, canApproveShiftRequests: false },
      },
    } as never);
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "claim-1",
            requesterName: "Alex Kim",
            requesterEmpId: "emp-1",
            requesterShiftDate: "2026-04-19",
            requesterShiftLabel: "Day",
            requesterState: state,
            requesterPresentation: presentation,
            status: "pending_approval",
            type: "pickup",
            targetEmpId: null,
            parentRequestId: null,
            createdAt: "2026-04-15T16:00:00.000Z",
          },
        ],
        openShifts: [
          { id: "gap-1", date: "2026-04-19", focusAreaId: 2, needed: 1, state, presentation },
        ],
        entries: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    // Its tile and the heading over its row.
    expect(screen.getAllByText("Your requests")).toHaveLength(2);
    expect(screen.queryByText("Open shifts")).not.toBeInTheDocument();
  });

  it("opens an open shift's row as a sheet holding Claim, and its page keeps Claim at its foot", () => {
    vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
    const openShift = {
      id: "coverage-gap-1",
      date: "2026-04-19",
      focusAreaId: 2,
      focusAreaName: "Skilled Nursing",
      needed: 1,
      state: {
        kind: "worked",
        segments: [{ shiftId: 1, jobId: 20, position: 0 }],
        absenceTypeId: null,
        customStartTime: null,
        customEndTime: null,
        seriesId: null,
        fromRecurring: false,
      },
      presentation: {
        label: "Day Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "07:00:00",
        endTime: "15:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 20,
            shiftName: "Day Shift",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      },
    };
    useQuery.mockReturnValue({
      data: { openShifts: [openShift], requests: [], entries: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn() });

    const { unmount } = render(<RequestsScreen />);

    // The row opens the open shift over the list, not its page.
    fireEvent.click(screen.getByRole("button", { name: /^Day Shift needs 1 person\./ }));
    expect(routerPush).not.toHaveBeenCalled();
    expect(screen.getByText("1 person needed")).toBeInTheDocument();
    // Claim in the sheet only asks to claim it.
    fireEvent.click(screen.getByRole("button", { name: "Claim" }));
    act(() => void vi.advanceTimersByTime(600));
    expect(screen.getByText("Claim this shift?")).toBeInTheDocument();
    unmount();

    // Its page: the card with Claim, titled by the header.
    useLocalSearchParams.mockReturnValue({ id: "coverage-gap-1" });
    const page = render(<RequestsScreen page />);
    expect(screen.getByRole("button", { name: "Claim" })).toBeInTheDocument();
    expect(screen.queryByText("This request isn't here")).not.toBeInTheDocument();
    page.unmount();

    // Once it's taken, the page says the shift isn't open anymore.
    useQuery.mockReturnValue({
      data: { openShifts: [], requests: [], entries: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    render(<RequestsScreen page />);
    expect(screen.getByText("This shift isn't open anymore")).toBeInTheDocument();
  });

  it("opens a finished request's page as its receipt, not the waiting page", () => {
    useQuery.mockReturnValue({
      data: { openShifts: [], requests: [], entries: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: {
        pages: [
          {
            requests: [buildHistoryRequest("req-done", "Dana Price", "2026-04-10")],
            nextCursor: null,
          },
        ],
      },
      error: null,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: vi.fn().mockResolvedValue(undefined),
    });
    useLocalSearchParams.mockReturnValue({ id: "req-done" });

    render(<RequestsScreen page />);

    expect(screen.getByTestId("past-request-receipt")).toBeInTheDocument();
    expect(screen.getByTestId("request-mark-arrow_down-lost")).toBeInTheDocument();
    expect(screen.queryByText(/^Working /)).toBeNull();
  });

  it("shows why a manager-visible open shift cannot be volunteered for", () => {
    const mutate = vi.fn();
    useQuery.mockReturnValue({
      data: {
        openShifts: [
          {
            id: "coverage-gap-blocked",
            date: "2026-04-19",
            focusAreaId: 2,
            focusAreaName: "Skilled Nursing",
            needed: 1,
            canVolunteer: false,
            volunteerBlockReason: "You aren't in the schedule area this shift needs.",
            state: {
              kind: "worked",
              segments: [{ shiftId: 1, jobId: 20, position: 0 }],
              absenceTypeId: null,
              customStartTime: null,
              customEndTime: null,
              seriesId: null,
              fromRecurring: false,
            },
            presentation: {
              label: "Day Shift",
              focusAreaId: 2,
              focusAreaName: "Skilled Nursing",
              displayFocusAreaName: "Skilled Nursing",
              startTime: "07:00:00",
              endTime: "15:00:00",
              segments: [],
            },
          },
        ],
        requests: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate,
    });

    render(<RequestsScreen />);

    fireEvent.click(screen.getByRole("button", { name: /^Day Shift needs 1 person\./ }));
    expect(
      screen.getByText("You aren't in the schedule area this shift needs."),
    ).toBeInTheDocument();
    // Its sheet says why, and offers no Claim.
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
    expect(mutate).not.toHaveBeenCalled();
  });

  it("lists open shifts and teammates' offers in day order, each row carrying its day", () => {
    useQuery.mockReturnValue({
      data: {
        openShifts: [
          {
            id: "open-late",
            date: "2026-04-19",
            focusAreaId: 2,
            focusAreaName: "Skilled Nursing",
            needed: 1,
            state: {
              kind: "worked",
              segments: [{ shiftId: 1, jobId: 20, position: 0 }],
              absenceTypeId: null,
              customStartTime: null,
              customEndTime: null,
              seriesId: null,
              fromRecurring: false,
            },
            presentation: {
              label: "Later Open Shift",
              focusAreaId: 2,
              focusAreaName: "Skilled Nursing",
              displayFocusAreaName: "Skilled Nursing",
              startTime: "15:00:00",
              endTime: "23:00:00",
              segments: [],
            },
          },
        ],
        requests: [
          {
            id: "request-early",
            createdAt: "2026-04-15T00:00:00.000Z",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-18",
            status: "open",
            type: "pickup",
            requesterShiftLabel: "Early Pickup",
            requesterEmpId: "emp-2",
            targetEmpId: null,
            requesterPresentation: {
              label: "Early Pickup",
              segments: [],
            },
            requesterState: {
              customStartTime: "07:00:00",
              customEndTime: "15:00:00",
            },
          },
          {
            id: "request-late",
            createdAt: "2026-04-15T00:00:00.000Z",
            requesterName: "Ivy Stone",
            requesterShiftDate: "2026-04-18",
            status: "open",
            type: "pickup",
            requesterShiftLabel: "Later Pickup",
            requesterEmpId: "emp-3",
            targetEmpId: null,
            requesterPresentation: {
              label: "Later Pickup",
              segments: [],
            },
            requesterState: {
              customStartTime: "15:00:00",
              customEndTime: "23:00:00",
            },
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    // A teammate's offer anyone can take is an open shift too: one tile for
    // all three, over its soonest rows in day order, with no day headings.
    expect(screen.getByRole("button", { name: "Open shifts, 3" })).toBeInTheDocument();
    expect(sectionHeading("Open shifts")).toBeInTheDocument();
    const mina = screen.getByRole("button", { name: /^Mina Diaz\./ });
    const ivy = screen.getByRole("button", { name: /^Ivy Stone\./ });
    const open = screen.getByRole("button", { name: /^Later Open Shift needs 1 person\./ });
    const follows = (first: Element, second: Element) =>
      Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(mina, ivy)).toBe(true);
    expect(follows(ivy, open)).toBe(true);
    // Each row names its own day.
    expect(within(mina).getByText("Sat, Apr 18")).toBeInTheDocument();
    expect(within(ivy).getByText("Sat, Apr 18")).toBeInTheDocument();
    expect(within(open).getByText("Sun, Apr 19")).toBeInTheDocument();
  });

  it("shows split-shift segments on an open shift's page and a swap's page", () => {
    useQuery.mockReturnValue({
      data: {
        openShifts: [
          {
            id: "split-open",
            date: "2026-04-19",
            focusAreaId: 2,
            focusAreaName: "Skilled Nursing",
            needed: 1,
            state: {
              kind: "worked",
              segments: [
                { shiftId: 1, jobId: 20, position: 0 },
                { shiftId: 2, jobId: 21, position: 1 },
              ],
              absenceTypeId: null,
              customStartTime: null,
              customEndTime: null,
              seriesId: null,
              fromRecurring: false,
            },
            presentation: {
              label: "Day Shift / Evening Shift",
              focusAreaId: 2,
              focusAreaName: "Skilled Nursing",
              displayFocusAreaName: "Skilled Nursing",
              startTime: "07:00:00",
              endTime: "23:00:00",
              segments: [
                {
                  shiftId: 1,
                  jobId: 20,
                  shiftName: "Day Shift",
                  jobName: "Nurse",
                  startTime: "07:00:00",
                  endTime: "15:00:00",
                  displayFocusAreaName: "Skilled Nursing",
                },
                {
                  shiftId: 2,
                  jobId: 21,
                  shiftName: "Evening Shift",
                  jobName: "Lead",
                  startTime: "15:00:00",
                  endTime: "23:00:00",
                  displayFocusAreaName: "Skilled Nursing",
                },
              ],
            },
          },
        ],
        requests: [
          {
            id: "split-request",
            createdAt: "2026-04-15T16:00:00.000Z",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-18",
            status: "open",
            type: "swap",
            requesterShiftLabel: "Morning / Desk",
            requesterEmpId: "emp-2",
            targetEmpId: "emp-1",
            targetName: "Alex Kim",
            targetShiftDate: "2026-04-19",
            requesterPresentation: {
              label: "Morning Shift / Desk Shift",
              segments: [
                {
                  shiftId: 3,
                  jobId: 22,
                  shiftName: "Morning Shift",
                  jobName: "Nurse",
                  startTime: "06:00:00",
                  endTime: "10:00:00",
                  displayFocusAreaName: "Skilled Nursing",
                },
                {
                  shiftId: 4,
                  jobId: 23,
                  shiftName: "Desk Shift",
                  jobName: "Coordinator",
                  startTime: "10:00:00",
                  endTime: "14:00:00",
                  displayFocusAreaName: "Skilled Nursing",
                },
              ],
            },
            requesterState: {
              kind: "worked",
              segments: [
                { shiftId: 3, jobId: 22, position: 0 },
                { shiftId: 4, jobId: 23, position: 1 },
              ],
              customStartTime: null,
              customEndTime: null,
            },
            targetPresentation: {
              label: "Target Day / Target Evening",
              segments: [
                {
                  shiftId: 5,
                  jobId: 24,
                  shiftName: "Target Day",
                  jobName: "Nurse",
                  startTime: "07:00:00",
                  endTime: "15:00:00",
                  displayFocusAreaName: "Skilled Nursing",
                },
                {
                  shiftId: 6,
                  jobId: 25,
                  shiftName: "Target Evening",
                  jobName: "Lead",
                  startTime: "15:00:00",
                  endTime: "23:00:00",
                  displayFocusAreaName: "Skilled Nursing",
                },
              ],
            },
            targetState: {
              kind: "worked",
              segments: [
                { shiftId: 5, jobId: 24, position: 0 },
                { shiftId: 6, jobId: 25, position: 1 },
              ],
              customStartTime: null,
              customEndTime: null,
            },
          },
        ],
        entries: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    const overview = render(<RequestsScreen />);
    // One page: the swap asked of you and the open shift each have a tile.
    expect(screen.getByRole("button", { name: "Needs you, 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open shifts, 1" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Multiple shifts, 2 shifts")).toBeNull();
    overview.unmount();

    // The open shift's page names each part of it.
    useLocalSearchParams.mockReturnValue({ id: "split-open" });
    const openShiftPage = render(<RequestsScreen page />);
    expect(screen.getAllByText("Day Shift").length).toBeGreaterThan(0);
    expect(screen.getByText("Evening Shift")).toBeInTheDocument();
    openShiftPage.unmount();

    useLocalSearchParams.mockReturnValue({ id: "split-request" });
    render(<RequestsScreen page />);

    // A swap's page holds both shifts: a sentence says who asked whom, and
    // each panel says whose shift it is, with "you" wherever the viewer is
    // that person.
    expect(screen.getByText("Mina Diaz asked you to swap shifts")).toBeInTheDocument();
    expect(screen.getByText("Mina Diaz's shift")).toBeInTheDocument();
    expect(screen.getByText("Your shift")).toBeInTheDocument();
    expect(screen.getByText("Morning Shift")).toBeInTheDocument();
    expect(screen.getByText("Desk Shift")).toBeInTheDocument();
    expect(screen.getByText("Target Day")).toBeInTheDocument();
    expect(screen.getByText("Target Evening")).toBeInTheDocument();
    // Each shift shows by its own name, never "Shift 1" or "Shift 2".
    expect(screen.queryByText(/^Shift \d$/)).toBeNull();
    // While open, the sentence names the kind, so the card carries no pill;
    // "Open" on a swap read as an open shift.
    expect(screen.queryByText("Swap request")).not.toBeInTheDocument();
    expect(screen.queryByText("Open")).not.toBeInTheDocument();
    expect(screen.getByTestId("request-swap-disc")).toBeInTheDocument();
  });

  it("uses the org timezone to mark today's tile on an open shift's page", () => {
    useBootstrap.mockReturnValue({
      data: {
        linkedEmployee: {
          id: "emp-1",
          focusAreaIds: [2],
        },
        currentOrg: {
          timezone: "America/Los_Angeles",
        },
        effectiveRole: "admin",
        permissions: {
          canApproveShiftRequests: true,
        },
        absenceTypes: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    vi.setSystemTime(new Date("2026-04-16T06:30:00.000Z"));
    useQuery.mockReturnValue({
      data: {
        openShifts: [
          {
            id: "coverage-gap-1",
            date: "2026-04-16",
            focusAreaId: 2,
            focusAreaName: "Skilled Nursing",
            needed: 1,
            state: {
              kind: "worked",
              segments: [{ shiftId: 1, jobId: 20, position: 0 }],
              absenceTypeId: null,
              customStartTime: null,
              customEndTime: null,
              seriesId: null,
              fromRecurring: false,
            },
            presentation: {
              label: "Day Shift",
              focusAreaId: 2,
              focusAreaName: "Skilled Nursing",
              displayFocusAreaName: "Skilled Nursing",
              startTime: "07:00:00",
              endTime: "15:00:00",
              segments: [],
            },
          },
        ],
        requests: [],
        entries: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useLocalSearchParams.mockReturnValue({ id: "coverage-gap-1" });

    render(<RequestsScreen page />);

    // Apr 16 in UTC, but still Apr 15 in Los Angeles: the tile isn't today's.
    expect(screen.getByLabelText("Thu, Apr 16")).toBeInTheDocument();
    expect(screen.queryByTestId("request-ticket-today")).not.toBeInTheDocument();

    vi.setSystemTime(new Date("2026-04-16T09:00:00.000Z"));
    cleanup();
    render(<RequestsScreen page />);
    expect(screen.getByTestId("request-ticket-today")).toHaveAccessibleName("Thu, Apr 16");
  });

  it("does not render an inline error card when mutation state carries an error", () => {
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "req-1",
            createdAt: "2026-04-15T16:00:00.000Z",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-17",
            status: "open",
            type: "pickup",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-2",
            targetEmpId: null,
            requesterPresentation: {
              label: "Day Shift",
              segments: [
                {
                  isMentored: true,
                },
              ],
            },
            requesterState: {
              kind: "worked",
              segments: [{ shiftId: 1, jobId: 20, position: 0 }],
              customStartTime: "07:00:00",
              customEndTime: "15:00:00",
            },
          },
        ],
        entries: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useMutation.mockReturnValue({
      error: new Error("Already resolved"),
      isPending: false,
      mutate: vi.fn(),
    });

    const overview = render(<RequestsScreen />);

    expect(screen.queryByText("Couldn't update request")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Mina Diaz\./ })).toBeInTheDocument();
    overview.unmount();

    // Nor on its page, which shows the shift whole.
    useLocalSearchParams.mockReturnValue({ id: "req-1" });
    render(<RequestsScreen page />);
    expect(screen.queryByText("Couldn't update request")).not.toBeInTheDocument();
    expect(screen.getByText(/Mina Diaz/)).toBeInTheDocument();
    expect(screen.getByLabelText("Mentored assignment")).toHaveTextContent("Mentored");
    expect(screen.queryByText("(Mentored)")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Fri, Apr 17")).toBeInTheDocument();
    expect(screen.getByText("7:00 AM - 3:00 PM")).toBeInTheDocument();
  });

  it("leads with Needs you when a request waits for a manager's review, with Approve in its sheet", () => {
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "req-2",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-17",
            status: "pending_approval",
            type: "pickup",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-2",
            targetEmpId: null,
            requesterPresentation: {
              label: "Day Shift",
            },
          },
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(screen.getByRole("button", { name: "Needs you, 1" })).toBeInTheDocument();
    expect(sectionHeading("Needs you")).toBeInTheDocument();
    expect(screen.queryByText("Nothing to approve")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Mina Diaz\./ }));
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
  });

  it("puts a request to approve in Needs you and a teammate's waiting swap in Team requests, withdrawn once open", () => {
    const mutate = vi.fn();
    useMutation.mockReturnValue({ error: null, isPending: false, mutate });
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "req-2",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-17",
            status: "pending_approval",
            type: "calloff",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-2",
            targetEmpId: null,
            requesterPresentation: { label: "Day Shift" },
          },
          {
            id: "req-3",
            requesterName: "Jane Morgan",
            requesterShiftDate: "2026-04-18",
            targetShiftDate: "2026-04-19",
            status: "open",
            type: "swap",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-3",
            targetEmpId: "emp-4",
            targetName: "Laura Marshall",
            createdAt: "2026-04-15T16:00:00.000Z",
            requesterPresentation: { label: "Day Shift", segments: [] },
            targetPresentation: { label: "Evening Shift", segments: [] },
          },
          {
            id: "req-4",
            requesterName: "Owen Lee",
            requesterShiftDate: "2026-04-20",
            status: "open",
            type: "pickup",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-5",
            targetEmpId: null,
            requesterPresentation: { label: "Day Shift" },
          },
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    const overview = render(<RequestsScreen />);

    // The call-off waits on the manager, the swap on Laura, and the offer
    // anyone can take is an open shift, not a team request.
    expect(
      screen
        .getAllByRole("button", { name: /^(Needs you|Open shifts|Your requests|Team requests), / })
        .map((tile) => tile.getAttribute("aria-label")),
    ).toEqual(["Needs you, 1", "Open shifts, 1", "Team requests, 1"]);
    // A waiting request's asker wears its symbol in gray: nothing has changed yet.
    expect(screen.getByTestId("request-mark-arrow_down-none")).toBeInTheDocument();
    // Needs you leads, and its sheet holds the one Approve.
    fireEvent.click(screen.getByRole("button", { name: /^Mina Diaz\./ }));
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1);
    overview.unmount();

    // Team requests holds the swap, whose row opens it over the list.
    const team = render(<RequestsScreen view="team" />);
    expect(screen.getByTestId("request-mark-arrows-none")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Owen Lee\./ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Jane Morgan \u2194 Laura Marshall/ }));
    expect(screen.getByText("asked Laura Marshall to swap shifts")).toBeInTheDocument();
    team.unmount();

    // On its page, the manager can withdraw the unanswered swap, with a note.
    useLocalSearchParams.mockReturnValue({ id: "req-3" });
    render(<RequestsScreen page />);
    expect(screen.getByText("Waiting for Laura to respond")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    // A manager's cancel takes an optional note to both people, so it opens
    // the note sheet rather than a bare confirmation.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        /The other person hasn't responded to this swap yet\. Canceling withdraws it/,
      ),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Note to Jane and Laura? (Optional)"), {
      target: { value: " Covered another way " },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Cancel request" })[0]!);

    expect(mutate).toHaveBeenCalledWith(
      {
        requestId: "req-3",
        body: { action: "cancel", empId: "emp-3", note: "Covered another way" },
        requestType: "swap",
      },
      expect.objectContaining({ onSettled: expect.any(Function) }),
    );
  });

  it("says where a request stands only in its banner, and answers it at the page's foot", () => {
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn() });
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "req-2",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-17",
            status: "pending_approval",
            type: "calloff",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-2",
            targetEmpId: null,
            createdAt: "2026-04-15T16:00:00.000Z",
            requesterPresentation: { label: "Day Shift", segments: [] },
          },
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useLocalSearchParams.mockReturnValue({ id: "req-2" });

    render(<RequestsScreen page />);

    const banner = screen.getByText("Waiting for you to decide");
    expect(screen.queryByText("Pending approval")).not.toBeInTheDocument();
    const approve = screen.getByRole("button", { name: "Approve" });
    const shift = screen.getByText("Day Shift");
    expect(banner.compareDocumentPosition(shift)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(shift.compareDocumentPosition(approve)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getAllByRole("button", { name: "Decline" })).toHaveLength(1);
  });

  it("sends an optional note along with an approval", () => {
    vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
    const mutate = vi.fn();
    useMutation.mockReturnValue({ error: null, isPending: false, mutate });
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "req-2",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-17",
            status: "pending_approval",
            type: "pickup",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-2",
            targetEmpId: null,
            requesterPresentation: { label: "Day Shift" },
          },
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    // The row opens the request over the list; its Approve waits for that
    // sheet to close, since UIKit shows one at a time.
    fireEvent.click(screen.getByRole("button", { name: /^Mina Diaz\./ }));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    act(() => void vi.advanceTimersByTime(600));
    // The decision opens a sheet rather than a confirmation: it holds a field.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Approve request?")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Note to Mina? (Optional)"), {
      target: { value: "  Thanks for covering  " },
    });
    // The request's own sheet may still be sliding away behind the note's.
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" }).at(-1)!);

    expect(mutate).toHaveBeenCalledWith(
      {
        requestId: "req-2",
        body: { action: "resolve", approved: true, note: "Thanks for covering" },
        requestType: "pickup",
      },
      expect.objectContaining({ onSettled: expect.any(Function) }),
    );
  });

  it("asks before a typed decision note is dropped, and offers no Save", () => {
    vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
    const mutate = vi.fn();
    useMutation.mockReturnValue({ error: null, isPending: false, mutate });
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "req-2",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-17",
            status: "pending_approval",
            type: "pickup",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-2",
            targetEmpId: null,
            requesterPresentation: { label: "Day Shift" },
          },
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    // The row opens the request over the list; its Approve waits for that
    // sheet to close, since UIKit shows one at a time.
    fireEvent.click(screen.getByRole("button", { name: /^Mina Diaz\./ }));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    act(() => void vi.advanceTimersByTime(600));
    fireEvent.change(screen.getByLabelText("Note to Mina? (Optional)"), {
      target: { value: "Thanks for covering" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    // Saving the note would mean making the decision, so only two answers.
    expect(screen.getByText("Discard your changes?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByText("Discard your changes?")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Note to Mina? (Optional)")).toHaveValue("Thanks for covering");
    expect(mutate).not.toHaveBeenCalled();
  });

  it("closes a decision with no note typed without asking", () => {
    vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
    useMutation.mockReturnValue({ error: null, isPending: false, mutate: vi.fn() });
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "req-2",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-17",
            status: "pending_approval",
            type: "pickup",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-2",
            targetEmpId: null,
            requesterPresentation: { label: "Day Shift" },
          },
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    // The row opens the request over the list; its Approve waits for that
    // sheet to close, since UIKit shows one at a time.
    fireEvent.click(screen.getByRole("button", { name: /^Mina Diaz\./ }));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    act(() => void vi.advanceTimersByTime(600));
    fireEvent.change(screen.getByLabelText("Note to Mina? (Optional)"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Discard your changes?")).not.toBeInTheDocument();
    expect(screen.queryByText("Approve request?")).not.toBeInTheDocument();
  });

  it("orders many requests as tiles by urgency, each opening its page", () => {
    const offer = (id: string, name: string, date: string) => ({
      id,
      requesterName: name,
      requesterShiftDate: date,
      status: "open",
      type: "pickup",
      requesterShiftLabel: "Day",
      requesterEmpId: `emp-${id}`,
      targetEmpId: null,
      requesterPresentation: { label: "Day Shift", segments: [] },
      requesterState: { customStartTime: "07:00:00", customEndTime: "15:00:00" },
    });
    useQuery.mockReturnValue({
      data: {
        requests: [
          offer("o1", "Ana Ruiz", "2026-04-18"),
          offer("o2", "Ben Ortiz", "2026-04-19"),
          offer("o3", "Cy Park", "2026-04-20"),
          offer("o4", "Dee Lane", "2026-04-21"),
          {
            id: "ask",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-22",
            targetShiftDate: "2026-04-23",
            status: "open",
            type: "swap",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-2",
            targetEmpId: "emp-1",
            targetName: "Alex Kim",
            requesterPresentation: { label: "Day Shift", segments: [] },
            targetPresentation: { label: "Evening Shift", segments: [] },
          },
          {
            id: "mine",
            requesterName: "Alex Kim",
            requesterShiftDate: "2026-04-24",
            status: "open",
            type: "pickup",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-1",
            targetEmpId: null,
            requesterPresentation: { label: "Day Shift", segments: [] },
          },
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    // Your own offer is yours, never an open shift.
    const tiles = screen.getAllByRole("button", {
      name: /^(Needs you|Your requests|Open shifts), /,
    });
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "Needs you, 1",
      "Open shifts, 4",
      "Your requests, 1",
    ]);
    // Only what waits on you leads as rows.
    expect(screen.queryByText("Ana Ruiz")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open shifts, 4" }));
    expect(routerPush).toHaveBeenCalledWith("/(tabs)/requests/open-shifts");
  });

  it("lists every open shift on its own page", () => {
    const offer = (id: string, name: string, date: string) => ({
      id,
      requesterName: name,
      requesterShiftDate: date,
      status: "open",
      type: "pickup",
      requesterShiftLabel: "Day",
      requesterEmpId: `emp-${id}`,
      targetEmpId: null,
      requesterPresentation: { label: "Day Shift", segments: [] },
      requesterState: { customStartTime: "07:00:00", customEndTime: "15:00:00" },
    });
    useQuery.mockReturnValue({
      data: {
        requests: [
          offer("o1", "Ana Ruiz", "2026-04-18"),
          offer("o2", "Ben Ortiz", "2026-04-19"),
          offer("o3", "Cy Park", "2026-04-20"),
          offer("o4", "Dee Lane", "2026-04-21"),
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen view="open-shifts" />);

    expect(screen.getByText("Dee Lane")).toBeInTheDocument();
    expect(screen.getByText("Tue, Apr 21")).toBeInTheDocument();
    expect(screen.queryByText("Needs you")).toBeNull();
  });

  it("shows team requests to schedule editors without a linked employee", () => {
    useBootstrap.mockReturnValue({
      data: {
        linkedEmployee: null,
        currentOrg: {
          timezone: null,
        },
        effectiveRole: "user",
        permissions: {
          canEditShifts: true,
          canApproveShiftRequests: false,
          canManageEmployees: false,
        },
        absenceTypes: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "req-2",
            requesterName: "Mina Diaz",
            requesterShiftDate: "2026-04-17",
            status: "open",
            type: "swap",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-2",
            targetEmpId: "emp-3",
            requesterPresentation: {
              label: "Day Shift",
              segments: [],
            },
            targetPresentation: {
              label: "Night Shift",
              segments: [],
            },
            requesterState: {
              customStartTime: "07:00:00",
              customEndTime: "15:00:00",
            },
            targetState: {
              customStartTime: "15:00:00",
              customEndTime: "23:00:00",
            },
          },
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(sectionHeading("Team requests")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Mina Diaz\./ })).toBeInTheDocument();
    expect(screen.queryByText("Nothing needs you")).not.toBeInTheDocument();
  });

  it("shows terminal requests whose shift dates are older than the active window", () => {
    useLocalSearchParams.mockReturnValue({ tab: "history" });
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: {
        pages: [
          {
            requests: [buildHistoryRequest("history-old", "Older Request", "2025-12-01")],
            nextCursor: null,
          },
        ],
      },
      error: null,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(screen.getByText("Older Request")).toBeInTheDocument();
    // Under the month it was answered in, its outcome as a pill at the title's end.
    expect(screen.getByText("December 2025")).toBeInTheDocument();
    expect(screen.getByText("Approved")).toBeInTheDocument();
    expect(screen.queryByText(/^Mon, Dec 1\b/)).toBeNull();
    // Past requests floats only over the page it opens from.
    expect(screen.queryByRole("button", { name: "Past requests" })).toBeNull();
    // With every request approved, there is nothing to split.
    expect(screen.queryByText("Not approved")).toBeNull();
  });

  it("splits past requests by outcome, asking the server for the one picked", () => {
    useLocalSearchParams.mockReturnValue({ tab: "history" });
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: {
        pages: [
          {
            requests: [buildHistoryRequest("history-old", "Older Request", "2025-12-01")],
            nextCursor: null,
            counts: { all: 3, approved: 1 },
          },
        ],
      },
      error: null,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    // Each past row's face wears what it did: an approved call-off's red arrow down.
    expect(screen.getByTestId("request-mark-arrow_down-lost")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Not approved"));

    expect(useInfiniteQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({
        enabled: true,
        queryKey: expect.arrayContaining(["outcome:not_approved"]),
      }),
    );
  });

  it("shows a history-specific empty state", () => {
    useLocalSearchParams.mockReturnValue({ tab: "history" });
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(screen.getByText("No past requests")).toBeInTheDocument();
  });

  it("retries history after its first page fails", () => {
    const historyRefetch = vi.fn();
    useLocalSearchParams.mockReturnValue({ tab: "history" });
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: undefined,
      error: new Error("History failed"),
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: historyRefetch,
    });

    render(<RequestsScreen />);

    expect(screen.getByText("Couldn't load past requests")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Try again"));
    expect(historyRefetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    { label: "loading", error: null, isLoading: true },
    { label: "failed", error: new Error("History failed"), isLoading: false },
  ])("keeps active request actions available while history is $label", ({ error, isLoading }) => {
    useQuery.mockReturnValue({
      data: {
        requests: [
          {
            id: "active-approval",
            requesterName: "Active Request",
            requesterShiftDate: "2026-04-17",
            status: "pending_approval",
            type: "calloff",
            requesterShiftLabel: "Day",
            requesterEmpId: "emp-2",
            targetEmpId: null,
            requesterPresentation: { label: "Day Shift", segments: [] },
            requesterState: {
              customStartTime: "07:00:00",
              customEndTime: "15:00:00",
            },
          },
        ],
        openShifts: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: undefined,
      error,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    fireEvent.click(screen.getByRole("button", { name: /^Active Request\./ }));
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load past requests")).not.toBeInTheDocument();
  });

  it("loads another history page and deduplicates repeated boundary rows", () => {
    const fetchNextPage = vi.fn();
    const repeated = buildHistoryRequest("history-1", "Repeated Request", "2025-12-01");
    useLocalSearchParams.mockReturnValue({ tab: "history" });
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: {
        pages: [
          {
            requests: [repeated],
            nextCursor: {
              createdAt: "2026-04-01T10:00:00.000Z",
              id: "00000000-0000-4000-8000-000000000001",
            },
          },
          {
            requests: [repeated, buildHistoryRequest("history-2", "Next Request", "2025-11-01")],
            nextCursor: null,
          },
        ],
      },
      error: null,
      fetchNextPage,
      hasNextPage: true,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(screen.getAllByText("Repeated Request")).toHaveLength(1);
    expect(screen.getByText("Next Request")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Load more"));
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it("opens Past requests from an old link to the History tab", () => {
    useLocalSearchParams.mockReturnValue({ tab: "history" });
    useQuery.mockReturnValue({
      data: { requests: [], openShifts: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
    useInfiniteQuery.mockReturnValue({
      data: {
        pages: [
          {
            requests: [buildHistoryRequest("history-1", "Saved History", "2025-12-01")],
            nextCursor: null,
          },
        ],
      },
      error: null,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<RequestsScreen />);

    expect(screen.getByText("Saved History")).toBeInTheDocument();
    expect(screen.queryByText("Nothing needs you")).not.toBeInTheDocument();
  });

  describe("See all pages", () => {
    // 20 call-offs and 10 swaps, all waiting on the manager, over three days.
    const waiting = Array.from({ length: 30 }, (_, index) => {
      const swap = index >= 20;
      return {
        id: `wait-${String(index).padStart(2, "0")}`,
        requesterName: `Person ${String(index).padStart(2, "0")}`,
        requesterShiftDate: `2026-04-${17 + (index % 3)}`,
        status: "pending_approval",
        type: swap ? "swap" : "calloff",
        requesterShiftLabel: "Day",
        requesterEmpId: `emp-w${index}`,
        targetEmpId: swap ? "emp-zed" : null,
        targetName: swap ? "Zed Ray" : null,
        targetShiftDate: swap ? "2026-04-25" : null,
        createdAt: `2026-04-10T00:00:${String(index).padStart(2, "0")}.000Z`,
        requesterPresentation: { label: "Day Shift", segments: [] },
        targetPresentation: swap ? { label: "Evening Shift", segments: [] } : null,
      };
    });
    const showWaiting = () =>
      useQuery.mockReturnValue({
        data: { requests: waiting, openShifts: [], entries: [] },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      });

    it("leads the overview with a tile for each kind and the three soonest, then their page", () => {
      showWaiting();
      render(<RequestsScreen />);

      expect(sectionHeading("Needs you")).toBeInTheDocument();
      // Soonest shift first: the 17th's three oldest asks, with no buttons on them.
      expect(screen.getAllByText(/^Person \d\d$/).map((name) => name.textContent)).toEqual([
        "Person 00",
        "Person 03",
        "Person 06",
      ]);
      expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
      expect(screen.queryByTestId("request-card")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Needs you, 30" }));
      expect(routerPush).toHaveBeenCalledWith("/(tabs)/requests/needs-you");
    });

    it("floats Past requests at the foot of many requests too", () => {
      showWaiting();
      useInfiniteQuery.mockReturnValue({
        data: {
          pages: [
            {
              requests: [buildHistoryRequest("history-1", "Saved History", "2025-12-01")],
              nextCursor: null,
            },
          ],
        },
        error: null,
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetchingNextPage: false,
        isLoading: false,
        refetch: vi.fn(),
      });
      render(<RequestsScreen />);

      const pastRequests = screen.getByRole("button", { name: "Past requests" });
      // Over the page, not a row among the tiles and the soonest.
      let overview = sectionHeading("Needs you").parentElement;
      while (
        overview &&
        !overview.contains(screen.getByRole("button", { name: "Needs you, 30" }))
      ) {
        overview = overview.parentElement;
      }
      expect(overview?.contains(pastRequests)).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: "Past requests" }));
      expect(routerPush).toHaveBeenCalledWith("/(tabs)/requests/history");
    });

    it("lists a section by day, 25 at a time, with Load more", () => {
      showWaiting();
      render(<RequestsScreen view="needs-you" />);

      expect(screen.getByText("Showing 25 of 30")).toBeInTheDocument();
      // The day heads its rows, so they don't repeat it.
      expect(screen.getAllByText("Call-off \u00b7 Day Shift").length).toBeGreaterThan(0);
      expect(screen.queryByText("Person 29 \u2194 Zed Ray")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Load more" }));
      expect(screen.getByText("Person 29 \u2194 Zed Ray")).toBeInTheDocument();
      expect(screen.queryByText(/^Showing/)).toBeNull();
    });

    it("filters by type and counts each choice against the other filters", () => {
      showWaiting();
      render(<RequestsScreen view="needs-you" />);

      fireEvent.click(screen.getByRole("button", { name: "Filter requests" }));
      expect(screen.getByText("Type")).toBeInTheDocument();
      expect(screen.getByText("Call-offs")).toBeInTheDocument();
      fireEvent.click(screen.getByText("Swaps"));

      expect(screen.getByText("10 of 30")).toBeInTheDocument();
      expect(screen.queryByText("Person 00")).toBeNull();
      expect(screen.getByRole("button", { name: "Filter requests, 1 active" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
      expect(screen.queryByText(/ of 30$/)).toHaveTextContent("Showing 25 of 30");
    });

    it("searches one section by name, date and kind", () => {
      showWaiting();
      render(<RequestsScreen view="needs-you" />);

      const type = (value: string) =>
        fireEvent.change(screen.getByLabelText("Name, date or shift"), { target: { value } });
      type("zed");
      expect(screen.getByText("10 of 30")).toBeInTheDocument();
      type("call-off apr 17");
      expect(screen.getByText("7 of 30")).toBeInTheDocument();
      type("evening");
      expect(screen.getByText("10 of 30")).toBeInTheDocument();
      type("nobody");
      expect(screen.getByText("No requests match \u201cnobody\u201d")).toBeInTheDocument();
      expect(screen.getByText("Try a name, a date like Dec 24, or a shift.")).toBeInTheDocument();
    });

    const historyQueryResult = (requests: unknown[], extra: Record<string, unknown> = {}) => ({
      data: { pages: [{ requests, nextCursor: null }] },
      error: null,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
      isLoading: false,
      refetch: vi.fn(),
      ...extra,
    });
    // The plain history, and what the server finds once a search is in the key.
    const showHistory = (found: ReturnType<typeof historyQueryResult>) =>
      useInfiniteQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) =>
        queryKey.length === 6
          ? found
          : historyQueryResult([buildHistoryRequest("history-1", "Latest Person", "2026-03-01")]),
      );
    const search = (text: string) => {
      fireEvent.change(screen.getByLabelText("Name, date or shift"), { target: { value: text } });
      act(() => void vi.advanceTimersByTime(300));
    };

    it("searches waiting and past requests together from the Requests page", () => {
      vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
      showWaiting();
      showHistory(historyQueryResult([buildHistoryRequest("old-1", "Zedd Older", "2025-01-01")]));
      render(<RequestsScreen />);

      search("ray zed");
      // Zed Ray's ten swaps as rows, the first eight before See all.
      expect(screen.getAllByText(/\u2194 Zed Ray$/)).toHaveLength(8);
      fireEvent.click(screen.getByRole("link", { name: "See all waiting" }));
      expect(screen.getAllByText(/\u2194 Zed Ray$/)).toHaveLength(10);
      expect(screen.queryByText("Person 00")).toBeNull();
      expect(screen.queryByRole("button", { name: "Past requests" })).toBeNull();
      expect(screen.getByText("Zedd Older")).toBeInTheDocument();
      expect(screen.queryByText("Latest Person")).toBeNull();

      const signal = new AbortController().signal;
      const options = useInfiniteQuery.mock.calls.map(([call]) => call).at(-1);
      expect(options.enabled).toBe(true);
      // The whole list never stands in for matches while a search loads.
      const plainKey = options.queryKey.slice(0, -1);
      expect(options.placeholderData({ pages: [] }, { queryKey: plainKey })).toBeUndefined();
      options.queryFn({ pageParam: null, signal });
      expect(getShiftRequestHistory).toHaveBeenLastCalledWith(
        "token-123",
        expect.objectContaining({ search: "ray zed", limit: 25 }),
        signal,
      );

      search("");
      expect(screen.getByText("Person 00")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Past requests" })).toBeInTheDocument();
    });

    it("says no request matches only once the server has answered", () => {
      vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
      showWaiting();
      showHistory(historyQueryResult([], { data: undefined, isLoading: true }));
      const { rerender } = render(<RequestsScreen />);

      search("nobody");
      expect(screen.queryByText(/^No requests match/)).toBeNull();
      showHistory(historyQueryResult([]));
      rerender(<RequestsScreen />);
      expect(screen.getByText("No requests match \u201cnobody\u201d")).toBeInTheDocument();
    });

    it("offers the name a misspelled search meant", () => {
      vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
      showWaiting();
      showHistory(historyQueryResult([]));
      render(<RequestsScreen />);

      search("persn");
      expect(screen.getByRole("button", { name: "Did you mean Person?" })).toBeInTheDocument();
    });

    it("offers what would find something before anything is typed", () => {
      vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
      showWaiting();
      showHistory(historyQueryResult([]));
      render(<RequestsScreen />);

      fireEvent.focus(screen.getByLabelText("Name, date or shift"));
      expect(screen.getByRole("button", { name: "Search Tomorrow" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Search Swaps" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Search Pickups" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Past requests" })).toBeNull();
    });

    it("shows five past matches, then more, and counts what it can't yet total", () => {
      vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
      showWaiting();
      const fetchNextPage = vi.fn();
      const found = Array.from({ length: 12 }, (_, index) =>
        buildHistoryRequest(`old-${index}`, `Older ${index}`, "2025-01-01"),
      );
      showHistory(historyQueryResult(found, { hasNextPage: true, fetchNextPage }));
      render(<RequestsScreen />);

      search("older");
      expect(screen.getByText("12+")).toBeInTheDocument();
      expect(screen.getAllByText(/^Older \d+$/)).toHaveLength(5);
      fireEvent.click(screen.getByRole("link", { name: "Show more past requests" }));
      expect(screen.getAllByText(/^Older \d+$/)).toHaveLength(12);
      expect(fetchNextPage).toHaveBeenCalledTimes(1);
    });

    it("shows one request the same way as many: a tile, its row and a search", () => {
      useQuery.mockReturnValue({
        data: { requests: waiting.slice(0, 1), openShifts: [], entries: [] },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      });
      showHistory(historyQueryResult([]));
      render(<RequestsScreen />);

      expect(screen.queryByTestId("request-card")).toBeNull();
      expect(screen.getByRole("button", { name: "Needs you, 1" })).toBeInTheDocument();
      expect(sectionHeading("Needs you")).toBeInTheDocument();
      expect(screen.getAllByText(/^Person \d\d$/)).toHaveLength(1);
      // The row only reads: its answers are in the sheet it opens.
      expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
      expect(screen.getByLabelText("Name, date or shift")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Past requests" })).toBeInTheDocument();
    });

    it("opens a row over the list, and answers it once that sheet has closed", () => {
      vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
      showWaiting();
      render(<RequestsScreen />);

      fireEvent.click(screen.getByText("Person 00"));
      expect(routerPush).not.toHaveBeenCalled();
      expect(screen.getByText("asked to call off this shift")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Approve" }));
      // UIKit shows one sheet at a time.
      expect(screen.queryByLabelText("Note to Person? (Optional)")).toBeNull();
      act(() => void vi.advanceTimersByTime(600));
      expect(screen.getByLabelText("Note to Person? (Optional)")).toBeInTheDocument();
    });

    it("searches Past requests, and opens a match with the search that found it", () => {
      vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
      showWaiting();
      showHistory(historyQueryResult([buildHistoryRequest("old-1", "Zedd Older", "2025-01-01")]));
      const { unmount } = render(<RequestsScreen view="history" />);

      expect(screen.getByText("Latest Person")).toBeInTheDocument();
      search("zedd");
      expect(screen.queryByText("Latest Person")).toBeNull();
      fireEvent.click(screen.getByText("Zedd Older"));
      expect(screen.getByText("Zedd Older asked to call off this shift")).toBeInTheDocument();
      unmount();

      // Its page reads the same search, however old the request is.
      useLocalSearchParams.mockReturnValue({ id: "old-1", search: "zedd" });
      render(<RequestsScreen page />);
      expect(screen.queryByText("This request isn't here")).toBeNull();
    });

    it("says when no past request matches", () => {
      vi.useFakeTimers({ now: new Date("2026-04-16T12:00:00.000Z") });
      showWaiting();
      showHistory(historyQueryResult([]));
      render(<RequestsScreen view="history" />);

      search("nobody");
      expect(screen.getByText("No past requests match \u201cnobody\u201d")).toBeInTheDocument();
    });

    it("opens the section holding a request an alert points at", () => {
      showWaiting();
      useLocalSearchParams.mockReturnValue({ requestId: "wait-29" });
      render(<RequestsScreen />);

      expect(routerPush).toHaveBeenCalledWith({
        pathname: "/(tabs)/requests/needs-you",
        params: { requestId: "wait-29" },
      });
    });

    it("loads far enough to show the request an alert points at", () => {
      showWaiting();
      useLocalSearchParams.mockReturnValue({ requestId: "wait-29" });
      render(<RequestsScreen view="needs-you" />);

      expect(screen.getByText("Person 29 \u2194 Zed Ray")).toBeInTheDocument();
    });

    it("lands an old link to the approval tab on Needs you", () => {
      showWaiting();
      useLocalSearchParams.mockReturnValue({ tab: "approval" });
      render(<RequestsScreen />);

      expect(screen.getByText("Showing 25 of 30")).toBeInTheDocument();
    });
  });

  describe("one request, wherever it is", () => {
    const guid = (last: number) => `00000000-0000-4000-8000-${String(last).padStart(12, "0")}`;
    const REQUEST = guid(1);
    const waitingCalloff = (id: string, name: string, overrides: Record<string, unknown> = {}) => ({
      ...buildHistoryRequest(id, name, "2026-04-20"),
      resolvedAt: null,
      status: "pending_approval",
      parentRequestId: null,
      requesterState: {
        kind: "worked",
        segments: [{ shiftId: 1, jobId: 20, position: 0 }],
        absenceTypeId: null,
        customStartTime: "07:00:00",
        customEndTime: "15:00:00",
      },
      ...overrides,
    });
    /** A teammate's offered shift that Laura claimed. */
    const claimed = (overrides: Record<string, unknown> = {}) =>
      waitingCalloff(REQUEST, "Mina Diaz", {
        type: "pickup",
        targetEmpId: "emp-9",
        targetName: "Laura Marshall",
        targetState: null,
        ...overrides,
      });
    type Loaded = { data?: unknown; error?: Error | null; refetch?: () => unknown };
    /** What the live list holds, and what loading a request by its id finds. */
    const serve = (requests: unknown[], byId: Loaded = {}) =>
      useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => ({
        data: undefined,
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
        ...(queryKey[2] === "one" ? byId : { data: { requests, openShifts: [], entries: [] } }),
      }));
    const serveHistory = (requests: unknown[], extra: Record<string, unknown> = {}) =>
      useInfiniteQuery.mockReturnValue({
        data: { pages: [{ requests, nextCursor: null, counts: { all: 3, approved: 1 } }] },
        error: null,
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetchingNextPage: false,
        isLoading: false,
        refetch: vi.fn().mockResolvedValue(undefined),
        ...extra,
      });
    const byIdOptions = () =>
      useQuery.mock.calls
        .map(([options]) => options)
        .findLast(({ queryKey }) => queryKey[2] === "one");
    const asRegularUser = () =>
      useBootstrap.mockReturnValue({
        data: {
          linkedEmployee: { id: "emp-1", focusAreaIds: [2] },
          currentOrg: { timezone: null },
          effectiveRole: "user",
          permissions: {
            canEditShifts: false,
            canApproveShiftRequests: false,
            canManageEmployees: false,
          },
          absenceTypes: [],
        },
        error: null,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(),
      } as never);
    const openPage = (id = REQUEST) => {
      useLocalSearchParams.mockReturnValue({ id });
      return render(<RequestsScreen page />);
    };

    it("loads a request neither list holds, by its id", () => {
      serve([]);
      const loading = openPage();

      expect(byIdOptions().enabled).toBe(true);
      const signal = new AbortController().signal;
      byIdOptions().queryFn({ signal });
      expect(getShiftRequestHistory).toHaveBeenCalledWith(
        "token-123",
        { limit: 1, requestId: REQUEST },
        signal,
      );
      expect(screen.getByTestId("skeleton")).toBeInTheDocument();
      expect(screen.queryByText("This request isn't here")).toBeNull();
      loading.unmount();

      serve([], { data: { requests: [waitingCalloff(REQUEST, "Mina Diaz")] } });
      openPage();
      expect(screen.getByText("Waiting for you to decide")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
    });

    it("says it couldn't load, and tries again", () => {
      const refetch = vi.fn().mockResolvedValue(undefined);
      serve([], { error: new Error("Request failed"), refetch });
      openPage();

      expect(screen.getByText("Couldn't load request")).toBeInTheDocument();
      expect(screen.queryByText("This request isn't here")).toBeNull();
      fireEvent.click(screen.getByText("Try again"));
      expect(refetch).toHaveBeenCalledTimes(1);
    });

    it("says it isn't here only once the load found nothing", () => {
      serve([], { data: { requests: [] } });
      openPage();
      expect(screen.getByText("This request isn't here")).toBeInTheDocument();
    });

    it("asks for nothing the live list already holds", () => {
      serve([waitingCalloff(REQUEST, "Mina Diaz")]);
      openPage();
      expect(byIdOptions().enabled).toBe(false);
    });

    it("reads a decided request from the copy that says who decided it", () => {
      const approved = waitingCalloff(REQUEST, "Mina Diaz", {
        status: "approved",
        resolvedAt: "2026-04-15T18:00:00.000Z",
      });
      serve([approved]);
      serveHistory([
        {
          ...approved,
          adminName: "Maria Lopez",
          history: [
            { kind: "asked", at: "2026-04-14T18:00:00Z", by: "requester", name: null },
            { kind: "approved", at: "2026-04-15T18:00:00Z", by: "manager", name: "Maria Lopez" },
          ],
        },
      ]);
      openPage();
      expect(screen.getByText("Approved by Maria Lopez")).toBeInTheDocument();
    });

    it("never offers Cancel request on the shift your call-off left", () => {
      const left = claimed({
        requesterEmpId: "emp-1",
        requesterName: "Jordan Lee",
        parentRequestId: guid(9),
      });
      // Unclaimed, it's no request of theirs; the page is titled as its row is.
      serve([{ ...left, status: "open", targetEmpId: null, targetName: null }]);
      const open = openPage();
      expect(screen.queryByRole("button", { name: "Cancel request" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
      expect(headerTitle).toBe("Open shift");
      open.unmount();

      // Claimed, an approver decides on it as on anyone's.
      serve([left]);
      const waiting = openPage();
      expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Cancel request" })).toBeNull();
      waiting.unmount();

      asRegularUser();
      openPage();
      expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Cancel request" })).toBeNull();
    });

    it("lets the claimer back out while a manager decides, and nobody else", async () => {
      asRegularUser();
      serve([claimed({ requesterEmpId: "someone-else", targetEmpId: "emp-1" })]);
      const mutate = vi.fn();
      useMutation.mockReturnValue({ error: null, isPending: false, mutate });
      const waiting = openPage();
      fireEvent.click(screen.getByRole("button", { name: "Back out" }));
      expect(screen.getByText("Back out of this pickup?")).toBeInTheDocument();
      waiting.unmount();

      serve([claimed()]);
      openPage();
      expect(screen.queryByRole("button", { name: "Back out" })).toBeNull();
    });

    it("opens the shift again when a claim on it is declined", async () => {
      const mutate = vi.fn();
      useMutation.mockReturnValue({ error: null, isPending: false, mutate });
      serve([claimed()]);
      openPage();

      fireEvent.click(screen.getByRole("button", { name: "Decline" }));
      expect(screen.getByText("Decline claim?")).toBeInTheDocument();
      // The sheet over the page comes before the page's own foot here.
      fireEvent.click(screen.getAllByRole("button", { name: "Decline" })[0]!);
      const [variables] = mutate.mock.calls[0]!;
      expect(variables).toMatchObject({ requestId: REQUEST, isClaim: true });

      const config = useMutation.mock.calls[0]![0] as {
        onMutate: (input: unknown) => Promise<unknown>;
        onSuccess: (result: unknown, input: unknown) => Promise<void>;
      };
      await act(async () => void (await config.onMutate(variables)));
      const [, updater] = queryClientStub.setQueryData.mock.calls[0]!;
      expect(updater({ openShifts: [], requests: [claimed()] }).requests[0]).toMatchObject({
        status: "open",
        targetEmpId: null,
        targetName: null,
      });
      await act(async () => config.onSuccess({ success: true }, variables));
      expect(pushToast).toHaveBeenCalledWith({
        tone: "success",
        title: "Claim declined",
        message: "The shift is open again.",
      });
    });

    it("keeps a decision's note for another try when it fails to send", () => {
      const mutate = vi.fn((_input, { onSettled }) => onSettled(undefined, new Error("Offline")));
      useMutation.mockReturnValue({ error: null, isPending: false, mutate });
      serve([waitingCalloff(REQUEST, "Mina Diaz")]);
      openPage();
      const note = () => screen.getByLabelText("Note to Mina? (Optional)");
      const approve = () => screen.getAllByRole("button", { name: "Approve" });

      fireEvent.click(approve()[0]!);
      fireEvent.change(note(), { target: { value: "Feel better soon" } });
      fireEvent.click(approve()[0]!);
      fireEvent.click(approve()[0]!);
      expect(note()).toHaveValue("Feel better soon");

      // Once it goes through, the next decision starts without one.
      mutate.mockImplementation((_input, { onSettled }) => onSettled({ success: true }, null));
      fireEvent.click(approve()[0]!);
      fireEvent.click(approve()[0]!);
      expect(note()).toHaveValue("");
    });

    it("offers Keep request beside your own Cancel request", () => {
      serve([waitingCalloff(REQUEST, "Jordan Lee", { requesterEmpId: "emp-1" })]);
      openPage();
      fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
      expect(screen.getByRole("button", { name: "Keep request" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    });

    it("says who your request waits on in its sheet, whose only button cancels it", () => {
      serve([waitingCalloff(REQUEST, "Jordan Lee", { requesterEmpId: "emp-1" })]);
      render(<RequestsScreen view="yours" />);
      fireEvent.click(screen.getByRole("button", { name: /^Call-off/ }));
      expect(screen.getByRole("button", { name: "Cancel request" })).toBeInTheDocument();
      expect(screen.getAllByText(/^Waiting for a manager/).length).toBeGreaterThan(1);
    });

    it.each([
      ["needs-you", "Nothing needs you"],
      ["yours", "You have no requests waiting"],
      ["open-shifts", "No open shifts"],
      ["team", "No team requests"],
    ] as const)("says plainly when %s is empty", (view, title) => {
      serve([]);
      render(<RequestsScreen view={view} />);
      expect(screen.getByText(title)).toBeInTheDocument();
    });

    it("refreshes past requests while Approved or Not approved is picked", async () => {
      serve([]);
      const refetch = vi.fn().mockResolvedValue(undefined);
      const plainRefetch = vi.fn().mockResolvedValue(undefined);
      serveHistory([buildHistoryRequest("old-1", "Dana Price", "2026-04-10")]);
      const plain = useInfiniteQuery.getMockImplementation()!({});
      useInfiniteQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => ({
        ...plain,
        refetch: queryKey.includes("outcome:not_approved") ? refetch : plainRefetch,
      }));
      render(<RequestsScreen view="history" />);

      fireEvent.click(screen.getByText("Not approved"));
      await act(async () => void (await refreshPage?.()));
      expect(refetch).toHaveBeenCalledTimes(1);
    });

    it("says when more past requests couldn't load, under the ones it has", () => {
      serve([]);
      const fetchNextPage = vi.fn();
      serveHistory([buildHistoryRequest("old-1", "Dana Price", "2026-04-10")], {
        error: new Error("Request failed"),
        fetchNextPage,
        hasNextPage: true,
        isFetchNextPageError: true,
      });
      render(<RequestsScreen view="history" />);

      expect(screen.getByText("Dana Price")).toBeInTheDocument();
      expect(screen.getByText("Couldn't load more requests")).toBeInTheDocument();
      expect(screen.queryByText("Load more")).toBeNull();
      fireEvent.click(screen.getByText("Try again"));
      expect(fetchNextPage).toHaveBeenCalledTimes(1);
    });

    describe("beside the list on the open iPhone Duo", () => {
      const pane = () => within(screen.getByTestId("pane"));
      const list = () => within(screen.getByTestId("list"));
      const first = waitingCalloff(guid(1), "Ana Ruiz", { requesterShiftDate: "2026-04-18" });
      const second = waitingCalloff(guid(2), "Ben Ortiz", { requesterShiftDate: "2026-04-19" });

      beforeEach(() => {
        splitLayout = { listWidth: 400, tall: false };
      });

      it("keeps the request you answered, never the next one's Approve", () => {
        const mutate = vi.fn((_input, { onSettled }) => onSettled({ success: true }, null));
        useMutation.mockReturnValue({ error: null, isPending: false, mutate });
        serve([first, second]);
        const { rerender } = render(<RequestsScreen view="needs-you" />);
        expect(pane().getByText(/Ana Ruiz/)).toBeInTheDocument();

        fireEvent.click(pane().getByRole("button", { name: "Approve" }));
        fireEvent.click(list().getByRole("button", { name: "Approve" }));
        expect(mutate).toHaveBeenCalledTimes(1);
        const approved = { ...first, status: "approved", resolvedAt: "2026-04-16T12:00:00.000Z" };
        serve([approved, second]);
        rerender(<RequestsScreen view="needs-you" />);

        expect(pane().getByTestId("past-request-receipt")).toBeInTheDocument();
        expect(pane().queryByRole("button", { name: "Approve" })).toBeNull();
        expect(list().getByText("Ben Ortiz")).toBeInTheDocument();

        // The next one is there when it's picked.
        fireEvent.click(list().getByRole("button", { name: /^Ben Ortiz/ }));
        expect(pane().getByRole("button", { name: "Approve" })).toBeInTheDocument();
      });

      it("shows the request that claiming an open shift made", () => {
        const mutate = vi.fn((_input, { onSettled }) => onSettled({ success: true }, null));
        useMutation.mockReturnValue({ error: null, isPending: false, mutate });
        const state = {
          kind: "worked",
          segments: [{ shiftId: 1, jobId: 20, position: 0 }],
          absenceTypeId: null,
          customStartTime: null,
          customEndTime: null,
        };
        const presentation = {
          label: "Night Shift",
          focusAreaId: 2,
          startTime: "23:00:00",
          endTime: "07:00:00",
          segments: [],
        };
        const openShift = {
          id: "gap-1",
          date: "2026-04-19",
          focusAreaId: 2,
          focusAreaName: "Skilled Nursing",
          needed: 1,
          canVolunteer: true,
          state,
          presentation,
        };
        const live = (requests: unknown[], openShifts: unknown[]) =>
          useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => ({
            data: queryKey[2] === "one" ? undefined : { requests, openShifts, entries: [] },
            error: null,
            isFetching: false,
            isLoading: false,
            refetch: vi.fn(),
          }));
        live([], [openShift]);
        const { rerender } = render(<RequestsScreen />);
        fireEvent.click(pane().getByRole("button", { name: "Claim" }));
        fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Claim" }));
        expect(mutate).toHaveBeenCalledTimes(1);

        const made = waitingCalloff(guid(7), "Jordan Lee", {
          type: "pickup",
          requesterEmpId: "emp-1",
          requesterShiftDate: "2026-04-19",
          requesterState: state,
          requesterPresentation: presentation,
        });
        live([first, made], []);
        rerender(<RequestsScreen />);
        expect(pane().getByRole("button", { name: "Cancel request" })).toBeInTheDocument();
        expect(pane().queryByText(/Ana Ruiz/)).toBeNull();
      });

      it("never shows another request while a picked one is loading or gone", () => {
        serve([first, second]);
        const { rerender } = render(<RequestsScreen view="needs-you" />);
        fireEvent.click(list().getByRole("button", { name: /^Ana Ruiz/ }));

        serve([second]);
        rerender(<RequestsScreen view="needs-you" />);
        expect(pane().queryByText(/Ben Ortiz/)).toBeNull();
        expect(pane().getByTestId("skeleton")).toBeInTheDocument();

        serve([second], { data: { requests: [] } });
        rerender(<RequestsScreen view="needs-you" />);
        expect(pane().getByText("This request isn't here")).toBeInTheDocument();
      });

      it("keeps its search when only past requests are left to find", () => {
        serve([]);
        serveHistory([buildHistoryRequest(guid(3), "Dana Price", "2026-04-10")]);
        render(<RequestsScreen />);

        expect(list().getByLabelText("Name, date or shift")).toBeInTheDocument();
        expect(pane().getByTestId("past-request-receipt")).toBeInTheDocument();
      });
    });
  });
});
