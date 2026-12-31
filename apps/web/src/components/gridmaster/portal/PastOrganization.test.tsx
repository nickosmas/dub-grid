import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TestPortal } from "./portal-test-utils";

const client = vi.hoisted(() => ({
  fetchDeletedOrganizations: vi.fn(),
  fetchDeletedOrganization: vi.fn(),
  fetchGridmasterOrgHealth: vi.fn(),
  fetchGridmasterBilling: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);
vi.mock("./usePortalData", () => ({
  usePortalOrganizations: () => ({
    data: [{ id: "live", name: "Cedar", slug: "cedar", state: "active" }],
    error: null,
    isLoading: false,
  }),
}));

import PastOrganization from "./PastOrganization";
import PortalOrganizations from "./PortalOrganizations";

const PAST = {
  id: "past",
  name: "Birch House",
  slug: "birch",
  joinedAt: "2026-01-05T12:00:00Z",
  leftAt: "2026-06-10T12:00:00Z",
  deletedAt: "2026-09-10T12:00:00Z",
};

function draw(children: ReactNode) {
  const go = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal start={{ page: "organizations" }} go={go}>
        {() => children}
      </TestPortal>
    </QueryClientProvider>,
  );
  return go;
}

beforeEach(() => {
  client.fetchDeletedOrganizations.mockResolvedValue({ organizations: [PAST] });
  client.fetchGridmasterOrgHealth.mockResolvedValue({ organizations: [] });
  client.fetchGridmasterBilling.mockResolvedValue({ organizations: [] });
});

describe("Past organizations", () => {
  it("keeps them out of the current list", async () => {
    draw(<PortalOrganizations />);
    expect(await screen.findByRole("button", { name: /Cedar/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Birch House/ })).not.toBeInTheDocument();
  });

  it("lists them alone and opens what was kept", async () => {
    const go = draw(<PortalOrganizations view="past" />);
    fireEvent.click(await screen.findByRole("button", { name: /Birch House/ }));
    expect(screen.queryByRole("button", { name: /Cedar/ })).not.toBeInTheDocument();
    expect(go).toHaveBeenCalledWith({ page: "past-organization", orgId: "past" });
  });

  it("draws only the parts the server sent", async () => {
    client.fetchDeletedOrganization.mockResolvedValue({
      organization: {
        ...PAST,
        staffCount: 12,
        superAdmins: [{ userId: "u1", name: "Ada Example", joinedAt: PAST.joinedAt, leftAt: null }],
        billing: null,
        seatHistory: null,
        invoices: null,
        notes: [
          {
            id: "n1",
            body: "Called about renewal",
            createdAt: PAST.joinedAt,
            dueOn: null,
            doneAt: null,
          },
        ],
        visits: null,
      },
    });
    draw(<PastOrganization orgId="past" />);
    expect(await screen.findByText("Ada Example")).toBeInTheDocument();
    expect(screen.getByText("Called about renewal")).toBeInTheDocument();
    expect(screen.queryByText("Payments")).not.toBeInTheDocument();
    expect(screen.queryByText("DubGrid team visits")).not.toBeInTheDocument();
  });
});
