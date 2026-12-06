import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Notification } from "@/types";

vi.mock("@/hooks/useNotificationsRealtime", () => ({
  useNotificationsRealtime: () => {},
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: "user-1", email: "a@b" },
    signOut: vi.fn(),
    isLoading: false,
  }),
}));

const permissions = { isGridmaster: false, isSuperAdmin: false };
vi.mock("@/hooks", () => ({
  usePermissions: () => permissions,
}));

const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { error: (...args: unknown[]) => toastError(...args), success: vi.fn() },
}));

const searchNotifications = vi.fn();
const fetchNotificationById = vi.fn();
const markNotificationsRead = vi.fn();
const markAllNotificationsRead = vi.fn();

vi.mock("@/features/notifications/client", () => ({
  searchNotifications: (...args: unknown[]) => searchNotifications(...args),
  fetchNotificationById: (...args: unknown[]) => fetchNotificationById(...args),
  markNotificationsRead: (...args: unknown[]) => markNotificationsRead(...args),
  markAllNotificationsRead: (...args: unknown[]) => markAllNotificationsRead(...args),
}));

vi.mock("@/components/shift-change/ShiftChangeCard", () => ({
  ShiftChangeCard: ({ change }: { change: { kind: string } }) => (
    <div>Before and After: {change.kind}</div>
  ),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function alert(
  id: string,
  title: string,
  readAt: string | null = null,
  overrides: Partial<Notification> = {},
): Notification {
  return {
    id,
    type: "schedule_published",
    channel: "in_app",
    category: "schedule",
    priority: "normal",
    title,
    message: `Message for ${title}`,
    metadata: {},
    readAt,
    archivedAt: null,
    createdAt: "2026-09-18T10:00:00.000Z",
    ...overrides,
  };
}

const ON_PAGE = alert("on-page", "Schedule updated for week 38");
const ARCHIVED = alert("archived-one", "An older alert you archived", "2026-09-01T00:00:00.000Z");

function page(notifications: Notification[], nextCursor: unknown = null) {
  return { notifications, nextCursor, facets: null };
}

async function renderInbox(props: {
  openNotificationId?: string | null;
  onOpenHandled?: () => void;
  navigate?: (href: string) => void;
  prefetch?: (href: string) => void;
}) {
  const { InboxView } = await import("@/app/(app)/alerts/AlertsInboxPage");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <InboxView {...props} />
    </QueryClientProvider>,
  );
  const rerender = (next: typeof props) =>
    view.rerender(
      <QueryClientProvider client={queryClient}>
        <InboxView {...next} />
      </QueryClientProvider>,
    );
  await waitFor(() => expect(searchNotifications).toHaveBeenCalled());
  return { rerender };
}

beforeEach(() => {
  vi.clearAllMocks();
  permissions.isGridmaster = false;
  markNotificationsRead.mockResolvedValue(undefined);
  markAllNotificationsRead.mockResolvedValue(undefined);
});

describe("InboxView openNotificationId", () => {
  beforeEach(() => {
    searchNotifications.mockResolvedValue(page([ON_PAGE]));
  });

  it("goes to the alert's subject from the loaded page and reports back", async () => {
    const onOpenHandled = vi.fn();
    const navigate = vi.fn();
    await renderInbox({ openNotificationId: "on-page", onOpenHandled, navigate });

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/schedule"));
    expect(fetchNotificationById).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(onOpenHandled).toHaveBeenCalledTimes(1));
  });

  it("looks the alert up by id when the loaded page does not hold it", async () => {
    fetchNotificationById.mockResolvedValue(ARCHIVED);
    const onOpenHandled = vi.fn();
    const navigate = vi.fn();
    await renderInbox({ openNotificationId: "archived-one", onOpenHandled, navigate });

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/schedule"));
    expect(fetchNotificationById).toHaveBeenCalledWith("archived-one");
    expect(markNotificationsRead).not.toHaveBeenCalled();
    await waitFor(() => expect(onOpenHandled).toHaveBeenCalledTimes(1));
  });

  it("reports a missing alert and still hands the param back", async () => {
    fetchNotificationById.mockResolvedValue(null);
    const onOpenHandled = vi.fn();
    const navigate = vi.fn();
    await renderInbox({ openNotificationId: "gone", onOpenHandled, navigate });

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("That alert is no longer available"),
    );
    expect(navigate).not.toHaveBeenCalled();
    await waitFor(() => expect(onOpenHandled).toHaveBeenCalledTimes(1));
  });

  it("opens the same alert again after the param was cleared", async () => {
    const onOpenHandled = vi.fn();
    const navigate = vi.fn();
    const { rerender } = await renderInbox({
      openNotificationId: "on-page",
      onOpenHandled,
      navigate,
    });
    await waitFor(() => expect(onOpenHandled).toHaveBeenCalledTimes(1));

    rerender({ openNotificationId: null, onOpenHandled, navigate });
    rerender({ openNotificationId: "on-page", onOpenHandled, navigate });
    await waitFor(() => expect(onOpenHandled).toHaveBeenCalledTimes(2));
    expect(navigate).toHaveBeenCalledTimes(2);
  });
});

describe("InboxView list", () => {
  it("lists every alert, archived or not, newest first", async () => {
    searchNotifications.mockResolvedValue(page([ON_PAGE]));
    await renderInbox({ navigate: vi.fn() });
    expect(searchNotifications).toHaveBeenCalledWith(
      expect.objectContaining({ archived: "all", sort: "desc" }),
    );
  });

  it("puts each alert under its day group", async () => {
    const today = alert("today", "Published today", null, {
      createdAt: new Date().toISOString(),
    });
    searchNotifications.mockResolvedValue(page([today]));
    await renderInbox({ navigate: vi.fn() });

    const group = await screen.findByRole("region", { name: "Today" });
    expect(within(group).getByRole("button", { name: /^Published today/ })).toBeTruthy();
  });

  it("marks what was unread as seen on arrival, keeps its dot, and leaves read ones plain", async () => {
    searchNotifications.mockResolvedValue(
      page([ON_PAGE, alert("seen", "Seen before", "2026-09-18T11:00:00.000Z")]),
    );
    await renderInbox({ navigate: vi.fn() });

    await waitFor(() => expect(markAllNotificationsRead).toHaveBeenCalledTimes(1));
    const fresh = await screen.findByRole("button", { name: /^Schedule updated for week 38/ });
    expect(fresh.getAttribute("aria-label")).toMatch(/\(new\)/);
    const seen = screen.getByRole("button", { name: /^Seen before/ });
    expect(seen.getAttribute("aria-label")).not.toMatch(/\(new\)/);
  });

  it("marks an alert archived unread on the phone by id, since mark all skips archived ones", async () => {
    searchNotifications.mockResolvedValue(
      page([
        ON_PAGE,
        alert("arch", "Archived unread", null, { archivedAt: "2026-09-19T00:00:00.000Z" }),
      ]),
    );
    await renderInbox({ navigate: vi.fn() });

    await waitFor(() => expect(markAllNotificationsRead).toHaveBeenCalledTimes(1));
    expect(markNotificationsRead).toHaveBeenCalledWith(["arch"]);
  });

  it("marks nothing when everything was already seen", async () => {
    searchNotifications.mockResolvedValue(page([ARCHIVED]));
    await renderInbox({ navigate: vi.fn() });
    await screen.findByRole("button", { name: /^An older alert you archived/ });
    expect(markAllNotificationsRead).not.toHaveBeenCalled();
  });

  it("shows older alerts on request with the same query and the cursor", async () => {
    const first = Array.from({ length: 25 }, (_, index) =>
      alert(`a-${index}`, `Alert ${index}`, "2026-09-18T11:00:00.000Z"),
    );
    const cursor = { createdAt: "2026-09-18T10:00:00.000Z", id: "a-24" };
    searchNotifications
      .mockResolvedValueOnce(page(first, cursor))
      .mockResolvedValueOnce(page([alert("old", "An old alert", "2026-08-01T00:00:00.000Z")]));
    await renderInbox({ navigate: vi.fn() });

    fireEvent.click(await screen.findByRole("button", { name: "Show older" }));
    await screen.findByRole("button", { name: /^An old alert/ });
    expect(searchNotifications).toHaveBeenLastCalledWith(
      expect.objectContaining({ archived: "all", cursor }),
    );
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
  });
});

describe("InboxView rows", () => {
  it("goes to the subject when an organization user clicks a row", async () => {
    searchNotifications.mockResolvedValue(
      page([
        alert("req", "New swap request", null, {
          type: "shift_request_new",
          metadata: { tab: "approval", requestId: "r-1" },
        }),
      ]),
    );
    const navigate = vi.fn();
    await renderInbox({ navigate });
    const row = await screen.findByRole("button", { name: /^New swap request/ });
    expect(row.getAttribute("aria-label")).toMatch(/Open requests$/);
    fireEvent.click(row);

    expect(navigate).toHaveBeenCalledWith("/schedule?requests=approval");
    expect(screen.queryByRole("link", { name: "Review request" })).toBeNull();
  });

  it("warms a row's subject on hover or focus before it is clicked", async () => {
    searchNotifications.mockResolvedValue(
      page([
        alert("req", "New swap request", null, {
          type: "shift_request_new",
          metadata: { tab: "approval", requestId: "r-1" },
        }),
      ]),
    );
    const prefetch = vi.fn();
    await renderInbox({ navigate: vi.fn(), prefetch });
    const row = await screen.findByRole("button", { name: /^New swap request/ });
    expect(prefetch).not.toHaveBeenCalled();

    fireEvent.pointerEnter(row);
    expect(prefetch).toHaveBeenCalledWith("/schedule?requests=approval");
    fireEvent.focus(row);
    expect(prefetch).toHaveBeenCalledTimes(2);
  });

  it("opens a shift change to Before and After in place, with a link to its day", async () => {
    searchNotifications.mockResolvedValue(
      page([
        alert("chg", "Your schedule for Tue, Dec 8 changed", null, {
          type: "shift_change",
          metadata: {
            date: "2026-12-08",
            dates: ["2026-12-08"],
            changes: [{ date: "2026-12-08", change: { kind: "changed" } }],
          },
        }),
      ]),
    );
    const navigate = vi.fn();
    await renderInbox({ navigate });
    const row = await screen.findByRole("button", { name: /^Your schedule for Tue, Dec 8/ });
    expect(row.getAttribute("aria-expanded")).toBe("false");
    // Before and After say it; the line would only repeat them, open or not.
    expect(screen.queryByText("Message for Your schedule for Tue, Dec 8 changed")).toBeNull();
    fireEvent.click(row);

    expect(navigate).not.toHaveBeenCalled();
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Before and After: changed")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Open Tue, Dec 8 on the schedule" });
    expect(link.getAttribute("href")).toBe("/schedule?date=2026-12-08");
  });

  it("stops any other alert's line at three", async () => {
    searchNotifications.mockResolvedValue(page([ON_PAGE]));
    await renderInbox({ navigate: vi.fn() });
    const line = await screen.findByText("Message for Schedule updated for week 38");
    expect(line.style.webkitLineClamp).toBe("3");
    expect(line.style.overflow).toBe("hidden");
  });

  it("goes to the schedule for a shift change that kept no days", async () => {
    searchNotifications.mockResolvedValue(
      page([
        alert("old-chg", "Your schedule for Thu, Oct 22 changed", null, {
          type: "shift_change",
          metadata: { date: "2026-10-22", dates: ["2026-10-22"] },
        }),
      ]),
    );
    const navigate = vi.fn();
    await renderInbox({ navigate });
    fireEvent.click(await screen.findByRole("button", { name: /^Your schedule for Thu, Oct 22/ }));
    expect(navigate).toHaveBeenCalledWith("/schedule?date=2026-10-22");
  });

  it("shows an organization user's note inline and never the platform keys", async () => {
    searchNotifications.mockResolvedValue(
      page([
        alert("pc", "Phone number request", null, {
          type: "system",
          metadata: {
            requestedBy: "Jordan Reyes",
            note: "New number from today",
            actionUrl: "/people?section=requests",
            actionLabel: "Review request",
          },
        }),
      ]),
    );
    await renderInbox({ navigate: vi.fn() });
    await screen.findByRole("button", { name: /^Phone number request/ });
    expect(screen.getByText("New number from today")).toBeTruthy();
    expect(screen.queryByText("Jordan Reyes")).toBeNull();
    expect(screen.queryByText(/Details/)).toBeNull();
  });

  it("unfolds a platform row's details in place for a gridmaster", async () => {
    permissions.isGridmaster = true;
    searchNotifications.mockResolvedValue(
      page([
        alert("org", "Subscription canceled", null, {
          type: "org_subscription_canceled",
          category: "platform",
          metadata: {
            orgId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
            orgName: "Calm Haven",
            slug: "calmhaven",
          },
        }),
      ]),
    );
    const navigate = vi.fn();
    await renderInbox({ navigate });
    const row = await screen.findByRole("button", { name: /^Subscription canceled/ });
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Calm Haven")).toBeNull();
    fireEvent.click(row);

    expect(navigate).not.toHaveBeenCalled();
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Calm Haven")).toBeTruthy();
    expect(screen.getByText("calmhaven")).toBeTruthy();
    expect(screen.queryByText(/3f2504e0/)).toBeNull();
  });
});
