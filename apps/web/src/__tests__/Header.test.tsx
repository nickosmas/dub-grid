import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi, describe, it, expect, afterEach, beforeEach } from "vitest";
import Header from "@/components/Header";
import { fetchOrganizationBilling } from "@/features/billing/client";
import { exitSandbox, fetchAccountIdentity } from "@/features/account/client";
import { fetchOnboardingStatus, recordGuideFinished } from "@/features/onboarding/client/api";
import { queryKeys } from "@/lib/query-keys";

const mockSignOut = vi.fn().mockResolvedValue(undefined);
const mockSetUserViewActive = vi.fn();
let mockPathname = "/schedule";
let mockAuthUser: { id: string; email: string } | null = null;

const mockPermissions = {
  role: "admin",
  orgId: "org-1",
  level: 2,
  isLoading: false,
  isGridmaster: false,
  isSuperAdmin: false,
  isUserViewActive: false,
  actualLevel: 2,
  canManageOrg: true,
  canAccessSettings: true,
  canEditShifts: true,
  canEditNotes: true,
  canViewStaff: true,
  canViewReports: true,
  isOnSchedule: true,
  isManagementUser: false,
  atLeast: (r: string) => {
    const levels: Record<string, number> = {
      gridmaster: 4,
      super_admin: 3,
      admin: 2,
      user: 0,
    };
    return 2 >= (levels[r] ?? 0);
  },
};

vi.mock("@/hooks", () => ({
  usePermissions: () => mockPermissions,
  useLogout: () => ({ signOut: mockSignOut }),
  setUserViewActive: (active: boolean) => mockSetUserViewActive(active),
  useMediaQuery: () => false,
  MOBILE: "(max-width: 767px)",
  TABLET: "(min-width: 768px) and (max-width: 1024px)",
  HEADER_NARROW: "(max-width: 1200px)",
  useSandboxSourceOrgId: () => null,
  useCanSeeBilling: (isSuperAdmin: boolean) => isSuperAdmin,
  useClientFeatureFlags: () => ({
    stripe: true,
    csvImport: true,
    csvExport: true,
    reports: true,
    printing: true,
  }),
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: mockAuthUser, signOut: vi.fn(), isLoading: false }),
}));

vi.mock("@/features/organization/client/api", () => ({
  fetchOrganizationBootstrap: vi.fn().mockResolvedValue({
    org: { workspaceKind: "real" },
  }),
  getOrganizationBootstrapQueryPolicy: () => ({
    queryFn: vi.fn().mockResolvedValue({ org: { workspaceKind: "real" } }),
    staleTime: 300_000,
    retry: false,
    retryOnMount: false,
  }),
}));

// NotificationBell starts a realtime subscription once a user is present; stub
// it so the sandbox sign-out tests (which set a user) don't hit realtime.
vi.mock("@/components/NotificationBell", () => ({
  default: ({ hidden }: { hidden?: boolean }) =>
    hidden ? null : <button type="button" aria-label="Alerts" />,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => mockPathname,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    [key: string]: unknown;
  }) => (
    <a href={href} className={className} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/features/account/client", () => ({
  fetchAccountIdentity: vi.fn().mockResolvedValue({
    displayName: null,
    firstName: null,
    lastName: null,
    orgSlug: null,
    hasOrganizationMembership: false,
  }),
  exitSandbox: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/features/onboarding/client/api", () => ({
  fetchOnboardingStatus: vi.fn(),
  recordGuideFinished: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/features/billing/client", () => ({
  fetchOrganizationBilling: vi.fn(),
}));

function renderHeader(ui: React.ReactElement, opts?: { inSandbox?: boolean }) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  if (opts?.inSandbox !== undefined) {
    // Seed the bootstrap cache so Header's isInSandbox is set synchronously.
    queryClient.setQueryData(queryKeys.org.bootstrap(), {
      org: { workspaceKind: opts.inSandbox ? "sandbox" : "real" },
    });
  }

  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchOrganizationBilling).mockResolvedValue({
    orgId: "org-1",
    orgName: "Acme",
    orgSlug: "acme",
    status: "trialing",
    trialEndsAt: "2026-05-16T00:00:00.000Z",
    currentPeriodEnd: null,
    cancelAt: null,
    canceledAt: null,
    subscriptionSeats: null,
    appUserCount: 4,
    seatDelta: null,
    hasStripeCustomer: false,
    hasStripeSubscription: false,
    stripeConfigured: true,
    canManageBilling: true,
    billingAccess: {
      state: "trialing",
      reason: "trial_active",
      isLocked: false,
      shouldNotifyAdmins: false,
      daysUntilTrialEnd: 14,
      trialGraceEndsAt: "2026-05-19T00:00:00.000Z",
    },
  });
  mockPathname = "/schedule";
  mockAuthUser = null;
  mockPermissions.role = "admin";
  mockPermissions.actualLevel = 2;
  mockPermissions.isGridmaster = false;
  mockPermissions.isSuperAdmin = false;
  mockPermissions.isUserViewActive = false;
  mockPermissions.canEditShifts = true;
  mockPermissions.canViewStaff = true;
  mockPermissions.canViewReports = true;
  mockPermissions.canManageOrg = true;
  mockPermissions.canAccessSettings = true;
  mockPermissions.isOnSchedule = true;
  mockPermissions.isManagementUser = false;
});

describe("Header rendering", () => {
  it("renders orgName when provided", () => {
    renderHeader(<Header orgName="Acme Corp" />);
    expect(screen.getByText("Acme Corp")).toBeInTheDocument();
  });

  it("does NOT render org name when omitted", () => {
    renderHeader(<Header />);
    expect(screen.queryByText(/Acme/)).not.toBeInTheDocument();
  });

  it('renders nav links: "Schedule", "People", "Reports", "Settings"', () => {
    renderHeader(<Header />);
    expect(screen.getByRole("link", { name: /Schedule/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /People/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Reports/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Settings/i })).toBeInTheDocument();
  });
});

describe("Header active nav link", () => {
  it("active nav link (schedule) has active class", () => {
    mockPathname = "/schedule";
    renderHeader(<Header />);
    const link = screen.getByRole("link", { name: /Schedule/i });
    expect(link.className).toContain("active");
  });

  it("active nav link (staff) has active class", () => {
    mockPathname = "/people";
    renderHeader(<Header />);
    const link = screen.getByRole("link", { name: /People/i });
    expect(link.className).toContain("active");
  });

  it("active nav link (settings) has active class", () => {
    mockPathname = "/settings";
    renderHeader(<Header />);
    const link = screen.getByRole("link", { name: /Settings/i });
    expect(link.className).toContain("active");
  });

  it("active nav link (reports) has active class", () => {
    mockPathname = "/reports";
    renderHeader(<Header />);
    const link = screen.getByRole("link", { name: /Reports/i });
    expect(link.className).toContain("active");
  });

  it("inactive nav links do not have active class", () => {
    mockPathname = "/schedule";
    renderHeader(<Header />);
    const staffLink = screen.getByRole("link", { name: /People/i });
    expect(staffLink.className).not.toContain("active");
  });
});

describe("Header nav link hrefs", () => {
  it("Schedule link points to /schedule", () => {
    renderHeader(<Header />);
    const link = screen.getByRole("link", { name: /Schedule/i });
    expect(link).toHaveAttribute("href", "/schedule");
  });

  it("People link points to /people", () => {
    renderHeader(<Header />);
    const link = screen.getByRole("link", { name: /People/i });
    expect(link).toHaveAttribute("href", "/people");
  });

  it("Settings link points to /settings", () => {
    renderHeader(<Header />);
    const link = screen.getByRole("link", { name: /Settings/i });
    expect(link).toHaveAttribute("href", "/settings");
  });

  it("Reports link points to /reports", () => {
    renderHeader(<Header />);
    const link = screen.getByRole("link", { name: /Reports/i });
    expect(link).toHaveAttribute("href", "/reports");
  });
});

describe("Header permission-based tab visibility", () => {
  it("hides Staff tab when user cannot view staff", () => {
    mockPermissions.canViewStaff = false;
    renderHeader(<Header />);
    expect(screen.queryByRole("link", { name: /People/i })).not.toBeInTheDocument();
  });

  it("hides Reports tab from an admin without the reports permission", () => {
    mockPermissions.canViewReports = false;
    renderHeader(<Header />);
    expect(screen.queryByRole("link", { name: /Reports/i })).not.toBeInTheDocument();
  });

  it("shows Reports tab to a super admin regardless of the reports permission", () => {
    mockPermissions.canViewReports = false;
    mockPermissions.isSuperAdmin = true;
    renderHeader(<Header />);
    expect(screen.getByRole("link", { name: /Reports/i })).toBeInTheDocument();
  });

  it("hides Settings tab when user has no org management perms", () => {
    mockPermissions.canManageOrg = false;
    mockPermissions.canAccessSettings = false;
    mockPermissions.isSuperAdmin = false;
    mockPermissions.isGridmaster = false;
    renderHeader(<Header />);
    expect(screen.queryByRole("link", { name: /Settings/i })).not.toBeInTheDocument();
  });

  it("hides Settings tab for regular users even if view permissions are present", () => {
    mockPermissions.role = "user";
    mockPermissions.canManageOrg = false;
    mockPermissions.canAccessSettings = true;
    mockPermissions.isSuperAdmin = false;
    mockPermissions.isGridmaster = false;
    renderHeader(<Header />);
    expect(screen.queryByRole("link", { name: /Settings/i })).not.toBeInTheDocument();
  });

  it("shows Settings tab for super admins", () => {
    mockPermissions.canManageOrg = false;
    mockPermissions.canAccessSettings = false;
    mockPermissions.isSuperAdmin = true;
    renderHeader(<Header />);
    expect(screen.getByRole("link", { name: /Settings/i })).toBeInTheDocument();
  });

  it("shows Reports tab for organization admins and super admins", () => {
    renderHeader(<Header />);
    expect(screen.getByRole("link", { name: /Reports/i })).toBeInTheDocument();

    mockPermissions.role = "super_admin";
    mockPermissions.isSuperAdmin = true;
    renderHeader(<Header />);
    expect(screen.getAllByRole("link", { name: /Reports/i })).toHaveLength(2);
  });

  it("hides Reports tab for regular users and user view", () => {
    // A Tier 0 user resolves to the read-only baseline, so the key is never on.
    mockPermissions.role = "user";
    mockPermissions.canViewReports = false;
    renderHeader(<Header />);
    expect(screen.queryByRole("link", { name: /Reports/i })).not.toBeInTheDocument();

    mockPermissions.role = "admin";
    mockPermissions.canViewReports = true;
    mockPermissions.isUserViewActive = true;
    renderHeader(<Header />);
    expect(screen.queryByRole("link", { name: /Reports/i })).not.toBeInTheDocument();
  });

  it("hides Dashboard tab for management-only, non-admin users", () => {
    mockPermissions.role = "user";
    mockPermissions.isOnSchedule = false;
    mockPermissions.isManagementUser = true;
    renderHeader(<Header />);
    expect(screen.queryByRole("link", { name: /Dashboard/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Schedule/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /People/i })).toBeInTheDocument();
  });

  it("shows Dashboard tab for scheduled regular users", () => {
    mockPermissions.role = "user";
    mockPermissions.isOnSchedule = true;
    mockPermissions.isManagementUser = true;
    renderHeader(<Header />);
    expect(screen.getByRole("link", { name: /Dashboard/i })).toBeInTheDocument();
  });

  it("shows Dashboard tab for management-only admins", () => {
    mockPermissions.role = "admin";
    mockPermissions.isOnSchedule = false;
    mockPermissions.isManagementUser = true;
    renderHeader(<Header />);
    expect(screen.getByRole("link", { name: /Dashboard/i })).toBeInTheDocument();
  });

  it("shows trial time left to super admins in the app header", async () => {
    mockPermissions.isSuperAdmin = true;
    // The fixture trial ends 2026-05-16T00:00Z; the countdown reads the clock.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-02T00:00:00.000Z"));

    try {
      renderHeader(<Header />);

      expect(await screen.findByRole("link", { name: "Trial ends in 14 days" })).toHaveAttribute(
        "href",
        "/settings?section=org-billing",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not load billing status for regular admins", () => {
    renderHeader(<Header />);

    expect(fetchOrganizationBilling).not.toHaveBeenCalled();
  });
});

describe("Header account menu", () => {
  it("groups Help with the other ways to learn", async () => {
    mockAuthUser = { id: "u-1", email: "a@b.com" };
    const user = userEvent.setup();
    const { container } = renderHeader(<Header />, { inSandbox: false });

    await user.click(screen.getByRole("button", { name: /account menu/i }));

    const items = [...container.querySelector(".dg-profile-menu")!.children].map((item) =>
      item.className.includes("divider") ? "|" : item.textContent,
    );
    expect(items).toEqual([
      "Profile",
      "|",
      "Help",
      "Learn DubGrid",
      "Practice Mode",
      "|",
      "View as a User",
      "|",
      "Sign out",
    ]);
  });
});

describe("Header test sandbox entry", () => {
  const enterRequests = vi.fn(() => new Promise<Response>(() => {}));

  beforeEach(() => {
    vi.stubGlobal("fetch", enterRequests);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function choosePracticeMode(seen: Record<string, string> | Error) {
    if (seen instanceof Error) vi.mocked(fetchOnboardingStatus).mockRejectedValue(seen);
    else {
      vi.mocked(fetchOnboardingStatus).mockResolvedValue({
        completed: true,
        completedAt: null,
        tooltipToursCompleted: seen,
      });
    }
    mockAuthUser = { id: "u-1", email: "a@b.com" };
    mockPermissions.role = "user";
    mockPermissions.actualLevel = 0;
    const user = userEvent.setup();
    renderHeader(<Header />, { inSandbox: false });
    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("button", { name: "Practice Mode" }));
    return user;
  }

  it("introduces it to a regular user the first time, and remembers that", async () => {
    const user = await choosePracticeMode({});

    expect(
      await screen.findByRole("alertdialog", { name: "Try it in Practice Mode" }),
    ).toHaveTextContent("Nothing you do there affects your real schedule.");
    expect(enterRequests).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Start practicing" }));
    expect(recordGuideFinished).toHaveBeenCalledWith("org-1", "sandbox");
    await waitFor(() => expect(enterRequests).toHaveBeenCalledTimes(1));
  });

  it("goes straight in after the first time", async () => {
    await choosePracticeMode({ sandbox: "2026-12-25T00:00:00.000Z" });

    expect(await screen.findByRole("status", { name: "Starting Practice Mode" })).toBeVisible();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(enterRequests).toHaveBeenCalledTimes(1);
  });

  it("introduces it when it can't tell whether they have seen it", async () => {
    await choosePracticeMode(new Error("offline"));

    expect(
      await screen.findByRole("alertdialog", { name: "Try it in Practice Mode" }),
    ).toBeVisible();
  });
});

describe("Header sign out in the test sandbox", () => {
  async function openSignOut() {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("button", { name: /sign out/i }));
    return user;
  }

  it("prompts to confirm before signing out when not in sandbox", async () => {
    mockAuthUser = { id: "u-1", email: "a@b.com" };
    renderHeader(<Header />, { inSandbox: false });

    await openSignOut();

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: /sign out/i })).toBeInTheDocument();
    expect(screen.queryByText(/sign out and exit practice mode/i)).not.toBeInTheDocument();
  });

  it("signs out directly when not in sandbox, on confirm", async () => {
    mockAuthUser = { id: "u-1", email: "a@b.com" };
    renderHeader(<Header />, { inSandbox: false });

    const user = await openSignOut();
    const dialog = screen.getByRole("alertdialog", { name: /sign out/i });
    await user.click(within(dialog).getByRole("button", { name: /sign out/i }));

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockSetUserViewActive).not.toHaveBeenCalled();
  });

  it("signs out in one sweep from view-as-user, on confirm", async () => {
    mockAuthUser = { id: "u-1", email: "a@b.com" };
    mockPermissions.isUserViewActive = true;
    renderHeader(<Header />, { inSandbox: false });

    const user = await openSignOut();
    const dialog = screen.getByRole("alertdialog", { name: /sign out/i });
    await user.click(within(dialog).getByRole("button", { name: /sign out/i }));

    // Logout is a single sweep: signOutLocal tears down the session and clears
    // the view-as-user flag (dg_user_view) during teardown, so the handler must
    // not toggle view-as-user off separately — that re-rendered the app back to
    // the admin context mid-logout and could leave the user still logged in.
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockSetUserViewActive).not.toHaveBeenCalled();
  });

  it("prompts to exit the sandbox before signing out", async () => {
    mockAuthUser = { id: "u-1", email: "a@b.com" };
    renderHeader(<Header />, { inSandbox: true });

    await openSignOut();

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(vi.mocked(exitSandbox)).not.toHaveBeenCalled();
    expect(screen.getByText(/sign out and exit practice mode/i)).toBeInTheDocument();
  });

  it("destroys the sandbox, then signs out, on confirm", async () => {
    mockAuthUser = { id: "u-1", email: "a@b.com" };
    renderHeader(<Header />, { inSandbox: true });

    const user = await openSignOut();
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Sign out" }),
    );

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    // Sandbox is destroyed before the session is torn down.
    expect(vi.mocked(exitSandbox)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(exitSandbox).mock.invocationCallOrder[0]).toBeLessThan(
      mockSignOut.mock.invocationCallOrder[0],
    );
  });
});

describe("Header identity", () => {
  it("loads the account name once across a token refresh", async () => {
    vi.mocked(fetchAccountIdentity).mockResolvedValue({
      displayName: "Dana Reyes",
      firstName: "Dana",
      lastName: "Reyes",
      orgSlug: null,
      hasOrganizationMembership: true,
    });
    mockAuthUser = { id: "user-1", email: "dana@example.com" };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const withClient = (ui: React.ReactElement) => (
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    );
    const { rerender } = render(withClient(<Header />));
    await waitFor(() => expect(screen.getAllByText("Dana Reyes").length).toBeGreaterThan(0));

    // A refreshed token hands every consumer a new user object for the same id.
    mockAuthUser = { id: "user-1", email: "dana@example.com" };
    rerender(withClient(<Header orgName="Acme" />));
    await screen.findByText("Acme");

    expect(fetchAccountIdentity).toHaveBeenCalledTimes(1);
  });

  it("falls back to the email name when the identity cannot load", async () => {
    vi.mocked(fetchAccountIdentity).mockRejectedValueOnce(new Error("offline"));
    mockAuthUser = { id: "user-2", email: "sam@example.com" };
    renderHeader(<Header />);
    await waitFor(() => expect(screen.getAllByText("sam").length).toBeGreaterThan(0));
  });
});

describe("Header alerts bell", () => {
  it("shows the bell on ordinary routes", () => {
    mockPathname = "/schedule";
    renderHeader(<Header />);
    expect(screen.getByRole("button", { name: "Alerts" })).toBeInTheDocument();
  });

  it("drops the bell while the reader is on the alerts page", () => {
    mockPathname = "/alerts";
    renderHeader(<Header />);
    expect(screen.queryByRole("button", { name: "Alerts" })).not.toBeInTheDocument();
  });
});

describe("Header theme toggle", () => {
  it("cycles the theme from the header instead of the account menu", async () => {
    const user = userEvent.setup();
    renderHeader(<Header />);
    expect(screen.getByRole("button", { name: /^Theme:/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /account menu/i }));
    expect(screen.queryByRole("button", { name: "Light" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "System" })).not.toBeInTheDocument();
  });
});

describe("Header Gridmaster button", () => {
  it('"Gridmaster" button is hidden for non-gridmaster users', () => {
    mockPermissions.isGridmaster = false;
    renderHeader(<Header />);
    expect(screen.queryByRole("button", { name: /Gridmaster/i })).not.toBeInTheDocument();
  });

  it('"Gridmaster" button is visible for gridmaster users', () => {
    mockPermissions.isGridmaster = true;
    renderHeader(<Header />);
    expect(screen.getByRole("button", { name: /Gridmaster/i })).toBeInTheDocument();
  });
});

describe("Header Dashboard link", () => {
  it("carries no count beside Dashboard", () => {
    mockAuthUser = { id: "u-1", email: "a@b.com" };
    renderHeader(<Header />);
    const dashboard = screen.getByRole("link", { name: "Dashboard" });
    expect(dashboard.textContent).toBe("Dashboard");
  });
});
