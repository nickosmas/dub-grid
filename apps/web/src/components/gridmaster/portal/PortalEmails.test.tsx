import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  fetchGridmasterEmails: vi.fn(),
  fetchOrganizationCounts: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);
vi.mock("./usePortalData", () => ({
  useOrganizationNames: () => ({ data: [{ id: "org-1", name: "Calm Haven" }], isLoading: false }),
}));
vi.mock("@/components/gridmaster/person/PersonInvitationActions", () => ({
  InvitationActions: ({ invitation }: { invitation: { email: string } }) => (
    <button>Resend to {invitation.email}</button>
  ),
}));
const switchTo = vi.fn();
vi.mock("./navigation", () => ({ usePortal: () => ({ switchTo }) }));

import PortalEmails from "./PortalEmails";

const email = {
  id: 1,
  recipient: "ana@example.com",
  subject: "You're invited to join Calm Haven on DubGrid",
  orgId: "org-1",
  orgName: "Calm Haven",
  status: "bounced",
  statusAt: "2026-12-28T10:00:05Z",
  sentAt: "2026-12-28T10:00:00Z",
  problem: "550 No such mailbox",
  invitation: { id: "inv-1", orgId: "org-1", email: "ana@example.com", version: "v1" },
};
const show = (place: object = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PortalEmails place={{ page: "emails", ...place }} />
    </QueryClientProvider>,
  );

describe("Email", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.fetchOrganizationCounts.mockResolvedValue({ total: 1, byOrganization: { "org-1": 1 } });
    client.fetchGridmasterEmails.mockResolvedValue({
      emails: [
        email,
        {
          ...email,
          id: 2,
          recipient: "bo@example.com",
          status: "delivered",
          problem: null,
          invitation: null,
        },
      ],
      hasNext: false,
      connected: true,
    });
  });

  it("says what became of an email, and sends its open invitation again", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: /ana@example.com/ }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("550 No such mailbox")).toBeInTheDocument();
    expect(dialog.getByText(/The receiving server refused it/)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Resend to ana@example.com" })).toBeInTheDocument();
  });

  it("offers no Resend where there is no invitation to send", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: /bo@example.com/ }));
    expect(
      within(await screen.findByRole("dialog")).queryByRole("button", { name: /Resend/ }),
    ).toBeNull();
  });

  it("says so while Resend doesn't report back", async () => {
    client.fetchGridmasterEmails.mockResolvedValue({
      emails: [],
      hasNext: false,
      connected: false,
    });
    show();
    expect(await screen.findByText(/Delivery results aren't connected/)).toBeInTheDocument();
  });

  it("asks for the emails its address names, and counts them the same way", async () => {
    show({ view: "not-delivered", orgId: "org-1" });
    await waitFor(() =>
      expect(client.fetchGridmasterEmails).toHaveBeenCalledWith(
        expect.objectContaining({ orgId: "org-1", result: "not-delivered", page: 0 }),
      ),
    );
    expect(client.fetchOrganizationCounts).toHaveBeenCalledWith(
      expect.objectContaining({ of: "emails", result: "not-delivered" }),
    );
  });
});
