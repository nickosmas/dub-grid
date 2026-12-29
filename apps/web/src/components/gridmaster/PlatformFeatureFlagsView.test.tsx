import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLATFORM_SWITCHES } from "@/features/gridmaster/platform-switches";

const client = vi.hoisted(() => ({
  fetchPlatformFeatureFlags: vi.fn(),
  fetchPlatformJobs: vi.fn(),
  fetchPlatformJobRuns: vi.fn(),
  updatePlatformFeatureFlag: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => client);
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({
    run: async (action: (accessToken: string) => Promise<unknown>) => {
      await action("fresh-token");
      return true;
    },
    dialog: null,
  }),
}));
vi.mock("./portal/PlatformHealth", () => ({ PlatformHealth: () => null }));
vi.mock("./portal/navigation", () => ({ usePortal: () => ({ can: () => true }) }));

import PlatformFeatureFlagsView from "./PlatformFeatureFlagsView";

const run = (job: string, outcome: string, extra: object = {}) => ({
  id: 1,
  job,
  startedAt: "2026-12-28T10:05:00Z",
  finishedAt: "2026-12-28T10:05:02Z",
  outcome,
  counts: {},
  problem: null,
  ...extra,
});

const row = (key: string, enabled: boolean) => ({
  key,
  enabled,
  description: "",
  updatedBy: null,
  updatedAt: "2026-12-01T00:00:00Z",
});

describe("PlatformFeatureFlagsView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.fetchPlatformFeatureFlags.mockResolvedValue({ flags: [row("mobile_api", true)] });
    client.fetchPlatformJobs.mockResolvedValue({
      jobs: [
        { key: "return-from-away", latest: run("return-from-away", "missed") },
        { key: "push-receipts", latest: run("push-receipts", "worked") },
        { key: "trial-expiry", latest: null },
      ],
    });
    client.fetchPlatformJobRuns.mockResolvedValue({
      runs: [run("push-receipts", "worked", { counts: { read: 12, disabled: 0 } })],
    });
    client.updatePlatformFeatureFlag.mockResolvedValue(row("mobile_api", false));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PlatformFeatureFlagsView />
      </QueryClientProvider>,
    );
  });

  it("lists every switch, one with no row yet as on, and none to add", async () => {
    const switches = await screen.findAllByRole("switch");
    expect(switches).toHaveLength(PLATFORM_SWITCHES.length);
    expect(screen.getByRole("switch", { name: /^Reports/ })).toBeChecked();
    expect(screen.queryByRole("button", { name: /add/i })).toBeNull();
  });

  it("shows the exact words people will read before turning a feature off", async () => {
    fireEvent.click(await screen.findByRole("switch", { name: /^Mobile App/ }));
    const told = screen.getByRole("region", { name: "Everyone in the phone app will see" });
    expect(within(told).getByText(/The app is unavailable right now/)).toBeInTheDocument();
    expect(client.updatePlatformFeatureFlag).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Turn it off" }));
    await waitFor(() =>
      expect(client.updatePlatformFeatureFlag).toHaveBeenCalledWith(
        { key: "mobile_api", enabled: false, expectedUpdatedAt: "2026-12-01T00:00:00Z" },
        "fresh-token",
      ),
    );
  });

  it("shows automatic deletion as off, and says what turning it on does", async () => {
    const control = await screen.findByRole("switch", { name: /^Unused Account Deletion/ });
    expect(control).not.toBeChecked();
    fireEvent.click(control);
    expect(screen.getByText(/up to 20 a day\. This can't be undone\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Turn it on" }));
    await waitFor(() =>
      expect(client.updatePlatformFeatureFlag).toHaveBeenCalledWith(
        { key: "cron_unused_accounts", enabled: true, expectedUpdatedAt: null },
        "fresh-token",
      ),
    );
  });

  it("says how each job's last run went, and opens its runs", async () => {
    const jobs = within(await screen.findByRole("table", { name: "Jobs" }));
    const line = (name: RegExp) => jobs.getByRole("button", { name }).closest("tr")!;
    await waitFor(() => expect(line(/Planned Status Changes/)).toHaveTextContent("Didn't run"));
    expect(line(/Trial Expiry Reminders/)).toHaveTextContent("None recorded yet");

    fireEvent.click(jobs.getByRole("button", { name: /Phone Alert Delivery Check/ }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("Read: 12")).toBeInTheDocument();
  });
});
