import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GridmasterPortal from "./GridmasterPortal";

const permissions = vi.hoisted(() => ({
  current: { isGridmaster: false, teamRole: null as string | null, isLoading: false },
}));
const client = vi.hoisted(() => ({
  fetchPlatformOrganizations: vi.fn(),
  fetchGridmasterUsers: vi.fn(),
  searchGridmasterStaff: vi.fn(),
}));

vi.mock("@/hooks", () => ({
  usePermissions: () => permissions.current,
  useLogout: () => ({ signOut: vi.fn() }),
  useGridmasterRealtimeInvalidation: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);
vi.mock("@/features/account/client", () => ({
  fetchAccountIdentity: async () => ({ displayName: "Ada Lovelace" }),
}));
vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "viewer", email: "ada@example.com" } }),
}));
vi.mock("@/components/NavigationGuardProvider", () => ({
  useConfirmLeave: () => (leave: () => void) => leave(),
}));
vi.mock("@/components/NotificationBell", () => ({ default: () => null }));
vi.mock("@/components/ThemeToggleButton", () => ({ default: () => null }));
vi.mock("@/app/(app)/alerts/AlertsInboxPage", () => ({ InboxView: () => <h1>Alerts</h1> }));
vi.mock("next/dynamic", () => ({
  default: (load: () => Promise<unknown>) => {
    const name = /(\w+)(?:\.tsx)?["'`]/.exec(load.toString())?.[1] ?? "page";
    return function Page(props: Record<string, unknown>) {
      return <p>{`${name} ${JSON.stringify(props)}`}</p>;
    };
  },
}));

function renderAs(role: string | null) {
  permissions.current = {
    isGridmaster: role === "owner",
    teamRole: role === "owner" ? null : role,
    isLoading: false,
  };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <GridmasterPortal />
    </QueryClientProvider>,
  );
}

describe("the Gridmaster portal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    client.fetchPlatformOrganizations.mockResolvedValue({
      organizations: [{ id: "o-1", name: "Calm Haven", slug: "calmhaven", state: "active" }],
    });
    client.fetchGridmasterUsers.mockResolvedValue({ users: [] });
    client.searchGridmasterStaff.mockResolvedValue({ staff: [] });
  });

  it.each([
    ["support", "PortalHome"],
    ["security", "PortalSecurity"],
    ["operations", "PortalOrganizations"],
    ["billing", "PortalBilling"],
    ["engineering", "PlatformFeatureFlagsView"],
  ])("opens %s on their one page, with no menu and no search", (role, page) => {
    renderAs(role);
    expect(screen.getByText(new RegExp(`^${page}`))).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Gridmaster" })).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("gives the Owner every page", () => {
    renderAs("owner");
    const menu = screen.getByRole("navigation", { name: "Gridmaster" });
    expect([...menu.querySelectorAll("button")].map((button) => button.textContent)).toEqual([
      "Home",
      "Organizations",
      "People",
      "Billing",
      "Security",
      "Features and jobs",
      "Team",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Team" }));
    expect(screen.getByText(/^PortalTeam/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Team" })).toHaveAttribute("aria-current", "page");
  });

  it("finds an organization from any page and opens it", async () => {
    renderAs("owner");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "calm" } });
    fireEvent.click(await screen.findByRole("button", { name: /Calm Haven/ }));
    await waitFor(() =>
      expect(screen.getByText(/^PortalOrganization \{"orgId":"o-1"\}/)).toBeInTheDocument(),
    );
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("refuses anyone who is not on the team", () => {
    renderAs(null);
    expect(screen.getByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    cleanup();
    renderAs("made-up-role");
    expect(screen.queryByRole("navigation", { name: "Gridmaster" })).not.toBeInTheDocument();
  });
});
