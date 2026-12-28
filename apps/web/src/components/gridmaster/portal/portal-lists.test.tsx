import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformTeamRole } from "@dubgrid/authz";
import { TestPortal } from "./portal-test-utils";

const client = vi.hoisted(() => ({
  fetchGridmasterBilling: vi.fn(),
  fetchGridmasterBillingHistory: vi.fn(),
  fetchGridmasterSecurity: vi.fn(),
  fetchGridmasterSessions: vi.fn(),
  fetchGridmasterImpersonationHistory: vi.fn(),
  fetchOrganizationViewHistory: vi.fn(),
}));
const confirm = vi.hoisted(() => vi.fn());
vi.mock("@/features/gridmaster/client", () => client);
vi.mock("@/components/gridmaster/useGridmasterBillingActions", () => ({
  useGridmasterBillingActions: () => ({ busyOrgId: null, confirm, dialogs: null }),
}));
vi.mock("@/components/gridmaster/BillingPolicyCards", () => ({
  PlatformBillingPolicyCard: () => null,
  PlatformBillingSwitchCard: () => null,
}));

import GridmasterSecurityView from "../GridmasterSecurityView";
import ImpersonationHistory from "../ImpersonationHistory";
import PortalBilling from "./PortalBilling";

function draw(page: ReactNode, role: PlatformTeamRole = "owner") {
  const go = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal role={role} start={{ page: "home" }} go={go}>
        {() => page}
      </TestPortal>
    </QueryClientProvider>,
  );
  return { go };
}

const org = (orgId: string, orgName: string, more: object) => ({
  orgId,
  orgName,
  orgSlug: orgName.toLowerCase(),
  status: "active",
  stripeSubscriptionId: null,
  trialEndsAt: null,
  currentPeriodEnd: null,
  cancelAt: null,
  billingHold: null,
  seats: null,
  appUsers: 4,
  policy: { values: { trialGraceDays: 3, paymentGraceDays: 3 } },
  ...more,
});

describe("Billing accounts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const mismatched = org("a", "Birch", { stripeSubscriptionId: "sub_1", seats: 9 });
    client.fetchGridmasterBilling.mockResolvedValue({
      organizations: [mismatched, org("b", "Cedar", {})],
      trialEndingSoon: [],
      riskOrganizations: [mismatched],
      seatMismatches: [mismatched],
    });
  });

  it("counts as paying only an organization with a subscription", async () => {
    draw(<PortalBilling />);
    fireEvent.click(await screen.findByRole("button", { name: /^Paying/ }));
    expect(screen.getByRole("button", { name: /Birch/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cedar/ })).not.toBeInTheDocument();
  });

  it("keeps every problem an organization has, and offers the fix for its seats", async () => {
    draw(<PortalBilling />);
    const row = (await screen.findByRole("button", { name: /Birch/ })).closest("tr")!;
    expect(row).toHaveTextContent("9 seats in Stripe, 4 people in the app");
    fireEvent.click(within(row).getByRole("button", { name: "Match seats" }));
    expect(confirm).toHaveBeenCalledWith({
      kind: "sync_seats",
      org: expect.objectContaining({ orgId: "a" }),
    });
  });
});

describe("Sessions", () => {
  it("opens everything recorded about one", async () => {
    client.fetchGridmasterSecurity.mockResolvedValue({
      sessionSummary: { active24h: 1, stale30d: 0 },
      mobileDeviceSummary: { active: 0, disabled: 0 },
    });
    client.fetchGridmasterSessions.mockResolvedValue({
      sessions: [
        {
          id: "s1",
          userId: "u1",
          userName: "Ada Example",
          userEmail: "ada@example.com",
          org: { orgId: "o1", orgName: "Birch", orgSlug: "birch", orgRole: "admin" },
          supabaseSessionId: "auth-1",
          platform: "ios",
          appVersion: "1.0.4",
          deviceLabel: "iPhone",
          ipAddress: "203.0.113.9",
          lastActiveAt: "2026-12-27T10:00:00Z",
          createdAt: "2026-12-20T10:00:00Z",
          status: "active",
        },
      ],
      gridmasterSessions: [],
    });
    const { go } = draw(<GridmasterSecurityView />);
    fireEvent.click(await screen.findByRole("button", { name: /Ada Example/ }));
    const dialog = within(screen.getByRole("dialog", { name: "Ada Example" }));
    for (const fact of ["Birch, Admin", "203.0.113.9", "u1", "auth-1"]) {
      expect(dialog.getByText(fact)).toBeInTheDocument();
    }
    fireEvent.click(dialog.getByRole("button", { name: "Open person" }));
    expect(go).toHaveBeenCalledWith({
      page: "person",
      target: { kind: "user", userId: "u1" },
      orgId: "o1",
    });
  });

  it("reads one organization's sessions, without the totals that count everyone's", async () => {
    client.fetchGridmasterSessions.mockResolvedValue({ sessions: [], gridmasterSessions: [] });
    client.fetchGridmasterSecurity.mockClear();
    draw(<GridmasterSecurityView orgId="o1" />);
    await vi.waitFor(() =>
      expect(client.fetchGridmasterSessions).toHaveBeenLastCalledWith(
        expect.objectContaining({ orgId: "o1" }),
      ),
    );
    expect(client.fetchGridmasterSecurity).not.toHaveBeenCalled();
  });
});

describe("Support access", () => {
  it("lists an open session first and shows why each happened", async () => {
    const entry = (sessionId: string, more: object) => ({
      sessionId,
      gridmasterEmail: `${sessionId}@example.com`,
      targetEmail: "member@example.com",
      targetOrgName: "Birch",
      justification: `Reason ${sessionId}`,
      ipAddress: "203.0.113.9",
      userAgent: "Sample browser",
      createdAt: "2026-12-20T10:00:00Z",
      endedAt: "2026-12-20T10:05:00Z",
      endReason: "manual",
      expiresAt: "2026-12-20T10:30:00Z",
      ...more,
    });
    client.fetchGridmasterImpersonationHistory.mockResolvedValue([
      entry("past", {}),
      entry("open", {
        createdAt: new Date().toISOString(),
        endedAt: null,
        endReason: null,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      }),
    ]);
    draw(<ImpersonationHistory />);
    const rows = (await screen.findAllByRole("row")).slice(1);
    expect(rows[0]).toHaveTextContent("Open, 10 min left");
    expect(rows[1]).toHaveTextContent("5 min");
    fireEvent.click(within(rows[1]!).getByRole("button", { name: /past@example.com/ }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Ended manually");
    expect(dialog).toHaveTextContent("Sample browser");
    expect(dialog).toHaveTextContent("203.0.113.9");
  });
});
