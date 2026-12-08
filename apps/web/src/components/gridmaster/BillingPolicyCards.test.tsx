import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveBillingPolicy } from "@dubgrid/domain";
import type { ReactNode } from "react";
import type { GridmasterBillingOrgSummary } from "@/types";

const fetchPolicy = vi.fn();
const updatePolicy = vi.fn();

vi.mock("@/features/gridmaster/client", () => ({
  fetchGridmasterBillingPolicy: () => fetchPolicy(),
  updateGridmasterBillingPolicy: (input: unknown) => updatePolicy(input),
}));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({
    run: async (action: (accessToken: string) => Promise<unknown>) => {
      await action("access-token");
      return true;
    },
    dialog: null,
  }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import {
  OrganizationBillingPolicyCard,
  PlatformBillingPolicyCard,
  PlatformBillingSwitchCard,
} from "./BillingPolicyCards";

function wrap(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

const platform = {
  trialDays: 14,
  trialGraceDays: 3,
  trialReminderDays: 7,
  paymentGraceDays: 14,
  updatedAt: "2026-10-13T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  fetchPolicy.mockResolvedValue({ platform });
  updatePolicy.mockResolvedValue({});
});

describe("PlatformBillingPolicyCard", () => {
  it("edits the platform defaults against the version it read", async () => {
    const user = userEvent.setup();
    wrap(<PlatformBillingPolicyCard />);

    expect(await screen.findAllByText("14 days")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Edit the platform billing defaults?",
    });
    const grace = within(dialog).getByLabelText("Grace after the trial");
    await user.clear(grace);
    await user.type(grace, "5");
    await user.click(within(dialog).getByRole("button", { name: "Save policy" }));

    await waitFor(() =>
      expect(updatePolicy).toHaveBeenCalledWith({
        scope: "platform",
        values: { trialDays: 14, trialGraceDays: 5, trialReminderDays: 7, paymentGraceDays: 14 },
        expectedUpdatedAt: platform.updatedAt,
      }),
    );
  });
});

describe("OrganizationBillingPolicyCard", () => {
  const org = {
    orgId: "11111111-1111-4111-8111-111111111111",
    orgName: "Acme Health",
    policy: resolveBillingPolicy(platform, { trialGraceDays: 10 }),
  } as GridmasterBillingOrgSummary;

  it("labels each value with where it comes from", () => {
    wrap(<OrganizationBillingPolicyCard org={org} />);

    expect(screen.getByText("10 days")).toBeInTheDocument();
    expect(screen.getAllByText("Platform default")).toHaveLength(3);
    expect(screen.getByText("Organization override")).toBeInTheDocument();
  });

  it("sends only the changes: a new override and a cleared one", async () => {
    const user = userEvent.setup();
    wrap(<OrganizationBillingPolicyCard org={org} />);

    await user.click(screen.getByRole("button", { name: "Edit overrides" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: /^Override .*'s billing policy\?$/,
    });
    await user.click(
      within(dialog).getByRole("switch", { name: "Override Grace after the trial" }),
    );
    await user.click(within(dialog).getByRole("switch", { name: "Override Trial length" }));
    const trial = within(dialog).getByLabelText("Trial length for Acme Health");
    await user.clear(trial);
    await user.type(trial, "30");
    await user.click(within(dialog).getByRole("button", { name: "Save overrides" }));

    await waitFor(() =>
      expect(updatePolicy).toHaveBeenCalledWith({
        scope: "organization",
        orgId: org.orgId,
        overrides: { trialDays: 30, trialGraceDays: null },
      }),
    );
  });
});

describe("PlatformBillingSwitchCard", () => {
  beforeEach(() => {
    fetchPolicy.mockReset();
    updatePolicy.mockReset();
    updatePolicy.mockResolvedValue({});
  });

  it("turns billing off with a required reason", async () => {
    fetchPolicy.mockResolvedValue({ platform: { ...platform, billingOffSince: null } });
    wrap(<PlatformBillingSwitchCard />);

    expect(await screen.findByText(/Billing is on/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Turn billing off" }));
    const dialog = await screen.findByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "Turn billing off" });
    expect(confirm).toBeDisabled();

    await userEvent.type(within(dialog).getByLabelText(/Reason/), "Not charging yet");
    await userEvent.click(confirm);

    await waitFor(() =>
      expect(updatePolicy).toHaveBeenCalledWith({
        scope: "billing",
        off: true,
        reason: "Not charging yet",
      }),
    );
  });

  it("says since when billing has been off and offers to turn it back on", async () => {
    fetchPolicy.mockResolvedValue({
      platform: { ...platform, billingOffSince: "2026-12-01T12:00:00.000Z" },
    });
    wrap(<PlatformBillingSwitchCard />);

    expect(
      await screen.findByText(/Billing has been off since December 1, 2026/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn billing on" })).toBeInTheDocument();
  });
});
