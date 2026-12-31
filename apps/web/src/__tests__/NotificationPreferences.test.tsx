import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { webNotificationPreferencesUpdateBodySchema } from "@dubgrid/contracts";
import { NotificationPreferences } from "@/components/profile/NotificationPreferences";
import { NotificationsPanel } from "@/components/account/NotificationsPanel";

const mockFetchNotificationPreferences = vi.fn();
const mockSaveNotificationPreferences = vi.fn();

// One object for every render, as the real provider gives: a fresh user each
// render re-runs the load effect and resets unsaved changes.
const authState = vi.hoisted(() => ({ user: { id: "user-1" }, isLoading: false }));
vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => authState,
}));

const useIsInSandbox = vi.hoisted(() => vi.fn(() => false));
vi.mock("@/hooks", () => ({ useIsInSandbox }));

vi.mock("@/features/account/client", () => ({
  fetchNotificationPreferences: (...args: unknown[]) => mockFetchNotificationPreferences(...args),
  saveNotificationPreferences: (...args: unknown[]) => mockSaveNotificationPreferences(...args),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function InQueryClient({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("NotificationPreferences", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchNotificationPreferences.mockResolvedValue({
      prefs: {
        schedule: { in_app: true, email: false },
        shift_requests: { in_app: true, email: false },
        system: { in_app: true, email: false },
      },
    });
    mockSaveNotificationPreferences.mockResolvedValue({
      prefs: {
        schedule: { in_app: false, email: false },
        shift_requests: { in_app: true, email: false },
        system: { in_app: true, email: false },
      },
    });
  });

  it("shows the Unsaved changes bar only while preferences differ from what's saved", async () => {
    const user = userEvent.setup();

    render(<NotificationPreferences />, { wrapper: InQueryClient });

    await screen.findAllByRole("switch");
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();

    const [scheduleInApp] = screen.getAllByRole("switch");
    fireEvent.click(scheduleInApp);
    const saveButton = await screen.findByRole("button", { name: /^save$/i });

    await user.click(saveButton);

    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();
    });
  });

  it("puts the preferences back on Discard", async () => {
    render(<NotificationPreferences />, { wrapper: InQueryClient });

    const [scheduleInApp] = await screen.findAllByRole("switch");
    const before = scheduleInApp.getAttribute("aria-checked");
    fireEvent.click(scheduleInApp);
    fireEvent.click(await screen.findByRole("button", { name: /discard/i }));

    expect(screen.getAllByRole("switch")[0]).toHaveAttribute("aria-checked", before ?? "");
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();
    expect(mockSaveNotificationPreferences).not.toHaveBeenCalled();
  });

  it("shows security alerts as always on and never saves a preference for them", async () => {
    const user = userEvent.setup();
    mockFetchNotificationPreferences.mockResolvedValueOnce({
      prefs: {
        schedule: { in_app: true, email: false },
        shift_requests: { in_app: true, email: false },
        system: { in_app: true, email: false },
        security: { in_app: false, email: false },
      },
    });

    render(<NotificationPreferences />, { wrapper: InQueryClient });

    expect(await screen.findByText("Always on")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /security alerts/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("switch")[0]);
    await user.click(await screen.findByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(mockSaveNotificationPreferences).toHaveBeenCalledOnce());
    const saved = mockSaveNotificationPreferences.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(saved).not.toHaveProperty("security");
    expect(saved).toHaveProperty("membership");
    expect(
      webNotificationPreferencesUpdateBodySchema.safeParse({ prefs: saved }).success,
      "the server refuses what the page sends",
    ).toBe(true);
  });

  it("shows a layout skeleton while notification preferences load", () => {
    mockFetchNotificationPreferences.mockReturnValue(new Promise(() => {}));

    render(<NotificationPreferences />, { wrapper: InQueryClient });

    const skeleton = screen.getByRole("status", { name: /loading notification preferences/i });
    expect(skeleton).toBeInTheDocument();
    expect(skeleton.querySelectorAll(".dg-skeleton").length).toBeGreaterThan(0);
  });

  it("centers the notification channel headers over the checkbox columns", async () => {
    render(<NotificationPreferences />, { wrapper: InQueryClient });

    const inAppHeader = (await screen.findByText("In-App")).parentElement;
    const emailHeader = screen.getByText("Email").parentElement;

    expect(inAppHeader).toHaveStyle({
      display: "flex",
      justifyContent: "center",
      width: "100%",
    });
    expect(emailHeader).toHaveStyle({
      display: "flex",
      justifyContent: "center",
      width: "100%",
    });
  });

  it("hides Billing & Payments from non-super-admins", async () => {
    render(<NotificationsPanel isGridmaster={false} isSuperAdmin={false} />, {
      wrapper: InQueryClient,
    });

    await screen.findByText("Schedule changes");
    expect(screen.queryByText("Billing and payments")).not.toBeInTheDocument();
    expect(screen.getByText("Security alerts")).toBeInTheDocument();
    expect(screen.queryByText("Product updates")).not.toBeInTheDocument();
  });

  it("shows Billing & Payments to super_admins", async () => {
    render(<NotificationsPanel isGridmaster={false} isSuperAdmin={true} />, {
      wrapper: InQueryClient,
    });

    await screen.findByText("Schedule changes");
    expect(screen.getByText("Billing and payments")).toBeInTheDocument();
  });

  it("shows a gridmaster only the alerts they get", async () => {
    render(<NotificationsPanel isGridmaster={true} isSuperAdmin={false} />, {
      wrapper: InQueryClient,
    });

    await screen.findByText("Security alerts");
    expect(screen.queryByText("Schedule changes")).not.toBeInTheDocument();
    expect(screen.queryByText("Billing and payments")).not.toBeInTheDocument();
  });

  it("holds every switch in the test sandbox, where they'd change the real account", async () => {
    useIsInSandbox.mockReturnValueOnce(true).mockReturnValueOnce(true);
    render(<NotificationsPanel isGridmaster={false} isSuperAdmin={true} />, {
      wrapper: InQueryClient,
    });

    await screen.findByText("Security alerts");
    expect(screen.getByText("Exit Practice Mode to change these.")).toBeInTheDocument();
    for (const control of screen.getAllByRole("switch")) expect(control).toBeDisabled();
  });
});
