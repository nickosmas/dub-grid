import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TestPortal } from "../portal/portal-test-utils";

const client = vi.hoisted(() => ({
  fetchDataRequests: vi.fn(),
  recordDataRequest: vi.fn(),
  closeDataRequest: vi.fn(),
  downloadDataCopy: vi.fn(),
  erasePersonData: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);
vi.mock("@/features/account/client", () => ({ requireCredentialAssurance: vi.fn() }));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({
    dialog: null,
    run: async (action: (token: string) => Promise<unknown>) => (await action("token"), true),
  }),
}));

import { PersonDataRequests } from "./PersonDataRequests";

const request = (kind: "copy" | "erase", more: object = {}) => ({
  id: `${kind}-1`,
  kind,
  userId: "u-1",
  name: "Ash Asker",
  email: "ash@example.com",
  requestedOn: "2026-12-01",
  dueOn: "2026-12-31",
  openedBy: "gm-1",
  copiedAt: null,
  status: "open",
  closedAt: null,
  closedBy: null,
  note: null,
  ...more,
});

const go = vi.fn();
function draw(requests: object[], erased = false) {
  client.fetchDataRequests.mockResolvedValue({ requests });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal start={{ page: "people" }} go={go}>
        {() => (
          <PersonDataRequests userId="u-1" name="Ash Asker" erased={erased} onChanged={vi.fn()} />
        )}
      </TestPortal>
    </QueryClientProvider>,
  );
}

describe("a person's data requests", () => {
  beforeEach(() => vi.clearAllMocks());

  it("records what they asked for", async () => {
    client.recordDataRequest.mockResolvedValue({});
    draw([]);
    fireEvent.click(await screen.findByRole("button", { name: "Record request" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Deletion" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Record request" }));
    await waitFor(() =>
      expect(client.recordDataRequest).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "erase", userId: "u-1" }),
        "token",
      ),
    );
  });

  it("offers Mark as sent only once the copy was downloaded", async () => {
    draw([request("copy")]);
    await screen.findByRole("button", { name: "Download copy" });
    expect(screen.queryByRole("button", { name: "Mark as sent" })).toBeNull();
  });

  it("deletes their data only after confirming, then leaves the page", async () => {
    client.erasePersonData.mockResolvedValue({ success: true });
    draw([request("erase")]);
    fireEvent.click(await screen.findByRole("button", { name: "Delete data" }));
    expect(client.erasePersonData).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete data" }));
    await waitFor(() => expect(go).toHaveBeenCalledWith({ page: "people" }));
    expect(client.erasePersonData).toHaveBeenCalledWith("erase-1", "token");
  });

  it("needs a reason to turn one down", async () => {
    draw([request("erase")]);
    fireEvent.click(await screen.findByRole("button", { name: "Turn down" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByRole("button", { name: "Turn down" })).toBeDisabled();
  });

  it("offers nothing to record once their data is erased", async () => {
    draw([], true);
    await screen.findByText(/haven't asked/);
    expect(screen.queryByRole("button", { name: "Record request" })).toBeNull();
  });
});
