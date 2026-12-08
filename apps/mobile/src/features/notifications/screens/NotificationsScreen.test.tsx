import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { describeShiftChange } from "@dubgrid/schedule-core";
import {
  createNativeStackMock,
  createReactNativeModule,
  createScreenModule,
} from "../../../test/native";

const useInfiniteQuery = vi.fn();
const useQuery = vi.fn();
const useAccessToken = vi.fn();
const useSessionState = vi.fn();
const markAllNotificationsRead = vi.fn();
const markNotificationRead = vi.fn();
const bulkUpdateNotifications = vi.fn();
const setQueryData = vi.fn();
const push = vi.fn();
const pushToast = vi.fn();

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("@tanstack/react-query", () => ({
  QueryClient: class QueryClient {},
  keepPreviousData: Symbol("keepPreviousData"),
  onlineManager: {
    isOnline: () => true,
  },
  useInfiniteQuery,
  useQuery,
}));

vi.mock("@expo/vector-icons/Ionicons", () => ({
  default: () => null,
}));

vi.mock("expo-router", async () => ({
  router: {
    push,
  },
  useIsFocused: () => true,
  // The search field and bar buttons live in the native header.
  Stack: createNativeStackMock(await import("react")),
}));

vi.mock("../../../shared/components/Screen", async () => createScreenModule(await import("react")));

vi.mock("../../../shared/lib/api", () => ({
  bulkUpdateNotifications,
  getNotifications: vi.fn(),
  markAllNotificationsRead,
  markNotificationRead,
}));

vi.mock("../../../shared/lib/query-client", () => ({
  queryClient: {
    setQueryData,
  },
}));

vi.mock("../../auth/hooks/useAccessToken", () => ({
  useAccessToken,
}));

vi.mock("../../../shared/providers/AuthSessionProvider", () => ({
  useSessionState,
}));

vi.mock("../hooks/useMobileNotificationsRealtimeTick", () => ({
  useMobileNotificationsRealtimeTick: vi.fn(),
}));

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast,
  }),
}));

let NotificationsScreen: (typeof import("./NotificationsScreen"))["default"];

beforeAll(async () => {
  NotificationsScreen = (await import("./NotificationsScreen")).default;
});

const SAMPLE_NOTIFICATION = {
  id: "00000000-0000-4000-8000-000000000001",
  type: "shift_request_new",
  channel: "in_app",
  category: "shift_requests",
  title: "Pickup available",
  message: "A shift is waiting for response.",
  metadata: { requestId: "req-1" } as Record<string, unknown>,
  priority: "high",
  groupKey: null,
  groupCount: 1,
  actionUrl: "/requests?id=req-1&tab=approval",
  actionLabel: "Review",
  readAt: null,
  archivedAt: null,
  createdAt: "2026-04-24T12:00:00.000Z",
};

function buildInfiniteQueryResult(
  overrides: Partial<{
    notifications: (typeof SAMPLE_NOTIFICATION)[];
    unreadCount: number;
    isLoading: boolean;
    error: Error | null;
  }> = {},
) {
  const refetch = vi.fn().mockResolvedValue(undefined);
  return {
    data: {
      pages: [
        {
          notifications: overrides.notifications ?? [],
          unreadCount: overrides.unreadCount ?? 0,
          nextCursor: null,
        },
      ],
    },
    isLoading: overrides.isLoading ?? false,
    error: overrides.error ?? null,
    refetch,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  };
}

describe("NotificationsScreen", () => {
  beforeEach(() => {
    useInfiniteQuery.mockReset();
    useQuery.mockReset();
    useAccessToken.mockReset();
    useSessionState.mockReset();
    markAllNotificationsRead.mockReset();
    markNotificationRead.mockReset();
    bulkUpdateNotifications.mockReset();
    setQueryData.mockReset();
    push.mockReset();
    pushToast.mockReset();

    useAccessToken.mockReturnValue("token-123");
    useSessionState.mockReturnValue({ session: { user: { id: "user-1" } } });
    useQuery.mockReturnValue({
      data: undefined,
      error: null,
      isLoading: false,
      refetch: vi.fn().mockResolvedValue(undefined),
    });
  });

  function mockBootstrapPermissions(permissions: { canApproveShiftRequests: boolean }) {
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => ({
      data: queryKey[1] === "bootstrap" ? { permissions } : undefined,
      error: null,
      isLoading: false,
      refetch: vi.fn().mockResolvedValue(undefined),
    }));
  }

  it("shows the empty state when no alerts exist", () => {
    useInfiniteQuery.mockReturnValue(buildInfiniteQueryResult());

    render(<NotificationsScreen />);

    expect(screen.getByText("No alerts yet")).toBeInTheDocument();
  });

  // Alerts are addressed by role when they are sent, but roles change after
  // the fact: an approval request left behind by a demotion names someone
  // else's request and can no longer be acted on.
  it("hides approval alerts from someone who can no longer approve", () => {
    mockBootstrapPermissions({ canApproveShiftRequests: false });
    useInfiniteQuery.mockReturnValue(
      buildInfiniteQueryResult({
        notifications: [
          {
            ...SAMPLE_NOTIFICATION,
            id: "00000000-0000-4000-8000-000000000002",
            title: "New swap request",
            metadata: { requestId: "req-2", action: "approve_request", tab: "approval" },
          },
          SAMPLE_NOTIFICATION,
        ],
        unreadCount: 2,
      }),
    );

    render(<NotificationsScreen />);

    expect(screen.queryByText("New swap request")).not.toBeInTheDocument();
    expect(screen.getByText("Pickup available")).toBeInTheDocument();
  });

  it("keeps approval alerts for someone who can approve", () => {
    mockBootstrapPermissions({ canApproveShiftRequests: true });
    useInfiniteQuery.mockReturnValue(
      buildInfiniteQueryResult({
        notifications: [
          {
            ...SAMPLE_NOTIFICATION,
            id: "00000000-0000-4000-8000-000000000002",
            title: "New swap request",
            metadata: { requestId: "req-2", action: "approve_request", tab: "approval" },
          },
        ],
        unreadCount: 1,
      }),
    );

    render(<NotificationsScreen />);

    expect(screen.getByText("New swap request")).toBeInTheDocument();
  });

  // The filter row was a third hand-rolled chip strip, so selecting a filter
  // that sat off the right edge left it scrolled out of view. It now rides on
  // ScrollableTabStrip, which is what scrolls the active tab back in.
  it("offers no filters, search, Mark all read or swipe actions", () => {
    useInfiniteQuery.mockReturnValue(
      buildInfiniteQueryResult({ notifications: [SAMPLE_NOTIFICATION], unreadCount: 1 }),
    );
    markAllNotificationsRead.mockResolvedValue({ success: true, unreadCount: 0 });

    render(<NotificationsScreen />);

    expect(screen.queryByText("Unread")).not.toBeInTheDocument();
    expect(screen.queryByText("Archived")).not.toBeInTheDocument();
    expect(screen.queryByText("Mark all read")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Archive")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Mark as read")).not.toBeInTheDocument();
  });

  it("lists every alert, archived or not", async () => {
    const getNotifications = (await import("../../../shared/lib/api"))
      .getNotifications as unknown as ReturnType<typeof vi.fn>;
    useInfiniteQuery.mockReturnValue(buildInfiniteQueryResult());

    render(<NotificationsScreen />);

    const options = useInfiniteQuery.mock.calls[0]![0] as {
      queryFn: (input: { pageParam: null; signal: undefined }) => unknown;
    };
    void options.queryFn({ pageParam: null, signal: undefined });
    expect(getNotifications).toHaveBeenCalledWith(
      "token-123",
      expect.objectContaining({ archived: "any", limit: 25 }),
      undefined,
    );
  });

  it("puts each alert under its day", () => {
    useInfiniteQuery.mockReturnValue(
      buildInfiniteQueryResult({
        notifications: [
          {
            ...SAMPLE_NOTIFICATION,
            createdAt: new Date().toISOString(),
            readAt: "2026-04-24T13:00:00.000Z" as unknown as null,
          },
        ],
      }),
    );

    render(<NotificationsScreen />);

    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.getByText("Pickup available")).toBeInTheDocument();
  });

  it("marks what was new as seen on arrival, keeps its dot, and leaves seen ones plain", async () => {
    useInfiniteQuery.mockReturnValue(
      buildInfiniteQueryResult({
        notifications: [
          SAMPLE_NOTIFICATION,
          {
            ...SAMPLE_NOTIFICATION,
            id: "00000000-0000-4000-8000-000000000003",
            title: "Seen before",
            readAt: "2026-04-24T13:00:00.000Z" as unknown as null,
          },
        ],
        unreadCount: 1,
      }),
    );
    markAllNotificationsRead.mockResolvedValue({ success: true, unreadCount: 0 });

    render(<NotificationsScreen />);

    await waitFor(() => expect(markAllNotificationsRead).toHaveBeenCalledWith("token-123"));
    expect(markAllNotificationsRead).toHaveBeenCalledTimes(1);
    expect(bulkUpdateNotifications).not.toHaveBeenCalled();
    expect(screen.getByLabelText("New: Pickup available")).toBeInTheDocument();
    expect(screen.getByLabelText("Seen before")).toBeInTheDocument();
  });

  it("marks an alert archived unread by id, since mark all skips archived ones", async () => {
    const archived = {
      ...SAMPLE_NOTIFICATION,
      id: "00000000-0000-4000-8000-000000000004",
      title: "Archived unread",
      archivedAt: "2026-04-24T13:00:00.000Z" as unknown as null,
    };
    useInfiniteQuery.mockReturnValue(
      buildInfiniteQueryResult({ notifications: [archived], unreadCount: 0 }),
    );
    markAllNotificationsRead.mockResolvedValue({ success: true, unreadCount: 0 });
    bulkUpdateNotifications.mockResolvedValue({ success: true, unreadCount: 0 });

    render(<NotificationsScreen />);

    await waitFor(() =>
      expect(bulkUpdateNotifications).toHaveBeenCalledWith("token-123", {
        ids: [archived.id],
        action: "read",
      }),
    );
  });

  it("marks nothing when everything was already seen", async () => {
    useInfiniteQuery.mockReturnValue(
      buildInfiniteQueryResult({
        notifications: [
          { ...SAMPLE_NOTIFICATION, readAt: "2026-04-24T13:00:00.000Z" as unknown as null },
        ],
      }),
    );

    render(<NotificationsScreen />);

    await screen.findByText("Pickup available");
    expect(markAllNotificationsRead).not.toHaveBeenCalled();
  });

  it("goes to the alert's subject the moment it is tapped", async () => {
    useInfiniteQuery.mockReturnValue(
      buildInfiniteQueryResult({
        notifications: [
          { ...SAMPLE_NOTIFICATION, readAt: "2026-04-24T13:00:00.000Z" as unknown as null },
        ],
      }),
    );

    render(<NotificationsScreen />);

    fireEvent.click(screen.getByText("Pickup available"));

    // The alert is about a request, so the tap lands on the Requests tab.
    expect(push).toHaveBeenCalledWith({ pathname: "/(tabs)/requests", params: { tab: "mine" } });
  });

  it("stays put with a hint when the subject only exists on the web", async () => {
    const billing = {
      ...SAMPLE_NOTIFICATION,
      id: "00000000-0000-4000-8000-000000000002",
      type: "billing_payment_failed",
      category: "billing",
      title: "Payment failed",
      message: "A payment for Calm Haven failed.",
      metadata: {} as Record<string, unknown>,
      actionUrl: null as unknown as string,
      actionLabel: null as unknown as string,
      readAt: "2026-04-24T13:00:00.000Z" as unknown as null,
    };
    useInfiniteQuery.mockReturnValue(
      buildInfiniteQueryResult({ notifications: [billing], unreadCount: 0 }),
    );

    render(<NotificationsScreen />);

    fireEvent.click(screen.getByText("Payment failed"));

    await waitFor(() => {
      expect(pushToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Open this on the web to see more." }),
      );
    });
    expect(push).not.toHaveBeenCalled();
  });

  it("opens a shift change to Before and After with no line, and on to its day", async () => {
    const supervisor = {
      kind: "shift" as const,
      key: "1:10",
      shiftName: "Day Shift",
      jobName: "Supervisor",
      focusAreaName: "Skilled Nursing",
      start: "07:00",
      end: "15:30",
    };
    const change = describeShiftChange(
      { items: [supervisor] },
      { items: [{ ...supervisor, start: "08:00" }] },
      { date: "2026-12-08" },
    );
    const shiftChange = {
      ...SAMPLE_NOTIFICATION,
      id: "00000000-0000-4000-8000-000000000003",
      type: "shift_change",
      category: "schedule",
      title: "Your schedule for Tue, Dec 8 changed",
      message: "Now 8:00 AM - 3:30 PM, was 7:00 AM - 3:30 PM",
      metadata: {
        date: "2026-12-08",
        dates: ["2026-12-08"],
        changes: [{ date: "2026-12-08", change }],
      } as Record<string, unknown>,
      actionUrl: null as unknown as string,
      actionLabel: null as unknown as string,
      readAt: "2026-12-08T13:00:00.000Z" as unknown as null,
    };
    useInfiniteQuery.mockReturnValue(buildInfiniteQueryResult({ notifications: [shiftChange] }));

    render(<NotificationsScreen />);

    // Before and After say it; the line would only repeat them.
    expect(screen.queryByText(shiftChange.message)).toBeNull();
    fireEvent.click(screen.getByText("Your schedule for Tue, Dec 8 changed"));

    expect(push).not.toHaveBeenCalled();
    expect(await screen.findByText("What changed")).toBeTruthy();
    expect(screen.getAllByText(/7:00 AM/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/8:00 AM/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText("Open schedule"));
    expect(push).toHaveBeenCalledWith({
      pathname: "/(tabs)/team",
      params: { date: "2026-12-08" },
    });
  });

  it("keeps the line, and goes to the day, when the organization hides what changed", () => {
    const hidden = {
      ...SAMPLE_NOTIFICATION,
      id: "00000000-0000-4000-8000-000000000004",
      type: "shift_change",
      category: "schedule",
      title: "Your schedule for Tue, Dec 8 changed",
      message: "Open the schedule to see what changed.",
      metadata: { date: "2026-12-08", dates: ["2026-12-08"] } as Record<string, unknown>,
      actionUrl: null as unknown as string,
      actionLabel: null as unknown as string,
      readAt: "2026-12-08T13:00:00.000Z" as unknown as null,
    };
    useInfiniteQuery.mockReturnValue(buildInfiniteQueryResult({ notifications: [hidden] }));

    render(<NotificationsScreen />);

    expect(screen.getByText(hidden.message)).toBeTruthy();
    fireEvent.click(screen.getByText(hidden.title));
    expect(push).toHaveBeenCalledWith({
      pathname: "/(tabs)/team",
      params: { date: "2026-12-08" },
    });
  });
});
