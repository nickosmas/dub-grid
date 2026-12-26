import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PlatformTeamRole } from "@dubgrid/authz";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformUser } from "@/types";
import { TestPortal } from "./portal-test-utils";
import PortalPeople from "./PortalPeople";

const fetchGridmasterUsers = vi.fn();
const searchGridmasterStaff = vi.fn();

vi.mock("@/features/gridmaster/client", () => ({
  fetchPlatformOrganizations: async () => ({ organizations: [] }),
  fetchGridmasterUsers: () => fetchGridmasterUsers(),
  searchGridmasterStaff: (term: string) => searchGridmasterStaff(term),
}));

const account = (id: string, firstName: string, extra: Partial<PlatformUser> = {}) =>
  ({
    id,
    firstName,
    lastName: "Example",
    email: `${firstName.toLowerCase()}@example.com`,
    platformRole: "none",
    orgRole: "admin",
    orgName: "Calm Haven",
    membershipCount: 1,
    lastSignInAt: "2026-12-01T00:00:00Z",
    ...extra,
  }) as PlatformUser;

function renderPeople(role: PlatformTeamRole = "support") {
  const go = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal role={role} start={{ page: "people" }} go={go}>
        {() => <PortalPeople />}
      </TestPortal>
    </QueryClientProvider>,
  );
  return go;
}

describe("finding people", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchGridmasterUsers.mockResolvedValue({
      users: [
        account("u-1", "Ada"),
        account("u-2", "Bea", { deactivatedAt: "2026-12-01T00:00:00Z" }),
        account("u-3", "Gridmaster", { platformRole: "gridmaster" }),
      ],
    });
    searchGridmasterStaff.mockResolvedValue({
      staff: [{ employeeId: "e-1", name: "Janet Morrison", orgId: "o-1", orgName: "Calm Haven" }],
    });
  });

  it("lists accounts, leaves the Owner out, and opens one", async () => {
    const go = renderPeople();
    fireEvent.click(await screen.findByRole("button", { name: /Ada Example/ }));
    expect(go).toHaveBeenCalledWith({ page: "person", target: { kind: "user", userId: "u-1" } });
    expect(screen.getByText("Deactivated")).toBeInTheDocument();
    expect(screen.queryByText(/Gridmaster Example/)).not.toBeInTheDocument();
    expect(searchGridmasterStaff).not.toHaveBeenCalled();
  });

  it("finds staff who never got an account", async () => {
    const go = renderPeople();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Janet" } });
    fireEvent.click(await screen.findByRole("button", { name: /Janet Morrison/ }));
    expect(searchGridmasterStaff).toHaveBeenCalledWith("janet");
    expect(go).toHaveBeenCalledWith({
      page: "person",
      target: { kind: "staff", employeeId: "e-1" },
    });
  });

  it("never searches staff records for Security, who can't read them", async () => {
    renderPeople("security");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Janet" } });
    expect(
      await screen.findByText("No matches. Try a shorter name or an email."),
    ).toBeInTheDocument();
    expect(searchGridmasterStaff).not.toHaveBeenCalled();
  });
});
