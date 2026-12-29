import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TestPortal } from "./portal-test-utils";

const client = vi.hoisted(() => ({
  fetchMessages: vi.fn(),
  sendMessage: vi.fn(),
  stopMessage: vi.fn(),
  fetchOrganizationNames: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);
vi.mock("./useTeamAction", () => ({
  useTeamAction: () => ({
    busy: false,
    stepUpDialog: null,
    run: async (action: (token: string) => Promise<unknown>) => (await action("token"), true),
  }),
}));
// Any day will do: the calendar has tests of its own.
vi.mock("@/components/ui/calendar-date-picker", () => ({
  default: ({ onChange }: { onChange: (day: string) => void }) => (
    <button onClick={() => onChange("2099-01-05")}>Pick a day</button>
  ),
}));

import { endOfDay } from "./MessageComposer";
import PortalMessages from "./PortalMessages";

const message = {
  id: "m-1",
  body: "Offline Sunday at 2:00 AM.",
  audience: "managers",
  organizations: [
    { id: "org-1", name: "Harbor House" },
    { id: "org-2", name: "Willow Court" },
  ],
  sentBy: { id: "u-2", name: "Olive Owner" },
  sentAt: "2026-12-20T18:00:00Z",
  endsAt: "2099-01-01T00:00:00Z",
  stoppedAt: null,
};

describe("Messages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.fetchMessages.mockResolvedValue({ messages: [message] });
    client.fetchOrganizationNames.mockResolvedValue({ organizations: message.organizations });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TestPortal start={{ page: "messages" }}>{() => <PortalMessages />}</TestPortal>
      </QueryClientProvider>,
    );
  });

  it("sends to chosen organizations only once each part is filled in", async () => {
    fireEvent.click(screen.getByRole("button", { name: "New message" }));
    const dialog = within(await screen.findByRole("dialog"));
    const send = dialog.getByRole("button", { name: "Send message" });
    fireEvent.change(dialog.getByLabelText("Message"), { target: { value: " Hello " } });
    fireEvent.click(dialog.getByRole("button", { name: "Pick a day" }));
    expect(send).toBeEnabled();
    fireEvent.click(dialog.getByRole("button", { name: "Chosen organizations" }));
    expect(send).toBeDisabled();
    fireEvent.click(await dialog.findByLabelText("Willow Court"));
    fireEvent.click(send);
    await waitFor(() =>
      expect(client.sendMessage).toHaveBeenCalledWith(
        { body: "Hello", audience: "everyone", orgIds: ["org-2"], endsAt: endOfDay("2099-01-05") },
        "token",
      ),
    );
  });

  it("opens one with everywhere it went, and stops it after asking", async () => {
    expect(await screen.findByText("2 organizations")).toBeInTheDocument();
    fireEvent.click(screen.getByText(message.body));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Harbor House, Willow Court")).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Stop showing it" }));
    expect(client.stopMessage).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Stop showing it" }));
    await waitFor(() => expect(client.stopMessage).toHaveBeenCalledWith("m-1", "token"));
  });
});
