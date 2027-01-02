import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PlatformTeamRole } from "@dubgrid/authz";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchOrganizationEmployeeCount,
  saveOrganizationSettingsWithRecovery,
} from "@/features/organization/client";
import type { Organization } from "@/types";
import { TestPortal } from "../portal/portal-test-utils";
import { OverviewTab } from "./OverviewTab";

vi.mock("@/features/organization/client", () => ({
  fetchOrganizationEmployeeCount: vi.fn(),
  saveOrganizationSettingsWithRecovery: vi.fn(),
}));
vi.mock("@/features/gridmaster/client", () => ({
  archiveGridmasterOrganization: vi.fn(),
  restoreGridmasterOrganization: vi.fn(),
  suspendGridmasterOrganization: vi.fn(),
  unsuspendGridmasterOrganization: vi.fn(),
}));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: vi.fn(), dialog: null }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

function makeOrganization(overrides: Partial<Organization> = {}): Organization {
  return {
    id: "org-1",
    name: "Acme Health",
    slug: "acme-health",
    address: "123 Main St",
    addressLine1: "123 Main St",
    addressLine2: "",
    addressCity: "San Francisco",
    addressState: "CA",
    addressPostalCode: "94108",
    addressCountry: "United States",
    phone: "555-0100",
    employeeCount: 42,
    focusAreaLabel: "Focus Areas",
    certificationLabel: "Certifications",
    roleLabel: "Roles",
    departmentLabel: "Departments",
    shiftDisplayMode: "code",
    timezone: "America/Los_Angeles",
    payPeriodStartDate: null,
    archivedAt: null,
    suspendedAt: null,
    suspendedReason: null,
    enforceConflictPrevention: false,
    defaultShiftEnabled: true,
    openShiftVisibility: { coverageGap: "matched", calloff: "matched" },
    stripeCustomerId: null,
    subscriptionStatus: "active",
    trialEndsAt: null,
    subscriptionSeats: null,
    dataRetentionDays: 365,
    updatedAt: "2026-04-15T18:00:00.000000+00:00",
    featureOverrides: {
      disable_realtime: false,
    },
    workspaceKind: "real",
    sandboxOwnerUserId: null,
    sandboxSourceOrgId: null,
    ...overrides,
  };
}

function renderTab(role: PlatformTeamRole = "operations") {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal role={role} start={{ page: "organization", orgId: "org-1" }}>
        {() => <OverviewTab organization={makeOrganization()} />}
      </TestPortal>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe("an organization's overview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchOrganizationEmployeeCount).mockResolvedValue({ employeeCount: 42 });
  });

  it("offers Review and save only once something differs", async () => {
    const user = renderTab();
    await user.click(screen.getByRole("button", { name: /^edit$/i }));

    const saveButton = screen.getByRole("button", { name: /review and save/i });
    expect(screen.getByRole("button", { name: /^close$/i })).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    const nameInput = screen.getByDisplayValue("Acme Health");
    await user.clear(nameInput);
    await user.type(nameInput, "Acme Health 2");
    expect(saveButton).toBeEnabled();
    expect(screen.queryByRole("button", { name: /^close$/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^discard$/i }));
    expect(screen.getByDisplayValue("Acme Health")).toBeInTheDocument();
    expect(saveButton).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();
  });

  it("shows what will change before saving", async () => {
    const user = renderTab();
    await user.click(screen.getByRole("button", { name: /^edit$/i }));
    const nameInput = screen.getByDisplayValue("Acme Health");
    await user.clear(nameInput);
    await user.type(nameInput, "Acme Health 2");
    await user.click(screen.getByRole("button", { name: /review and save/i }));

    expect(screen.getByText(/save these changes/i)).toBeInTheDocument();
    expect(screen.getByText("Organization Name")).toBeInTheDocument();
    expect(saveOrganizationSettingsWithRecovery).not.toHaveBeenCalled();
  });

  it("lets Operations suspend but only the Owner archive", () => {
    renderTab("operations");
    expect(screen.getByRole("button", { name: /^suspend/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(archive|delete)/i })).not.toBeInTheDocument();
  });

  it("lets the Owner archive", () => {
    renderTab("owner");
    expect(screen.getByRole("button", { name: /^(archive|delete)/i })).toBeInTheDocument();
  });
});
