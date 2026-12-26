import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PlatformTeamRole } from "@dubgrid/authz";
import { resolveBillingPolicy } from "@dubgrid/domain";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GridmasterBillingOrgSummary } from "@/types";
import { TestPortal } from "../portal/portal-test-utils";
import { BillingTab } from "./BillingTab";

const fetchGridmasterOrgBilling = vi.fn();
const syncGridmasterBilling = vi.fn();
const updateGridmasterSubscription = vi.fn();

vi.mock("@/features/gridmaster/client", () => ({
  fetchGridmasterOrgBilling: (orgId: string) => fetchGridmasterOrgBilling(orgId),
  syncGridmasterBilling: (orgId: string) => syncGridmasterBilling(orgId),
  updateGridmasterSubscription: (input: unknown) => updateGridmasterSubscription(input),
  updateGridmasterBillingPolicy: vi.fn(),
  fetchGridmasterOrgSeatHistory: async () => ({ seats: [] }),
}));
// The identity check needs a real browser session; run the action as if
// the server accepted the current one.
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

const ORG = "11111111-1111-4111-8111-111111111111";
const DAY = 86_400_000;

const billed: GridmasterBillingOrgSummary = {
  orgId: ORG,
  orgName: "Acme Health",
  orgSlug: "acme",
  status: "trialing",
  stripeCustomerId: "cus_123",
  stripeSubscriptionId: "sub_123",
  trialStartedAt: "2026-05-18T00:00:00.000Z",
  trialEndsAt: "2026-06-01T00:00:00.000Z",
  currentPeriodEnd: "2026-06-15T00:00:00.000Z",
  cancelAt: null,
  canceledAt: null,
  seats: 5,
  appUsers: 4,
  employeeCount: 20,
  seatDelta: 1,
  updatedAt: "2026-05-01T00:00:00.000Z",
  policy: resolveBillingPolicy(null, null),
  suspendedAt: null,
  billingHold: null,
  paymentGraceStartedAt: null,
};
const localTrial = (trialEndsAt: number): GridmasterBillingOrgSummary => ({
  ...billed,
  stripeCustomerId: null,
  stripeSubscriptionId: null,
  trialEndsAt: new Date(trialEndsAt).toISOString(),
});

function renderTab(
  organization: GridmasterBillingOrgSummary = billed,
  { role = "billing", mode = null }: { role?: PlatformTeamRole; mode?: "test" | null } = {},
) {
  fetchGridmasterOrgBilling.mockResolvedValue({ organization, stripeMode: mode });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal role={role} start={{ page: "organization", orgId: ORG, tab: "billing" }}>
        {() => <BillingTab orgId={ORG} />}
      </TestPortal>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const click = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(await screen.findByRole("button", { name }));

describe("an organization's billing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    syncGridmasterBilling.mockResolvedValue({ success: true });
    updateGridmasterSubscription.mockResolvedValue({ success: true });
  });

  it("syncs with Stripe after confirmation", async () => {
    const user = renderTab();
    await click(user, "Sync with Stripe");
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: /^Sync/ }),
    );
    await waitFor(() => expect(syncGridmasterBilling).toHaveBeenCalledWith(ORG));
  });

  it("shows a trial that has not started as pending", async () => {
    renderTab({ ...billed, trialEndsAt: null, trialStartedAt: null });
    expect(await screen.findByText("Trial pending")).toBeInTheDocument();
    expect(screen.getByText("Not started")).toBeInTheDocument();
  });

  it("links Stripe pages in test mode on a test key", async () => {
    renderTab(billed, { mode: "test" });
    expect(await screen.findByRole("link", { name: "cus_123" })).toHaveAttribute(
      "href",
      "https://dashboard.stripe.com/test/customers/cus_123",
    );
  });

  it("offers only what can be done", async () => {
    renderTab(localTrial(Date.now() + 10 * DAY));
    expect(await screen.findByRole("button", { name: "End trial" })).toBeEnabled();
    for (const name of ["Sync with Stripe", "Match seats", "Cancel now", "Cancel at period end"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("leaves ending a Stripe-billed trial to Stripe, and says so", async () => {
    renderTab();
    expect(
      await screen.findByText("Stripe bills this trial. Cancel the subscription to end it."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "End trial" })).not.toBeInTheDocument();
  });

  it("sets the trial days left, and warns past a year", async () => {
    const user = renderTab();
    await click(user, "Change trial");
    const days = await screen.findByLabelText("Trial days left");
    const dialog = within(screen.getByRole("alertdialog", { name: /^Change .*'s trial\?$/ }));
    await user.clear(days);
    await user.type(days, "400");
    expect(dialog.getByText("That's more than a year of free access.")).toBeInTheDocument();
    await user.clear(days);
    await user.type(days, "21");
    await user.click(dialog.getByRole("button", { name: "Save trial" }));
    await waitFor(() =>
      expect(updateGridmasterSubscription).toHaveBeenCalledWith({
        orgId: ORG,
        action: "set_trial_days",
        trialDays: 21,
      }),
    );
  });

  it.each([
    [/Give the usual 3 days/, "End trial", "end_trial"],
    [/Lock now/, "Lock now", "expire_trial"],
  ])("ends a running trial: %s", async (choice, confirm, action) => {
    const user = renderTab(localTrial(Date.now() + 10 * DAY));
    await click(user, "End trial");
    const dialog = within(await screen.findByRole("alertdialog", { name: /^End .*'s trial\?$/ }));
    await user.click(dialog.getByRole("radio", { name: choice }));
    await user.click(dialog.getByRole("button", { name: confirm }));
    await waitFor(() =>
      expect(updateGridmasterSubscription).toHaveBeenCalledWith({ orgId: ORG, action }),
    );
  });

  it("offers only locking once the trial is in its grace period", async () => {
    const user = renderTab(localTrial(Date.now() - DAY));
    await click(user, "End trial");
    const dialog = within(await screen.findByRole("alertdialog", { name: /^End .*'s trial\?$/ }));
    expect(dialog.getByRole("radio", { name: /Give the usual 3 days/ })).toBeDisabled();
    expect(dialog.getByRole("radio", { name: /Lock now/ })).toBeChecked();
    expect(
      dialog.getByText("The trial has already ended, so it can only be locked now."),
    ).toBeInTheDocument();
  });

  it.each([
    ["Cancel now", /^Cancel Billing$/, "cancel"],
    ["Cancel at period end", /^Cancel at period end$/, "cancel_at_period_end"],
    ["Match seats", /./, "sync_seats"],
  ])("%s runs only after confirmation", async (button, confirm, action) => {
    const user = renderTab();
    await click(user, button);
    expect(updateGridmasterSubscription).not.toHaveBeenCalled();
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getAllByRole("button", { name: confirm }).at(-1)!);
    await waitFor(() =>
      expect(updateGridmasterSubscription).toHaveBeenCalledWith({ orgId: ORG, action }),
    );
  });

  it("overrides the status with a reason", async () => {
    const user = renderTab();
    await click(user, "Override status");
    await user.click(screen.getByRole("button", { name: "Billing status for Acme Health" }));
    await user.click(await screen.findByRole("option", { name: "Active" }));
    await click(user, "Continue");
    const dialog = within(
      await screen.findByRole("alertdialog", { name: /^Set .*'s billing status to .*\?$/ }),
    );
    expect(
      dialog.getByText("Stripe's next update for this subscription replaces this override."),
    ).toBeInTheDocument();
    const confirm = dialog.getByRole("button", { name: "Override status" });
    expect(confirm).toBeDisabled();
    await user.type(dialog.getByLabelText(/Reason/), "Comped for the pilot");
    await user.click(confirm);
    await waitFor(() =>
      expect(updateGridmasterSubscription).toHaveBeenCalledWith({
        orgId: ORG,
        action: "override_status",
        status: "active",
        reason: "Comped for the pilot",
      }),
    );
  });
});
