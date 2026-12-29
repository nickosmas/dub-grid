import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  fetchLegalHolds: vi.fn(),
  startLegalHold: vi.fn(),
  endLegalHold: vi.fn(),
  downloadHoldRecords: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);
vi.mock("@/features/account/client", () => ({ requireCredentialAssurance: vi.fn() }));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({
    dialog: null,
    run: async (action: (token: string) => Promise<unknown>) => (await action("token"), true),
  }),
}));

import { LegalHoldCard } from "./LegalHoldCard";

const hold = (more: object = {}) => ({
  id: "h-1",
  userId: "u-1",
  orgId: null,
  name: "Ash Asker",
  reason: "Case 12",
  startedAt: "2026-12-01T12:00:00Z",
  startedBy: "Olive Owner",
  endedAt: null,
  endedBy: null,
  ...more,
});

function draw(holds: object[]) {
  client.fetchLegalHolds.mockResolvedValue({ holds });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <LegalHoldCard about={{ userId: "u-1" }} name="Ash Asker" />
    </QueryClientProvider>,
  );
}

describe("a legal hold", () => {
  beforeEach(() => vi.clearAllMocks());

  it("starts only with a reason", async () => {
    client.startLegalHold.mockResolvedValue({});
    draw([]);
    fireEvent.click(await screen.findByRole("button", { name: "Start legal hold" }));
    const dialog = await screen.findByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "Start legal hold" });
    expect(confirm).toHaveProperty("disabled", true);
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: " Case 12 " } });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(client.startLegalHold).toHaveBeenCalledWith({ userId: "u-1" }, "Case 12", "token"),
    );
  });

  it("ends the open one after asking, and offers no second", async () => {
    client.endLegalHold.mockResolvedValue({});
    draw([hold()]);
    fireEvent.click(await screen.findByRole("button", { name: "End legal hold" }));
    expect(screen.queryByRole("button", { name: "Start legal hold" })).toBeNull();
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "End legal hold" }));
    await waitFor(() => expect(client.endLegalHold).toHaveBeenCalledWith("h-1", "token"));
  });

  it("keeps ended ones listed and lets another start", async () => {
    draw([hold({ endedAt: "2026-12-20T12:00:00Z", endedBy: "Olive Owner" })]);
    expect(await screen.findByText(/Ended .* by Olive Owner/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start legal hold" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "End legal hold" })).toBeNull();
  });

  it("downloads the open one's records, and offers none for an ended one", async () => {
    client.downloadHoldRecords.mockResolvedValue(new Blob(["zip"]));
    URL.createObjectURL = vi.fn(() => "blob:records");
    URL.revokeObjectURL = vi.fn();
    draw([hold(), hold({ id: "h-0", endedAt: "2026-12-20T12:00:00Z" })]);
    const buttons = await screen.findAllByRole("button", { name: "Download records" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    await waitFor(() => expect(client.downloadHoldRecords).toHaveBeenCalledWith("h-1", "token"));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
  });
});
