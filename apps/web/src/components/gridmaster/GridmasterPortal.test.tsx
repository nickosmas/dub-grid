import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GridmasterPortal from "./GridmasterPortal";

const ORG_ID = "0b6f3c52-7d0a-4f5e-9d63-2f1f0f6a8e11";

const permissions = vi.hoisted(() => ({
  current: { isGridmaster: false, teamAccess: [] as string[], isLoading: false },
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
    teamAccess: role ? [role] : [],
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
    localStorage.clear();
    window.history.replaceState(null, "", "/gridmaster");
    client.fetchPlatformOrganizations.mockResolvedValue({
      organizations: [{ id: ORG_ID, name: "Calm Haven", slug: "calmhaven", state: "active" }],
    });
    client.fetchGridmasterUsers.mockResolvedValue({ users: [] });
    client.searchGridmasterStaff.mockResolvedValue({ staff: [] });
  });

  const menuItems = () =>
    [...screen.getByRole("navigation", { name: "Gridmaster" }).querySelectorAll("button")].map(
      (button) => button.textContent,
    );

  it.each([
    ["support", ["Home", "Organizations", "People", "Email"]],
    ["security", ["Home", "People", "Activity log", "Sessions", "Support access", "Compliance"]],
    ["operations", ["Home", "Organizations", "Email"]],
    ["billing", ["Home", "Billing"]],
    ["engineering", ["Home", "Features and jobs"]],
  ])("opens %s on Home, with only the pages their job needs", (role, pages) => {
    renderAs(role);
    expect(screen.getByText(/^PortalHome/)).toBeInTheDocument();
    expect(menuItems()).toEqual(pages);
  });

  it("gives the Owner every page", () => {
    renderAs("owner");
    expect(menuItems()).toEqual([
      "Home",
      "Organizations",
      "People",
      "Billing",
      "Email",
      "Messages",
      "Activity log",
      "Sessions",
      "Support access",
      "Compliance",
      "Features and jobs",
      "Team",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Team" }));
    expect(screen.getByText(/^PortalTeam/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Team" })).toHaveAttribute("aria-current", "page");
  });

  it("keeps the page in the address, so a refresh stays and Back returns", async () => {
    renderAs("owner");
    fireEvent.click(screen.getByRole("button", { name: "Sessions" }));
    expect(window.location.search).toBe("?page=sessions");
    cleanup();
    renderAs("owner");
    expect(screen.getByText(/^PortalSecurity \{"place":\{"page":"sessions"/)).toBeInTheDocument();
    act(() => window.history.back());
    expect(await screen.findByText(/^PortalHome/)).toBeInTheDocument();
  });

  it("doesn't open an address the role may not see", () => {
    window.history.replaceState(null, "", "/gridmaster?page=billing");
    renderAs("support");
    expect(screen.getByText("This page isn't available")).toBeInTheDocument();
    expect(screen.queryByText(/^PortalBilling/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Home" }));
    expect(screen.getByText(/^PortalHome/)).toBeInTheDocument();
  });

  it("remembers a folded menu in this browser", () => {
    renderAs("owner");
    fireEvent.click(screen.getByRole("button", { name: "Collapse menu" }));
    cleanup();
    renderAs("owner");
    expect(screen.getByRole("button", { name: "Expand menu" })).toBeInTheDocument();
  });

  it("finds an organization from any page and opens it", async () => {
    renderAs("owner");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), {
      target: { value: "calm" },
    });
    fireEvent.click(await screen.findByRole("button", { name: /Calm Haven/ }));
    await waitFor(() =>
      expect(screen.getByText(`PortalOrganization {"orgId":"${ORG_ID}"}`)).toBeInTheDocument(),
    );
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("");
  });

  it("refuses anyone who is not on the team", () => {
    renderAs(null);
    expect(screen.getByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    cleanup();
    renderAs("made-up-role");
    expect(screen.queryByRole("navigation", { name: "Gridmaster" })).not.toBeInTheDocument();
  });
});
