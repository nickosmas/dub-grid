import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformAccess } from "@dubgrid/authz";
import type { PlatformTeamMember } from "@/features/gridmaster/team";
import { TestPortal } from "./portal-test-utils";
import { SuccessionBanner, SuccessionCard } from "./Succession";

const client = vi.hoisted(() => ({
  fetchPlatformSuccession: vi.fn(),
  changePlatformSuccession: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({
    run: async (action: (token: string) => Promise<unknown>) => {
      await action("fresh");
      return true;
    },
    dialog: null,
  }),
}));
vi.mock("@/features/account/client", () => ({ requireCredentialAssurance: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const person = (id: string, access: PlatformAccess, firstName: string) =>
  ({ id, access, firstName, lastName: "Example", deactivatedAt: null }) as PlatformTeamMember;
const members = [person("ada", ["owner"], "Ada"), person("sam", ["administrator"], "Sam")];
const waiting = (days: number) => ({
  successorId: "sam",
  requestedAt: "2026-01-01T00:00:00Z",
  availableAt: new Date(Date.now() + days * 86_400_000).toISOString(),
});

function show(role: "owner" | "administrator", succession: unknown, list = members) {
  client.fetchPlatformSuccession.mockResolvedValue({ succession });
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal role={role} start={{ page: "team" }}>
        {() => (
          <>
            <SuccessionBanner members={list} />
            <SuccessionCard members={list} />
          </>
        )}
      </TestPortal>
    </QueryClientProvider>,
  );
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const answer = (name: string) =>
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name }));

describe("the successor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.changePlatformSuccession.mockResolvedValue({ success: true });
  });

  it("warns an Owner that there is none", async () => {
    show("owner", null);
    expect(await screen.findByText(/nobody can take over/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose a successor" })).toBeInTheDocument();
  });

  it("asks for an Administrator first", async () => {
    show("owner", null, [members[0]!]);
    expect(await screen.findByText(/Add an Administrator first/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("lets an Owner refuse a request, shown on Home too", async () => {
    show("owner", waiting(3));
    expect(await screen.findByText(/^Sam Example asked to become an Owner/)).toBeInTheDocument();
    expect(screen.getByText(/^They asked to become an Owner/)).toBeInTheDocument();
    press("Refuse");
    answer("Refuse");
    await waitFor(() =>
      expect(client.changePlatformSuccession).toHaveBeenCalledWith({ action: "refuse" }, "fresh"),
    );
  });

  it("lets the successor ask, then wait", async () => {
    const { unmount } = show("administrator", {
      successorId: "sam",
      requestedAt: null,
      availableAt: null,
    });
    await screen.findByText("You are the successor");
    press("Ask to become an Owner");
    answer("Ask to become an Owner");
    await waitFor(() =>
      expect(client.changePlatformSuccession).toHaveBeenCalledWith({ action: "request" }, "fresh"),
    );
    unmount();
    show("administrator", waiting(3));
    await screen.findByText(/unless an Owner refuses/);
    expect(screen.queryByRole("button", { name: "Become an Owner" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Withdraw request" })).toBeInTheDocument();
  });

  it("offers to take over once the seven days pass", async () => {
    show("administrator", waiting(-1));
    expect(await screen.findByRole("button", { name: "Become an Owner" })).toBeInTheDocument();
  });

  it("shows another Administrator nothing", async () => {
    show("administrator", null);
    await waitFor(() => expect(client.fetchPlatformSuccession).toHaveBeenCalled());
    expect(screen.queryByText(/successor/i)).not.toBeInTheDocument();
  });
});
