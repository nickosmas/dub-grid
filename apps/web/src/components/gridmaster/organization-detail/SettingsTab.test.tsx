import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveOrganizationSettingsWithRecovery } from "@/features/organization/client";
import type { Organization } from "@/types";
import { SettingsTab } from "./SettingsTab";

vi.mock("@/features/organization/client", () => ({
  saveOrganizationSettingsWithRecovery: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const ORGANIZATION = {
  id: "org-1",
  name: "Calm Haven",
  roleLabel: "Roles",
  certificationLabel: "Certifications",
  shiftDisplayMode: "code",
  enforceConflictPrevention: true,
  requestsNeedApproval: true,
  defaultShiftEnabled: true,
  payPeriodStartDate: null,
  coverageRuleConfig: { mentoredCoverageCreditPercent: 100, dayOffAbsenceTypeId: null },
  openShiftVisibility: { coverageGap: "matched", calloff: "matched" },
  updatedAt: "2026-12-28T18:00:00.000000+00:00",
} as unknown as Organization;

function Harness() {
  const [organization, setOrganization] = useState(ORGANIZATION);
  return (
    <SettingsTab
      organization={organization}
      absenceTypes={[]}
      shiftCategories={[]}
      jobs={[]}
      onOrgUpdated={setOrganization}
    />
  );
}

describe("an organization's settings in Gridmaster", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(saveOrganizationSettingsWithRecovery).mockImplementation(async ({ input }) => ({
      status: "saved",
      organization: {
        ...ORGANIZATION,
        ...input,
        coverageRuleConfig: { ...ORGANIZATION.coverageRuleConfig },
        updatedAt: "2026-12-28T19:00:00.000000+00:00",
      } as unknown as Organization,
    }));
  });

  it("offers every rule the organization's own Settings do", () => {
    render(<Harness />);
    const rules = within(screen.getByRole("region", { name: "Schedule rules" }));
    expect(rules.getByText("Block overlapping shifts")).toBeInTheDocument();
    expect(rules.getByText("Require approval for pickups and swaps")).toBeInTheDocument();
    expect(rules.getByText("Pay period start")).toBeInTheDocument();
    expect(rules.getByText("Mentored staff in coverage")).toBeInTheDocument();
    expect(rules.getByText("Day off absence")).toBeInTheDocument();
    expect(rules.getByText("Show coverage shortages to staff")).toBeInTheDocument();
    expect(rules.getByText("Show called-off shifts to staff")).toBeInTheDocument();
    expect(rules.getByText("Allow shifts without a job")).toBeInTheDocument();
    const display = within(screen.getByRole("region", { name: "Display" }));
    expect(display.getByText("Show shift details on hover")).toBeInTheDocument();
    expect(display.getByText("What staff see after a publish")).toBeInTheDocument();
  });

  it("keeps unsaved rules when Display is saved", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const rules = within(screen.getByRole("region", { name: "Schedule rules" }));
    const display = within(screen.getByRole("region", { name: "Display" }));

    await user.click(rules.getByRole("switch", { name: "Block overlapping shifts" }));
    await user.click(display.getByRole("switch", { name: "Show shift details on hover" }));
    await user.click(display.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(saveOrganizationSettingsWithRecovery).toHaveBeenCalledOnce());
    expect(vi.mocked(saveOrganizationSettingsWithRecovery).mock.calls[0]![0].input).toMatchObject({
      orgId: "org-1",
      showShiftDetailHoverCards: false,
    });
    expect(rules.getByRole("switch", { name: "Block overlapping shifts" })).not.toBeChecked();

    await user.click(rules.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveOrganizationSettingsWithRecovery).toHaveBeenCalledTimes(2));
    expect(vi.mocked(saveOrganizationSettingsWithRecovery).mock.calls[1]![0].input).toMatchObject({
      expectedUpdatedAt: "2026-12-28T19:00:00.000000+00:00",
      enforceConflictPrevention: false,
    });
  });
});
