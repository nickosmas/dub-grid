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
  fetchOrganizationNames: async () => ({
    organizations: [
      { id: "o-2", name: "Birch Court" },
      { id: "o-1", name: "Calm Haven" },
    ],
  }),
  fetchGridmasterUsers: () => fetchGridmasterUsers(),
  searchGridmasterStaff: (term: string) => searchGridmasterStaff(term),
}));

const CALM = "o-1";
const BIRCH = "o-2";

const account = (id: string, firstName: string, extra: Partial<PlatformUser> = {}) =>
  ({
    id,
    firstName,
    lastName: "Example",
    email: `${firstName.toLowerCase()}@example.com`,
    platformRole: "none",
    memberships: [{ orgId: CALM, orgName: "Calm Haven", orgRole: "admin" }],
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
        {(place) => <PortalPeople orgId={place.page === "people" ? place.orgId : undefined} />}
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
    expect(go).toHaveBeenCalledWith({
      page: "person",
      target: { kind: "user", userId: "u-1" },
      orgId: CALM,
    });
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
      orgId: CALM,
    });
  });

  it("lists people under each organization they belong to, with their role there", async () => {
    fetchGridmasterUsers.mockResolvedValue({
      users: [
        account("u-1", "Ada", {
          memberships: [
            { orgId: BIRCH, orgName: "Birch Court", orgRole: "user" },
            { orgId: CALM, orgName: "Calm Haven", orgRole: "super_admin" },
          ],
        }),
        account("u-2", "Bea", { memberships: [] }),
      ],
    });
    renderPeople();
    await screen.findAllByRole("button", { name: /Ada Example/ });
    expect(screen.getAllByRole("rowheader").map((heading) => heading.textContent)).toEqual([
      "Birch Court1",
      "Calm Haven1",
      "No organization1",
    ]);
    // One person in two organizations is still one person.
    expect(screen.getByText("2 people")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Organization" }));
    fireEvent.click(await screen.findByRole("option", { name: "Birch Court" }));
    expect(screen.getAllByRole("button", { name: /Example/ })).toHaveLength(1);
    expect(screen.getByRole("cell", { name: "User" })).toBeInTheDocument();
    expect(screen.queryAllByRole("rowheader")).toHaveLength(0);
  });

  it("never searches staff records for Security, who can't read them", async () => {
    renderPeople("security");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Janet" } });
    expect(await screen.findByText("No matches")).toBeInTheDocument();
    expect(searchGridmasterStaff).not.toHaveBeenCalled();
  });
});
