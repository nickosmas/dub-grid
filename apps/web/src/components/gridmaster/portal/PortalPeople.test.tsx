import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformTeamRole } from "@dubgrid/authz";
import type { PeopleGroup } from "./navigation";
import { TestPortal } from "./portal-test-utils";

const client = vi.hoisted(() => ({
  fetchGridmasterUsers: vi.fn(),
  fetchDeletedAccounts: vi.fn(),
  searchGridmasterStaff: vi.fn(),
  fetchPortalOrganizationNames: vi.fn(),
  deleteUnusedAccounts: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);
vi.mock("./usePortalData", () => ({ useOrganizationNames: () => ({ data: [] }) }));
vi.mock("./useTeamAction", () => ({
  useTeamAction: () => ({
    busy: false,
    stepUpDialog: null,
    run: async (action: (token: string) => Promise<unknown>) => {
      await action("token");
      return true;
    },
  }),
}));

import PortalPeople from "./PortalPeople";

const LEFT = "11111111-1111-4111-8111-111111111111";
const GONE = "22222222-2222-4222-8222-222222222222";

function draw(group: PeopleGroup, role: PlatformTeamRole = "owner") {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal role={role} start={{ page: "people" }}>
        {() => <PortalPeople group={group} />}
      </TestPortal>
    </QueryClientProvider>,
  );
}

describe("Accounts nobody can use", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const place = { orgRole: "user", leftAt: "2026-10-01T00:00:00Z" };
    client.fetchGridmasterUsers.mockResolvedValue({
      users: [
        {
          id: LEFT,
          email: "lee@example.com",
          firstName: "Lee",
          lastName: "Leaver",
          platformRole: "none",
          lastSignInAt: null,
          pastMemberships: [
            { ...place, orgId: "a", orgName: "Harbor House" },
            { ...place, orgId: "b", orgName: "Maple Court" },
          ],
          unused: { kind: "left", dueOn: "2099-01-01T00:00:00Z" },
        },
      ],
    });
    client.fetchDeletedAccounts.mockResolvedValue({
      accounts: [
        {
          userId: GONE,
          email: "gia@example.com",
          firstName: "Gia",
          lastName: "Gone",
          organizations: [{ orgId: "a", orgName: "Harbor House", orgRole: "user" }],
          teamRoles: [],
          deletedAt: "2026-12-01T12:00:00Z",
          reason: "Left in March",
        },
      ],
    });
    client.deleteUnusedAccounts.mockResolvedValue({ deleted: [LEFT], inUse: [], failed: [] });
  });

  it("are deleted once picked and given a reason, one account for several rows", async () => {
    draw("left");
    const [first] = await screen.findAllByRole("checkbox", { name: "Select Lee Leaver" });
    fireEvent.click(first!);
    fireEvent.click(screen.getByRole("button", { name: "Delete 1 account" }));

    const dialog = await screen.findByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "Delete 1 account" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: " Old " } });
    fireEvent.click(confirm);

    await vi.waitFor(() =>
      expect(client.deleteUnusedAccounts).toHaveBeenCalledExactlyOnceWith([LEFT], "Old", "token"),
    );
  });

  it("can't be picked by a role that may not delete them", async () => {
    draw("left", "support");
    expect((await screen.findAllByText("Lee Leaver")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("stay listed after they are deleted, with where they were and why they went", async () => {
    draw("deleted");
    const row = (await screen.findByText("Gia Gone")).closest("tr")!;
    expect(row).toHaveTextContent("Harbor House");
    expect(row).toHaveTextContent("Left in March");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
