import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TestPortal } from "./portal-test-utils";

const client = vi.hoisted(() => ({
  fetchOrganizationNames: vi.fn(),
  fetchOrganizationCounts: vi.fn(),
  fetchGridmasterUsers: vi.fn(),
  fetchDeletedAccounts: async () => ({ accounts: [] }),
  searchGridmasterStaff: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);

import { CountedByOrganization } from "./ByOrganization";
import PortalPeople from "./PortalPeople";

const wrap = (children: React.ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {children}
    </QueryClientProvider>,
  );
const list = async () => within(await screen.findByRole("navigation", { name: "Organizations" }));

describe("Data by organization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.fetchOrganizationNames.mockResolvedValue({
      organizations: [
        { id: "a", name: "Birch" },
        { id: "b", name: "Cedar" },
      ],
    });
    client.fetchOrganizationCounts.mockResolvedValue({ total: 9, byOrganization: { a: 7 } });
  });

  it("lists every organization with its count, finds one by name and opens it", async () => {
    const onChange = vi.fn();
    wrap(
      <CountedByOrganization
        orgId="a"
        onChange={onChange}
        query={{ of: "impersonation" }}
        noun={["session"]}
      >
        Rows
      </CountedByOrganization>,
    );
    const nav = await list();
    expect(await nav.findByRole("button", { name: /Birch\s*7/ })).toHaveAttribute("aria-current");
    expect(nav.getByRole("button", { name: /All organizations\s*9/ })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /Cedar\s*0/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Birch\s*7 sessions/ })).toBeInTheDocument();

    fireEvent.change(nav.getByRole("searchbox"), { target: { value: "ced" } });
    expect(nav.queryByRole("button", { name: /Birch/ })).not.toBeInTheDocument();
    fireEvent.click(nav.getByRole("button", { name: /Cedar/ }));
    expect(onChange).toHaveBeenCalledWith("b");
  });

  it("shows no counts while the list can't be counted", async () => {
    wrap(
      <CountedByOrganization orgId="a" onChange={vi.fn()} query={null} noun={["event"]}>
        Rows
      </CountedByOrganization>,
    );
    expect(await (await list()).findByRole("button", { name: "Birch" })).toBeInTheDocument();
    expect(client.fetchOrganizationCounts).not.toHaveBeenCalled();
  });

  it("counts a person in two organizations in each, and once in all, as the search narrows", async () => {
    const user = (id: string, firstName: string, orgs: [string, string][]) => ({
      id,
      firstName,
      lastName: "Example",
      email: `${id}@example.com`,
      platformRole: "none",
      lastSignInAt: "2026-12-20T10:00:00Z",
      memberships: orgs.map(([orgId, orgName]) => ({ orgId, orgName, orgRole: "user" })),
    });
    client.fetchGridmasterUsers.mockResolvedValue({
      users: [
        user("ada", "Ada", [
          ["a", "Birch"],
          ["b", "Cedar"],
        ]),
        user("ben", "Ben", [["a", "Birch"]]),
        user("cal", "Cal", []),
      ],
    });
    client.searchGridmasterStaff.mockResolvedValue({ staff: [] });
    wrap(
      <TestPortal start={{ page: "people" }}>
        {(place) => (place.page === "people" ? <PortalPeople orgId={place.orgId} /> : null)}
      </TestPortal>,
    );
    const nav = await list();
    expect(await nav.findByRole("button", { name: /All organizations\s*2/ })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /Birch\s*2/ })).toBeInTheDocument();

    fireEvent.click(nav.getByRole("button", { name: /Cedar\s*1/ }));
    const rows = () => within(screen.getByRole("table", { name: "People" })).getAllByRole("row");
    expect(rows()).toHaveLength(2);
    expect(rows()[1]).toHaveTextContent("Ada Example");

    fireEvent.change(screen.getByRole("searchbox", { name: "Name or email" }), {
      target: { value: "ben" },
    });
    expect(screen.queryByRole("table", { name: "People" })).not.toBeInTheDocument();
    expect(nav.getByRole("button", { name: /Birch\s*1/ })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /Cedar\s*0/ })).toBeInTheDocument();
  });

  it("keeps accounts outside every organization in groups of their own", async () => {
    const user = (id: string, firstName: string, extra: object) => ({
      id,
      firstName,
      lastName: "Example",
      email: `${id}@example.com`,
      platformRole: "none",
      lastSignInAt: null,
      memberships: [],
      ...extra,
    });
    const left = { orgId: "a", orgName: "Birch", orgRole: "admin", leftAt: "2026-12-03T18:00:00Z" };
    client.fetchGridmasterUsers.mockResolvedValue({
      users: [
        user("ada", "Ada", {
          memberships: [{ orgId: "b", orgName: "Cedar", orgRole: "user" }],
          pastMemberships: [left],
        }),
        user("ben", "Ben", { invitedTo: { orgId: "b", orgName: "Cedar" } }),
        user("cal", "Cal", { formerTeam: true }),
        user("dee", "Dee", { terminatedAt: "2026-12-04T00:00:00Z", pastMemberships: [left] }),
      ],
    });
    wrap(
      <TestPortal start={{ page: "people" }}>
        {(place) =>
          place.page === "people" ? <PortalPeople orgId={place.orgId} group={place.group} /> : null
        }
      </TestPortal>,
    );
    const nav = await list();
    const table = () => screen.getByRole("table", { name: "People" });
    expect(await nav.findByRole("button", { name: /All organizations\s*1/ })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /Birch\s*0/ })).toBeInTheDocument();
    expect(table()).not.toHaveTextContent("Dee Example");
    const others = within(nav.getByRole("group", { name: "Other accounts" }));

    fireEvent.click(others.getByRole("button", { name: /Left an organization\s*1/ }));
    expect(table()).toHaveTextContent(/Ada Example.*Birch.*Admin.*Dec 3, 2026/);
    fireEvent.click(others.getByRole("button", { name: /Never joined\s*1/ }));
    expect(table()).toHaveTextContent(/Invited to.*Ben Example.*Cedar/);
    fireEvent.click(others.getByRole("button", { name: /Former DubGrid team\s*1/ }));
    expect(table()).toHaveTextContent("Cal Example");
    fireEvent.click(others.getByRole("button", { name: /Terminated\s*1/ }));
    expect(table()).toHaveTextContent(/Dee Example.*Birch/);
  });
});
