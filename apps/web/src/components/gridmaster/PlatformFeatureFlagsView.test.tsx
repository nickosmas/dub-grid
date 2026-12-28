import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLATFORM_SWITCHES } from "@/features/gridmaster/platform-switches";

const client = vi.hoisted(() => ({
  fetchPlatformFeatureFlags: vi.fn(),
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
});
