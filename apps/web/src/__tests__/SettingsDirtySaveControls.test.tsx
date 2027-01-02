import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Indicators from "@/components/settings/Indicators";
import CoverageRequirementsSettings from "@/components/settings/Coverage";
import DisplayMode from "@/components/settings/DisplayMode";
import ScheduleRules from "@/components/settings/ScheduleRules";
import OrganizationGeneral from "@/components/settings/OrganizationGeneral";
import OrganizationLabels from "@/components/settings/OrganizationLabels";
import StringListSettings from "@/components/settings/StringListSettings";
import DepartmentsSettings from "@/components/settings/DepartmentsSettings";
import ShiftCategoriesSettings from "@/components/settings/ShiftCategories";
import JobsSettings from "@/components/settings/Jobs";
import AbsenceTypesSettings from "@/components/settings/AbsenceTypes";
import {
  saveCoverageRequirementsBatch,
  saveDepartments,
  saveFocusAreas,
  upsertIndicatorType,
  upsertJobDefinition,
  upsertShiftCategory,
} from "@/features/settings/client";
import {
  saveOrganizationSettingsWithRecovery,
  updateOrganizationSettings,
} from "@/features/organization/client";
import {
  makeCoverageRequirement,
  makeDepartment,
  makeFocusArea,
  makeShiftCategory,
  makeAssignmentDefinition,
} from "./factories";
import { DEFAULT_SHIFT_JOB_SYSTEM_KEY } from "@/lib/system-jobs";
import { toast } from "sonner";
import type {
  AbsenceType,
  Department,
  FocusArea,
  IndicatorType,
  JobDefinition,
  NamedItem,
  Organization,
  ShiftCategory,
} from "@/types";

vi.mock("@/features/organization/client", () => ({
  updateOrganizationSettings: vi.fn(),
  saveOrganizationSettingsWithRecovery: vi.fn(),
  OrganizationSettingsConflictError: class OrganizationSettingsConflictError extends Error {
    latestOrganization: Organization;

    constructor(latestOrganization: Organization) {
      super("Someone else changed these settings. Refresh to see their changes, then try again.");
      this.latestOrganization = latestOrganization;
      this.name = "OrganizationSettingsConflictError";
    }
  },
}));

vi.mock("@/features/settings/client", () => ({
  upsertIndicatorType: vi.fn(),
  deleteIndicatorType: vi.fn(),
  saveDepartments: vi.fn(),
  saveCoverageRequirementsBatch: vi.fn(),
  saveFocusAreas: vi.fn(),
  checkDepartmentDependencies: vi.fn(),
  upsertAssignmentDefinition: vi.fn(),
  deleteAssignmentDefinition: vi.fn(),
  upsertAbsenceType: vi.fn(),
  deleteAbsenceType: vi.fn(),
  checkAssignmentDefinitionDependencies: vi.fn(),
  checkAbsenceTypeDependencies: vi.fn(),
  upsertShiftCategory: vi.fn(),
  deleteShiftCategory: vi.fn(),
  checkShiftCategoryDependencies: vi.fn(),
  upsertJobDefinition: vi.fn(),
  deleteJobDefinition: vi.fn(),
  checkJobDependencies: vi.fn(),
  fetchShiftWithoutJobUsage: vi.fn(async () => null),
}));

vi.mock("@/lib/sentry", () => ({
  captureException: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/hooks", () => ({
  useMediaQuery: () => false,
  useEmployeeCount: () => ({ employeeCount: 42, loading: false }),
  MOBILE: "(max-width: 767px)",
}));

const baseOrganization: Organization = {
  id: "org-1",
  name: "Acme Health",
  slug: "acme-health",
  address: "123 Main St, Springfield, CA 90210, United States",
  addressLine1: "123 Main St",
  addressLine2: "",
  addressCity: "Springfield",
  addressState: "CA",
  addressPostalCode: "90210",
  addressCountry: "United States",
  phone: "(415) 555-0100",
  employeeCount: 42,
  focusAreaLabel: "Focus Areas",
  certificationLabel: "Certifications",
  roleLabel: "Roles",
  departmentLabel: "Departments",
  shiftDisplayMode: "code",
  timezone: "America/Los_Angeles",
  payPeriodStartDate: null,
  enforceConflictPrevention: true,
  defaultShiftEnabled: true,
  openShiftVisibility: { coverageGap: "matched", calloff: "matched" },
  dataRetentionDays: 90,
  featureOverrides: {},
  workspaceKind: "real",
  sandboxOwnerUserId: null,
  sandboxSourceOrgId: null,
  updatedAt: "2026-04-15T18:00:00.000000+00:00",
};

describe("settings dirty save controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(saveOrganizationSettingsWithRecovery).mockImplementation(async ({ input }) => ({
      status: "saved",
      organization: await vi.mocked(updateOrganizationSettings)(input),
    }));
  });

  it("organization settings show the Unsaved changes bar only while the draft is dirty", async () => {
    const user = userEvent.setup();

    render(<OrganizationGeneral organization={baseOrganization} onSave={vi.fn()} />);

    const nameInput = screen.getByDisplayValue("Acme Health");
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();

    await user.clear(nameInput);
    await user.type(nameInput, "Acme North");

    expect(screen.getByRole("button", { name: /review and save/i })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /^discard$/i }));

    expect(screen.getByDisplayValue("Acme Health")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();
  });

  it("organization settings require review before the guarded save runs", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const updatedOrganization = {
      ...baseOrganization,
      name: "Acme North",
      updatedAt: "2026-04-15T18:05:00.000000+00:00",
    };

    vi.mocked(updateOrganizationSettings).mockResolvedValue(updatedOrganization);

    render(<OrganizationGeneral organization={baseOrganization} onSave={onSave} />);

    const nameInput = screen.getByDisplayValue("Acme Health");
    await user.clear(nameInput);
    await user.type(nameInput, "Acme North");

    await user.click(screen.getByRole("button", { name: /review and save/i }));

    expect(screen.getByText(/save these changes/i)).toBeInTheDocument();
    expect(screen.getByText("Organization Name")).toBeInTheDocument();
    expect(updateOrganizationSettings).not.toHaveBeenCalled();

    const reviewDialog = await screen.findByRole("alertdialog", {
      name: /save these changes/i,
    });
    await user.click(within(reviewDialog).getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(updateOrganizationSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          orgId: "org-1",
          expectedUpdatedAt: baseOrganization.updatedAt,
          name: "Acme North",
        }),
      );
    });
    expect(onSave).toHaveBeenCalledWith(updatedOrganization);
  });

  it("organization settings keep what is being typed when another field is saved elsewhere", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <OrganizationGeneral organization={baseOrganization} onSave={vi.fn()} />,
    );
    const nameInput = screen.getByDisplayValue("Acme Health");
    await user.clear(nameInput);
    await user.type(nameInput, "Acme North");

    rerender(
      <OrganizationGeneral
        organization={{
          ...baseOrganization,
          addressCity: "Shelbyville",
          updatedAt: "2026-04-15T18:05:00.000000+00:00",
        }}
        onSave={vi.fn()}
      />,
    );

    expect(screen.getByDisplayValue("Acme North")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Shelbyville")).toBeInTheDocument();
  });

  it("organization settings block review when the phone number is invalid", async () => {
    const user = userEvent.setup();

    render(<OrganizationGeneral organization={baseOrganization} onSave={vi.fn()} />);

    const phoneInput = screen.getByLabelText("Phone");
    await user.clear(phoneInput);
    await user.type(phoneInput, "123");

    expect(screen.getByText("Enter a 10-digit US phone number")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
  });

  it("organization settings save a phone number without a review", async () => {
    const user = userEvent.setup();
    vi.mocked(updateOrganizationSettings).mockResolvedValue(baseOrganization);

    render(<OrganizationGeneral organization={baseOrganization} onSave={vi.fn()} />);

    const phoneInput = screen.getByLabelText("Phone");
    await user.clear(phoneInput);
    await user.type(phoneInput, "4155550199");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(updateOrganizationSettings).toHaveBeenCalledOnce());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("closes a new absence type nobody filled in without asking, and asks once it has a name", async () => {
    const user = userEvent.setup();
    const sick: AbsenceType = {
      id: 2,
      orgId: "org-1",
      label: "S",
      name: "Sick",
      color: "#E2E8F0",
      border: "transparent",
      text: "#1E293B",
      sortOrder: 0,
    };
    render(
      <AbsenceTypesSettings
        absenceTypes={[sick]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
        shiftDisplayMode="name"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add absence type" }));
    await user.click(screen.getByRole("button", { name: "Edit Sick" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Sick");

    await user.click(screen.getByRole("button", { name: "Add absence type" }));
    await user.type(screen.getByLabelText("Name"), "Jury duty");
    await user.click(screen.getByRole("button", { name: "Edit Sick" }));
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
  });

  it("drops a new shift nobody filled in when another is opened", async () => {
    const user = userEvent.setup();
    render(
      <ShiftCategoriesSettings
        shiftCategories={[
          makeShiftCategory({ id: 10, orgId: "org-1", name: "Days", focusAreaId: 1 }),
        ]}
        focusAreas={[makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" })]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );
    const editors = () => screen.queryAllByRole("button", { name: /^save$/i });

    await user.click(screen.getByRole("button", { name: "Add shift" }));
    await user.click(screen.getByRole("button", { name: "Add shift" }));
    expect(editors()).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Edit Days" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Days")).toBeInTheDocument();
    expect(editors()).toHaveLength(1);
  });

  it("organization labels show the Unsaved changes bar only while the labels are dirty", async () => {
    const user = userEvent.setup();

    render(<OrganizationLabels organization={baseOrganization} onSave={vi.fn()} />);

    const labelInput = screen.getByDisplayValue("Focus Areas");
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();

    await user.clear(labelInput);
    await user.type(labelInput, "Units");

    expect(screen.getByRole("button", { name: /^save$/i })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /^discard$/i }));

    expect(screen.getByDisplayValue("Focus Areas")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();
  });

  it("custom labels does not expose a Scheduled Departments field — that label is fixed", () => {
    render(<OrganizationLabels organization={baseOrganization} onSave={vi.fn()} />);

    expect(screen.queryByText("SCHEDULED DEPARTMENTS LABEL")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Scheduled only. Does not rename management departments."),
    ).not.toBeInTheDocument();
    // The other three labels remain customizable.
    expect(screen.getByText("Schedule areas label")).toBeInTheDocument();
    expect(screen.getByText("Certifications label")).toBeInTheDocument();
    expect(screen.getByText("Roles label")).toBeInTheDocument();
  });

  it("display mode shows the Unsaved changes bar while the mode selection is dirty", async () => {
    const user = userEvent.setup();

    render(<DisplayMode organization={baseOrganization} onSave={vi.fn()} />);

    const codeSample = document.querySelector('[data-display-mode-sample="code"]');
    const codeSampleStaffHeader = document.querySelector(
      '[data-display-mode-sample-staff-header="true"]',
    );
    const optionsGrid = document.querySelector<HTMLElement>("[data-display-mode-options]");
    const codeOption = screen.getByRole("button", { name: /short codes/i });
    const fullNameOption = screen.getByRole("button", { name: /full names/i });
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();
    expect(codeSample).not.toBeNull();
    expect(codeSampleStaffHeader).not.toBeNull();
    expect(optionsGrid).toHaveStyle({
      gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))",
    });
    for (const option of [codeOption, fullNameOption]) {
      expect(option).toHaveStyle({
        width: "100%",
        minWidth: "0",
        maxWidth: "100%",
        whiteSpace: "normal",
        overflow: "hidden",
      });
    }
    expect(codeSampleStaffHeader).toHaveStyle({
      position: "relative",
      zIndex: "2",
    });
    // Drawn as the schedule is: light lines only, and each person's face.
    expect(codeSample?.querySelector('[data-leading-divider="split"]')).toBeNull();
    expect(codeSample?.querySelector('[data-top-divider="dark"]')).toBeNull();
    expect(codeSample?.querySelector('.dg-grid-cell[data-top-divider="light"]')).not.toBeNull();
    expect(codeSample).toHaveTextContent("JS");
    expect(codeOption).toHaveAttribute("aria-pressed", "true");

    await user.click(fullNameOption);

    const discardButton = screen.getByRole("button", { name: /^discard$/i });
    expect(screen.getByText(/choose a display mode/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /short codes/i })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: /full names/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(discardButton);

    expect(screen.getByText(/choose a display mode/i)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();
  });

  it("saves the appwide compact role and certification label preference", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    vi.mocked(saveOrganizationSettingsWithRecovery).mockResolvedValue({
      status: "saved",
      organization: { ...baseOrganization, useCompactRoleCertificationLabels: true },
    });

    render(<DisplayMode organization={baseOrganization} onSave={onSave} />);

    const compactLabelsSwitch = screen.getByRole("switch", {
      name: /short role and certification names/i,
    });
    expect(compactLabelsSwitch).toHaveAttribute("aria-checked", "false");

    await user.click(compactLabelsSwitch);
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    expect(saveOrganizationSettingsWithRecovery).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({ useCompactRoleCertificationLabels: true }),
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Schedule display saved");
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ useCompactRoleCertificationLabels: true }),
    );
  });

  it("schedule rules show the Unsaved changes bar for a modified toggle, and Discard puts it back", async () => {
    const user = userEvent.setup();

    render(<ScheduleRules organization={baseOrganization} onOrganizationSave={vi.fn()} />);

    const toggle = screen.getByRole("switch", {
      name: /block overlapping shifts/i,
    });
    const initial = toggle.getAttribute("aria-checked");
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();

    await user.click(toggle);

    expect(screen.getByRole("button", { name: /^save$/i })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /^cancel$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^close$/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^discard$/i }));

    expect(toggle).toHaveAttribute("aria-checked", initial ?? "");
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();
  });

  it("puts every schedule rule in one of two cards, each named control beside its words", () => {
    const { container } = render(
      <ScheduleRules organization={baseOrganization} onOrganizationSave={vi.fn()} />,
    );

    expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
      "Building the schedule",
      "Pickups and swaps",
    ]);
    expect(
      screen.getByText("Stops anyone from being scheduled for two shifts at the same time."),
    ).toBeInTheDocument();
    const rows = Array.from(container.querySelectorAll("[data-schedule-rule-row]"));
    expect(rows).toHaveLength(7);
    for (const row of rows) {
      const label = row.querySelector("label");
      const control = document.getElementById(label?.htmlFor ?? "");
      expect(row).toContainElement(control);
    }
  });

  it("says what staff see for each choice of open shifts", async () => {
    const user = userEvent.setup();
    render(<ScheduleRules organization={baseOrganization} onOrganizationSave={vi.fn()} />);

    const shortages = screen.getByLabelText("Show coverage shortages to staff");
    expect(shortages).toHaveTextContent("Shifts that fit their schedule");
    await user.click(shortages);
    await user.click(screen.getByRole("option", { name: "None" }));
    expect(
      screen.getByText("Shifts that still need staff. Staff don't see them."),
    ).toBeInTheDocument();
  });

  it("saves pickups and swaps going ahead without approval, saying what that does first", async () => {
    const user = userEvent.setup();
    vi.mocked(updateOrganizationSettings).mockResolvedValue({
      ...baseOrganization,
      requestsNeedApproval: false,
    });
    render(<ScheduleRules organization={baseOrganization} onOrganizationSave={vi.fn()} />);

    const toggle = screen.getByRole("switch", { name: "Require approval for pickups and swaps" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await user.click(toggle);
    expect(screen.getByText(/still need approval\./)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^save$/i }));
    const dialog = await screen.findByRole("alertdialog", { name: /turn off approval/i });
    expect(dialog).toHaveTextContent("Requests already waiting still need an answer.");
    await user.click(within(dialog).getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(updateOrganizationSettings).toHaveBeenCalledWith(
        expect.objectContaining({ requestsNeedApproval: false }),
      ),
    );
  });

  it("pre-selects a day off absence detected by name without asking to save it", () => {
    render(
      <ScheduleRules
        organization={baseOrganization}
        absenceTypes={[
          {
            id: 7,
            orgId: "org-1",
            label: "PTO",
            name: "Paid Time Off",
            color: "",
            border: "",
            text: "",
            sortOrder: 0,
          },
          {
            id: 8,
            orgId: "org-1",
            label: "X",
            name: "Off",
            color: "",
            border: "",
            text: "",
            sortOrder: 1,
          },
        ]}
        onOrganizationSave={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/Auto-build puts this on people's empty days, up to 2 a week\./),
    ).toBeInTheDocument();
    // Auto-build already uses it, so nothing is unsaved until something is edited.
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();
  });

  it("schedule rules save a biweekly pay-period anchor date", async () => {
    const user = userEvent.setup();
    const onOrganizationSave = vi.fn();
    const organization = {
      ...baseOrganization,
      payPeriodStartDate: "2026-04-15",
    };

    vi.mocked(updateOrganizationSettings).mockResolvedValue({
      ...organization,
      payPeriodStartDate: "2026-04-20",
    });

    const { container } = render(
      <ScheduleRules organization={organization} onOrganizationSave={onOrganizationSave} />,
    );

    expect(container.querySelector('input[type="date"]')).toBeNull();

    await user.click(
      screen.getByRole("button", {
        name: /pay period start/i,
      }),
    );
    expect(screen.getByLabelText("Pay period start calendar")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: /choose monday, april 20, 2026/i,
      }),
    );

    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await waitFor(() => {
      expect(updateOrganizationSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          orgId: "org-1",
          payPeriodStartDate: "2026-04-20",
        }),
      );
    });
    expect(onOrganizationSave).toHaveBeenCalledWith(
      expect.objectContaining({
        payPeriodStartDate: "2026-04-20",
      }),
    );
  });

  it("disables indicator Save until a row changes, then closes the editor after save", async () => {
    const user = userEvent.setup();
    const indicator: IndicatorType = {
      id: 1,
      orgId: "org-1",
      name: "Readings",
      color: "#ff0000",
      sortOrder: 0,
    };

    vi.mocked(upsertIndicatorType).mockResolvedValue(indicator);

    render(
      <Indicators
        indicatorTypes={[indicator]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageIndicatorTypes
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Readings" }));

    const saveButton = screen.getByRole("button", { name: /^save$/i });
    expect(saveButton).toBeDisabled();
    expect(screen.getByRole("button", { name: /^close$/i })).toBeInTheDocument();

    const input = screen.getByDisplayValue("Readings");
    await user.clear(input);
    await user.type(input, "Daily Readings");
    expect(saveButton).toBeEnabled();
    expect(screen.getByRole("button", { name: /^discard$/i })).toBeInTheDocument();

    vi.mocked(upsertIndicatorType).mockResolvedValue({
      ...indicator,
      name: "Daily Readings",
    });

    await user.click(saveButton);

    // A successful save collapses the editor shut, so its Save / Close /
    // Discard controls are no longer present.
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /^save$/i })).not.toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /^close$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();
  });

  it("indicator rows swap Close for Discard and keep the editor open after discard", async () => {
    const user = userEvent.setup();
    const indicator: IndicatorType = {
      id: 1,
      orgId: "org-1",
      name: "Readings",
      color: "#ff0000",
      sortOrder: 0,
    };

    render(
      <Indicators
        indicatorTypes={[indicator]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageIndicatorTypes
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Readings" }));

    const input = screen.getByDisplayValue("Readings");
    const saveButton = screen.getByRole("button", { name: /^save$/i });
    expect(screen.getByRole("button", { name: /^close$/i })).toBeInTheDocument();
    expect(saveButton).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "Daily Readings");

    const cancelButton = screen.getByRole("button", { name: /^discard$/i });
    expect(saveButton).toBeEnabled();
    expect(cancelButton).toBeEnabled();

    await user.click(cancelButton);

    expect(screen.getByDisplayValue("Readings")).toBeInTheDocument();
    expect(saveButton).toBeDisabled();
    expect(screen.getByRole("button", { name: /^close$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();
  });

  it("Add Indicator shows Cancel on a pristine new row, and Cancel removes the draft", async () => {
    const user = userEvent.setup();

    render(
      <Indicators indicatorTypes={[]} orgId="org-1" onChange={vi.fn()} canManageIndicatorTypes />,
    );

    await user.click(screen.getByRole("button", { name: /^add schedule note/i }));

    expect(screen.getByRole("button", { name: /^cancel$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^cancel$/i }));

    expect(screen.queryByPlaceholderText("e.g. Readings")).not.toBeInTheDocument();
  });

  it("indicator rows prompt before discarding a dirty edit when another row opens", async () => {
    const user = userEvent.setup();
    const indicator: IndicatorType = {
      id: 1,
      orgId: "org-1",
      name: "Readings",
      color: "#ff0000",
      sortOrder: 0,
    };

    render(
      <Indicators
        indicatorTypes={[indicator, { ...indicator, id: 2, name: "Shower" }]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageIndicatorTypes
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Readings" }));

    const input = screen.getByDisplayValue("Readings");
    await user.clear(input);
    await user.type(input, "Daily Readings");

    await user.click(screen.getByRole("button", { name: "Edit Shower" }));

    expect(
      await screen.findByRole("alertdialog", { name: /(save|discard) your changes/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /keep editing/i }));

    expect(
      screen.queryByRole("alertdialog", { name: /(save|discard) your changes/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Daily Readings")).toBeInTheDocument();
  });

  it("indicator rows keep actions in a footer after the field row", async () => {
    const indicator: IndicatorType = {
      id: 1,
      orgId: "org-1",
      name: "Readings",
      color: "#ff0000",
      sortOrder: 0,
    };

    render(
      <Indicators
        indicatorTypes={[indicator]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageIndicatorTypes
      />,
    );

    await userEvent.setup().click(screen.getByRole("button", { name: "Edit Readings" }));

    const input = screen.getByDisplayValue("Readings");
    const saveButton = screen.getByRole("button", { name: /^save$/i });
    const inputRow = input.closest("div");
    const actionRow = saveButton.parentElement;

    expect(inputRow).not.toBeNull();
    expect(actionRow).not.toBeNull();
    expect(inputRow).not.toBe(actionRow);
    const relation = inputRow?.compareDocumentPosition(actionRow as Node) ?? 0;
    expect(relation & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("string list edit mode swaps Close for Discard after edits", async () => {
    const user = userEvent.setup();

    render(
      <StringListSettings
        label="Certifications"
        items={[{ id: 1, orgId: "org-1", name: "RN", abbr: "RN", sortOrder: 0 }]}
        onSave={vi.fn().mockResolvedValue(undefined)}
        placeholder="Certification"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit RN" }));
    expect(screen.getByRole("button", { name: /^close$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();

    const input = screen.getByLabelText("Name");
    await user.clear(input);
    await user.type(input, "Charge Nurse");

    expect(screen.getByRole("button", { name: /^discard$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^close$/i })).not.toBeInTheDocument();
  });

  it("coverage edit mode reveals Discard alongside Save once a draft is dirty", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Days",
      focusAreaId: 1,
    });
    const job: JobDefinition = {
      id: 200,
      orgId: "org-1",
      name: "Supervisor",
      abbr: "SUP",
      showOnGrid: true,
      focusAreaId: 1,
      applicableShiftIds: [10],
      eligibleRoleIds: [],
      requiredCertificationIds: [],
      color: "#bfdbfe",
      border: "#1d4ed8",
      text: "#1d4ed8",
      sortOrder: 1,
      assignmentMode: "with_shift",
      systemKey: null,
      archivedAt: null,
    };
    const assignment = makeAssignmentDefinition({
      id: 100,
      orgId: "org-1",
      label: "Ds",
      name: "Day Supervisor",
      categoryId: 10,
      shiftId: 10,
      jobId: 200,
      focusAreaId: 1,
    });
    const requirement = makeCoverageRequirement({
      id: 50,
      orgId: "org-1",
      focusAreaId: 1,
      jobId: 200,
      preferredShiftId: 10,
      assignmentId: 100,
      minStaff: 2,
    });

    vi.mocked(saveCoverageRequirementsBatch).mockResolvedValue({
      items: [requirement],
      results: [{ ok: true }],
    });

    render(
      <CoverageRequirementsSettings
        orgId="org-1"
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        jobs={[job]}
        coverageRequirements={[requirement]}
        onCoverageRequirementsChange={vi.fn()}
        canEdit
      />,
    );

    const staffInput = await screen.findByRole("spinbutton", {
      name: "Minimum staff, Supervisor, Days",
    });
    const saveButton = screen.getByRole("button", { name: /^save$/i });

    expect(
      staffInput.compareDocumentPosition(saveButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();

    await user.clear(staffInput);
    await user.type(staffInput, "3");
    const discardButton = screen.getByRole("button", { name: /^discard$/i });
    expect(discardButton).toBeInTheDocument();
    expect(
      discardButton.compareDocumentPosition(saveButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(discardButton);

    expect(screen.getByRole("spinbutton", { name: "Minimum staff, Supervisor, Days" })).toHaveValue(
      "2",
    );
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();
  });

  it("coverage defaults new requirements to same every day", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Days",
      focusAreaId: 1,
    });
    const job: JobDefinition = {
      id: 200,
      orgId: "org-1",
      name: "Supervisor",
      abbr: "SUP",
      showOnGrid: true,
      focusAreaId: 1,
      applicableShiftIds: [10],
      eligibleRoleIds: [],
      requiredCertificationIds: [],
      color: "#bfdbfe",
      border: "#1d4ed8",
      text: "#1d4ed8",
      sortOrder: 1,
      assignmentMode: "with_shift",
      systemKey: null,
      archivedAt: null,
    };
    const savedRequirement = makeCoverageRequirement({
      id: 50,
      orgId: "org-1",
      focusAreaId: 1,
      jobId: 200,
      preferredShiftId: 10,
      minStaff: 2,
      dayOfWeek: null,
    });

    vi.mocked(saveCoverageRequirementsBatch).mockResolvedValue({
      items: [savedRequirement],
      results: [{ ok: true }],
    });

    render(
      <CoverageRequirementsSettings
        orgId="org-1"
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        jobs={[job]}
        coverageRequirements={[]}
        onCoverageRequirementsChange={vi.fn()}
        canEdit
      />,
    );

    await user.click(screen.getByRole("button", { name: "Days and max, Supervisor, Days" }));
    expect(screen.getByLabelText("Same every day")).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const staffInput = await screen.findByRole("spinbutton", {
      name: "Minimum staff, Supervisor, Days",
    });
    expect(staffInput).toHaveValue("0");

    await user.clear(staffInput);
    await user.type(staffInput, "2");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(saveCoverageRequirementsBatch).toHaveBeenCalledWith("org-1", [
        {
          focusAreaId: 1,
          jobId: 200,
          preferredShiftId: 10,
          requirements: [{ dayOfWeek: null, minStaff: 2, maxStaff: null }],
        },
      ]);
    });
  });

  it("coverage sets a maximum that starts at, and follows, the minimum", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Days",
      focusAreaId: 1,
    });
    const job: JobDefinition = {
      id: 200,
      orgId: "org-1",
      name: "Supervisor",
      abbr: "SUP",
      showOnGrid: true,
      focusAreaId: 1,
      applicableShiftIds: [10],
      eligibleRoleIds: [],
      requiredCertificationIds: [],
      color: "#bfdbfe",
      border: "#1d4ed8",
      text: "#1d4ed8",
      sortOrder: 1,
      assignmentMode: "with_shift",
      systemKey: null,
      archivedAt: null,
    };
    const requirement = makeCoverageRequirement({
      id: 50,
      orgId: "org-1",
      focusAreaId: 1,
      jobId: 200,
      preferredShiftId: 10,
      minStaff: 1,
    });
    vi.mocked(saveCoverageRequirementsBatch).mockResolvedValue({
      items: [requirement],
      results: [{ ok: true }],
    });

    render(
      <CoverageRequirementsSettings
        orgId="org-1"
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        jobs={[job]}
        coverageRequirements={[requirement]}
        onCoverageRequirementsChange={vi.fn()}
        canEdit
      />,
    );
    await user.click(screen.getByRole("button", { name: "Days and max, Supervisor, Days" }));

    expect(
      screen.queryByRole("spinbutton", { name: "Maximum staff, Every day" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Set a maximum" })).not.toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: "Set a maximum" }));
    const most = screen.getByRole("spinbutton", { name: "Maximum staff, Every day" });
    expect(most).toHaveValue("1");

    const least = screen.getByRole("spinbutton", { name: "Minimum staff, Every day" });
    await user.clear(least);
    await user.type(least, "3");
    await user.tab();
    expect(screen.getByRole("spinbutton", { name: "Maximum staff, Every day" })).toHaveValue("3");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(saveCoverageRequirementsBatch).not.toHaveBeenCalled();
    expect(screen.getByText("Maximum 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(saveCoverageRequirementsBatch).toHaveBeenCalledWith("org-1", [
        {
          focusAreaId: 1,
          jobId: 200,
          preferredShiftId: 10,
          requirements: [{ dayOfWeek: null, minStaff: 3, maxStaff: 3 }],
        },
      ]);
    });
  });

  it("coverage offers no maximum until something is required", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Days",
      focusAreaId: 1,
    });
    const job: JobDefinition = {
      id: 200,
      orgId: "org-1",
      name: "Supervisor",
      abbr: "SUP",
      showOnGrid: true,
      focusAreaId: 1,
      applicableShiftIds: [10],
      eligibleRoleIds: [],
      requiredCertificationIds: [],
      color: "#bfdbfe",
      border: "#1d4ed8",
      text: "#1d4ed8",
      sortOrder: 1,
      assignmentMode: "with_shift",
      systemKey: null,
      archivedAt: null,
    };

    render(
      <CoverageRequirementsSettings
        orgId="org-1"
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        jobs={[job]}
        coverageRequirements={[]}
        onCoverageRequirementsChange={vi.fn()}
        canEdit
      />,
    );
    await user.click(screen.getByRole("button", { name: "Days and max, Supervisor, Days" }));

    const limit = screen.getByRole("checkbox", { name: "Set a maximum" });
    expect(limit).not.toBeChecked();
    expect(limit).toBeDisabled();
    expect(screen.getByText("A maximum is available once a day needs at least 1.")).toBeVisible();
  });

  it("coverage shows visible scheduled jobs and shift-only demand targets", () => {
    const focusArea = makeFocusArea({
      id: 1,
      orgId: "org-1",
      name: "North Wing",
    });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
    });
    const jobs: JobDefinition[] = [
      {
        id: 200,
        orgId: "org-1",
        name: "Regular Staff",
        abbr: "REG",
        showOnGrid: false,
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#fde68a",
        border: "#854d0e",
        text: "#854d0e",
        sortOrder: 0,
        assignmentMode: "with_shift",
        systemKey: "regular_staff",
        archivedAt: null,
      },
      {
        id: 203,
        orgId: "org-1",
        name: "Default shift job",
        abbr: "SHIFT",
        showOnGrid: false,
        focusAreaId: 1,
        focusAreaIds: [1],
        applicableShiftIds: [10],
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#e2e8f0",
        border: "#94a3b8",
        text: "#334155",
        sortOrder: -1000,
        assignmentMode: "with_shift",
        systemKey: DEFAULT_SHIFT_JOB_SYSTEM_KEY,
        archivedAt: null,
      },
      {
        id: 201,
        orgId: "org-1",
        name: "Supervisor",
        abbr: "SUP",
        showOnGrid: true,
        focusAreaId: 1,
        applicableShiftIds: [10],
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#bfdbfe",
        border: "#1d4ed8",
        text: "#1d4ed8",
        sortOrder: 1,
        assignmentMode: "with_shift",
        systemKey: null,
        archivedAt: null,
      },
      {
        id: 202,
        orgId: "org-1",
        name: "Office",
        abbr: "Ofc",
        showOnGrid: true,
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#e2e8f0",
        border: "#94a3b8",
        text: "#334155",
        sortOrder: 2,
        assignmentMode: "shiftless",
        systemKey: null,
        archivedAt: null,
      },
    ];
    const assignments = [
      makeAssignmentDefinition({
        id: 100,
        orgId: "org-1",
        label: "D",
        name: "Day",
        categoryId: 10,
        shiftId: 10,
        jobId: 200,
        focusAreaId: 1,
        sortOrder: 0,
      }),
      makeAssignmentDefinition({
        id: 101,
        orgId: "org-1",
        label: "Ds",
        name: "Day Supervisor",
        categoryId: 10,
        shiftId: 10,
        jobId: 201,
        focusAreaId: 1,
        sortOrder: 1,
      }),
      makeAssignmentDefinition({
        id: 102,
        orgId: "org-1",
        label: "Ofc",
        name: "Office",
        categoryId: null,
        shiftId: null,
        jobId: 202,
        isGeneral: true,
        focusAreaId: null,
        sortOrder: 2,
      }),
    ];

    render(
      <CoverageRequirementsSettings
        orgId="org-1"
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        jobs={jobs}
        coverageRequirements={[]}
        onCoverageRequirementsChange={vi.fn()}
        canEdit
      />,
    );

    expect(screen.getByRole("columnheader", { name: "Day Shift" })).toBeInTheDocument();
    expect(screen.getAllByRole("rowheader").map((header) => header.textContent)).toEqual([
      "Supervisor",
      "Shift only",
    ]);
    expect(screen.queryByText(/^D$/)).not.toBeInTheDocument();
    expect(screen.queryByText("Regular Staff")).not.toBeInTheDocument();
    expect(screen.queryByText("Default shift job")).not.toBeInTheDocument();
    expect(screen.queryAllByText("Supervisor").length).toBeGreaterThan(0);
    expect(screen.queryByText("General shiftless jobs")).not.toBeInTheDocument();
    expect(screen.queryByText("Office")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Day Shift · Supervisor$/)).not.toBeInTheDocument();
  });

  it("coverage saves shift-only demand against the default shift job", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({
      id: 1,
      orgId: "org-1",
      name: "North Wing",
    });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
    });
    const defaultShiftJob: JobDefinition = {
      id: 203,
      orgId: "org-1",
      name: "Default shift job",
      abbr: "SHIFT",
      showOnGrid: false,
      focusAreaId: 1,
      focusAreaIds: [1],
      applicableShiftIds: [10],
      eligibleRoleIds: [],
      requiredCertificationIds: [],
      color: "#e2e8f0",
      border: "#94a3b8",
      text: "#334155",
      sortOrder: -1000,
      assignmentMode: "with_shift",
      systemKey: DEFAULT_SHIFT_JOB_SYSTEM_KEY,
      archivedAt: null,
    };
    const savedRequirement = makeCoverageRequirement({
      id: 50,
      orgId: "org-1",
      focusAreaId: 1,
      jobId: 203,
      preferredShiftId: 10,
      minStaff: 4,
      dayOfWeek: null,
    });

    vi.mocked(saveCoverageRequirementsBatch).mockResolvedValue({
      items: [savedRequirement],
      results: [{ ok: true }],
    });

    render(
      <CoverageRequirementsSettings
        orgId="org-1"
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        jobs={[defaultShiftJob]}
        coverageRequirements={[]}
        onCoverageRequirementsChange={vi.fn()}
        canEdit
      />,
    );

    expect(screen.getAllByText("Day Shift").length).toBeGreaterThan(0);
    expect(screen.queryByText("Default shift job")).not.toBeInTheDocument();

    const staffInput = await screen.findByRole("spinbutton", {
      name: "Minimum staff, Shift only, Day Shift",
    });
    await user.clear(staffInput);
    await user.type(staffInput, "4");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(saveCoverageRequirementsBatch).toHaveBeenCalledWith("org-1", [
        {
          focusAreaId: 1,
          jobId: 203,
          preferredShiftId: 10,
          requirements: [{ dayOfWeek: null, minStaff: 4, maxStaff: null }],
        },
      ]);
    });
  });

  it("coverage hides row previews and sorts jobs by qualification seniority within each shift", () => {
    const focusArea = makeFocusArea({
      id: 1,
      orgId: "org-1",
      name: "North Wing",
    });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "DS",
      focusAreaId: 1,
      sortOrder: 0,
    });
    const orgRoles: NamedItem[] = [
      {
        id: 7,
        orgId: "org-1",
        name: "Supervisor",
        abbr: "SUPV",
        isScheduleRole: true,
        sortOrder: 0,
      },
      {
        id: 9,
        orgId: "org-1",
        name: "Mentor",
        abbr: "MEN",
        isScheduleRole: true,
        sortOrder: 2,
      },
    ];
    const jobs: JobDefinition[] = [
      {
        id: 200,
        orgId: "org-1",
        name: "Staff",
        abbr: "STA",
        showOnGrid: true,
        focusAreaId: 1,
        applicableShiftIds: [10],
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#bfdbfe",
        border: "#1d4ed8",
        text: "#1d4ed8",
        sortOrder: 0,
        assignmentMode: "with_shift",
        systemKey: null,
        archivedAt: null,
      },
      {
        id: 201,
        orgId: "org-1",
        name: "Mentor",
        abbr: "MEN",
        showOnGrid: true,
        focusAreaId: 1,
        applicableShiftIds: [10],
        eligibleRoleIds: [9],
        requiredCertificationIds: [],
        color: "#ddd6fe",
        border: "#7c3aed",
        text: "#5b21b6",
        sortOrder: 1,
        assignmentMode: "with_shift",
        systemKey: null,
        archivedAt: null,
      },
      {
        id: 202,
        orgId: "org-1",
        name: "Supervisor",
        abbr: "SUPV",
        showOnGrid: true,
        focusAreaId: 1,
        applicableShiftIds: [10],
        eligibleRoleIds: [7],
        requiredCertificationIds: [],
        color: "#bfdbfe",
        border: "#1d4ed8",
        text: "#1d4ed8",
        sortOrder: 2,
        assignmentMode: "with_shift",
        systemKey: null,
        archivedAt: null,
      },
    ];
    const assignments = [
      makeAssignmentDefinition({
        id: 100,
        orgId: "org-1",
        label: "DSTA",
        name: "Day Staff",
        categoryId: 10,
        shiftId: 10,
        jobId: 200,
        focusAreaId: 1,
        sortOrder: 0,
      }),
      makeAssignmentDefinition({
        id: 101,
        orgId: "org-1",
        label: "DMEN",
        name: "Day Mentor",
        categoryId: 10,
        shiftId: 10,
        jobId: 201,
        focusAreaId: 1,
        sortOrder: 1,
      }),
      makeAssignmentDefinition({
        id: 102,
        orgId: "org-1",
        label: "DSUPV",
        name: "Day Supervisor",
        categoryId: 10,
        shiftId: 10,
        jobId: 202,
        focusAreaId: 1,
        sortOrder: 2,
      }),
    ];

    render(
      <CoverageRequirementsSettings
        orgId="org-1"
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        jobs={jobs}
        orgRoles={orgRoles}
        certifications={[]}
        coverageRequirements={[]}
        onCoverageRequirementsChange={vi.fn()}
        canEdit
      />,
    );

    expect(screen.queryByText(/^STA$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^SUPV$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^MEN$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^DS$/)).not.toBeInTheDocument();

    const supervisorRow = screen.getByText("Supervisor");
    const mentorRow = screen.getByText("Mentor");
    const staffRow = screen.getByText("Staff");

    expect(
      supervisorRow.compareDocumentPosition(mentorRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      mentorRow.compareDocumentPosition(staffRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows Close in clean string list edit mode and swaps to Discard without leaving edit mode", async () => {
    const user = userEvent.setup();
    const items: NamedItem[] = [
      {
        id: 1,
        orgId: "org-1",
        name: "Charge",
        abbr: "CH",
        sortOrder: 0,
      },
    ];

    render(<StringListSettings label="Roles" items={items} onSave={vi.fn()} placeholder="Role" />);

    await user.click(screen.getByRole("button", { name: "Edit Charge" }));
    const input = screen.getByDisplayValue("Charge");
    const cancelButton = screen.getByRole("button", { name: /^close$/i });
    const saveButton = screen.getByRole("button", { name: /^save$/i });
    expect(
      input.compareDocumentPosition(cancelButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      cancelButton.compareDocumentPosition(saveButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(saveButton).toBeDisabled();

    await user.clear(input);
    await user.type(input, "Lead");
    expect(screen.getByRole("button", { name: /^discard$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^close$/i })).not.toBeInTheDocument();
    expect(saveButton).toBeEnabled();

    await user.click(screen.getByRole("button", { name: /^discard$/i }));

    expect(screen.getByDisplayValue("Charge")).toBeInTheDocument();
    expect(saveButton).toBeDisabled();
    expect(screen.getByRole("button", { name: /^close$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();
  });

  it("shows Close in clean departments edit mode and swaps to Discard without leaving edit mode", async () => {
    const user = userEvent.setup();
    const departments: Department[] = [
      {
        id: 1,
        orgId: "org-1",
        name: "North",
        abbr: "North",
        type: "scheduled",
        sortOrder: 0,
        archivedAt: null,
      },
    ];
    const focusAreas: FocusArea[] = [];

    render(
      <DepartmentsSettings
        departments={departments}
        focusAreas={focusAreas}
        orgId="org-1"
        focusAreaLabel="Focus Areas"
        departmentLabel="Departments"
        canManageFocusAreas
        onDepartmentsChange={vi.fn()}
        onFocusAreasChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit North" }));

    const input = screen.getByDisplayValue("North");
    const cancelButton = screen.getByRole("button", { name: /^close$/i });
    const saveButton = screen.getByRole("button", { name: /^save$/i });
    expect(
      input.compareDocumentPosition(cancelButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      cancelButton.compareDocumentPosition(saveButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(saveButton).toBeDisabled();

    await user.clear(input);
    await user.type(input, "South");
    expect(screen.getByRole("button", { name: /^discard$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^close$/i })).not.toBeInTheDocument();
    expect(saveButton).toBeEnabled();

    await user.click(screen.getByRole("button", { name: /^discard$/i }));

    expect(screen.getByDisplayValue("North")).toBeInTheDocument();
    expect(saveButton).toBeDisabled();
    expect(screen.getByRole("button", { name: /^close$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();
  });

  it("names the wings of a closed department, and none for one that is a single wing", () => {
    const departments: Department[] = [
      {
        id: 1,
        orgId: "org-1",
        name: "Nursing",
        abbr: "Nursing",
        type: "scheduled",
        sortOrder: 0,
        archivedAt: null,
      },
    ];
    departments.push(makeDepartment({ id: 2, name: "Kitchen", type: "scheduled", sortOrder: 1 }));
    const focusAreas: FocusArea[] = [
      makeFocusArea({ id: 9, orgId: "org-1", departmentId: 2, name: "Kitchen", sortOrder: 3 }),
      {
        id: 1,
        orgId: "org-1",
        departmentId: 1,
        name: "Cedar Wing",
        color: "#BFDBFE",
        sortOrder: 0,
        archivedAt: null,
      },
      {
        id: 2,
        orgId: "org-1",
        departmentId: 1,
        name: "Birch Wing",
        color: "#A7F3D0",
        sortOrder: 1,
        archivedAt: null,
      },
      {
        id: 3,
        orgId: "org-1",
        departmentId: 1,
        name: "Spruce Wing",
        color: "#FDE68A",
        sortOrder: 2,
        archivedAt: null,
      },
    ];

    render(
      <DepartmentsSettings
        departments={departments}
        focusAreas={focusAreas}
        orgId="org-1"
        focusAreaLabel="Wings"
        departmentLabel="Scheduled Departments"
        canManageFocusAreas
        onDepartmentsChange={vi.fn()}
        onFocusAreasChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Wings: Cedar Wing, Birch Wing, Spruce Wing")).toBeInTheDocument();
    expect(screen.getAllByText(/Wings?:/)).toHaveLength(1);
  });

  it("refuses a name another department's area already has, before saving", async () => {
    const user = userEvent.setup();
    const department = (id: number, name: string) =>
      makeDepartment({ id, orgId: "org-1", name, type: "scheduled", sortOrder: id });
    const area = (id: number, name: string, departmentId: number) =>
      makeFocusArea({ id, orgId: "org-1", name, departmentId, sortOrder: id });
    render(
      <DepartmentsSettings
        departments={[department(1, "Nursing"), department(2, "Kitchen")]}
        focusAreas={[
          area(10, "Spruce", 1),
          area(11, "Cedar", 1),
          area(12, "Oak", 2),
          area(13, "Elm", 2),
        ]}
        orgId="org-1"
        focusAreaLabel="Wings"
        departmentLabel="Scheduled Departments"
        canManageFocusAreas
        onDepartmentsChange={vi.fn()}
        onFocusAreasChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Kitchen" }));
    const input = screen.getByDisplayValue("Oak");
    await user.clear(input);
    await user.type(input, "Spruce");

    expect(screen.getByText("Another wing already uses that name.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
  });

  it("offers to add a focus area to a scheduled department that has none", async () => {
    const user = userEvent.setup();
    render(
      <DepartmentsSettings
        departments={[
          makeDepartment({
            id: 1,
            orgId: "org-1",
            name: "Nursing",
            type: "scheduled",
            sortOrder: 0,
          }),
        ]}
        focusAreas={[]}
        orgId="org-1"
        focusAreaLabel="Wings"
        departmentLabel="Scheduled Departments"
        canManageFocusAreas
        onDepartmentsChange={vi.fn()}
        onFocusAreasChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Nursing" }));

    expect(screen.getByText("Add a wing so shifts can be scheduled here.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add wing" })).toBeInTheDocument();
  });

  it("saves a department's new place on Save order", async () => {
    const user = userEvent.setup();
    const departments: Department[] = [
      makeDepartment({ id: 1, orgId: "org-1", name: "North", sortOrder: 0 }),
      makeDepartment({ id: 2, orgId: "org-1", name: "South", sortOrder: 1 }),
    ];

    vi.mocked(saveDepartments).mockResolvedValue([
      { ...departments[1], sortOrder: 0 },
      { ...departments[0], sortOrder: 1 },
    ]);
    const onDepartmentsChange = vi.fn();
    render(
      <DepartmentsSettings
        departments={departments}
        focusAreas={[]}
        orgId="org-1"
        focusAreaLabel="Focus Areas"
        departmentLabel="Departments"
        canManageFocusAreas
        onDepartmentsChange={onDepartmentsChange}
        onFocusAreasChange={vi.fn()}
      />,
    );

    const handle = screen.getByRole("button", { name: /reorder south/i });
    handle.focus();
    await user.keyboard("{ArrowUp}");
    expect(saveDepartments).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Save order" }));

    await waitFor(() => expect(onDepartmentsChange).toHaveBeenCalled());
    expect(
      vi
        .mocked(saveDepartments)
        .mock.calls.at(-1)?.[1]
        .map(({ id, sortOrder }) => [id, sortOrder]),
    ).toEqual([
      [2, 0],
      [1, 1],
    ]);
    expect(toast.success).toHaveBeenCalledWith("Order saved");
  });

  it("saves only the focus areas a reorder moved, in one request, and keeps what failed as it was", async () => {
    const user = userEvent.setup();
    const departments = [
      makeDepartment({ id: 1, name: "North", abbr: "North", type: "scheduled", sortOrder: 0 }),
      makeDepartment({ id: 2, name: "South", abbr: "South", type: "scheduled", sortOrder: 1 }),
      makeDepartment({ id: 3, name: "East", abbr: "East", type: "scheduled", sortOrder: 2 }),
    ];
    const focusAreas = [
      makeFocusArea({ id: 11, orgId: "org-1", departmentId: 1, name: "North", sortOrder: 0 }),
      makeFocusArea({ id: 12, orgId: "org-1", departmentId: 2, name: "South", sortOrder: 1 }),
      makeFocusArea({ id: 13, orgId: "org-1", departmentId: 3, name: "East", sortOrder: 2 }),
    ];
    const onFocusAreasChange = vi.fn();
    vi.mocked(saveDepartments).mockResolvedValue([
      departments[0],
      { ...departments[2], sortOrder: 1 },
      { ...departments[1], sortOrder: 2 },
    ]);
    vi.mocked(saveFocusAreas).mockResolvedValue({
      upserts: [
        { ok: true, item: { ...focusAreas[2], sortOrder: 1 } },
        { ok: false, error: "Couldn't save that." },
      ],
      deletes: [],
    });

    render(
      <DepartmentsSettings
        departments={departments}
        focusAreas={focusAreas}
        orgId="org-1"
        focusAreaLabel="Focus Areas"
        departmentLabel="Departments"
        canManageFocusAreas
        onDepartmentsChange={vi.fn()}
        onFocusAreasChange={onFocusAreasChange}
      />,
    );

    screen.getByRole("button", { name: /reorder east/i }).focus();
    await user.keyboard("{ArrowUp}");
    await user.click(screen.getByRole("button", { name: "Save order" }));

    await waitFor(() => expect(onFocusAreasChange).toHaveBeenCalled());
    expect(saveFocusAreas).toHaveBeenCalledTimes(1);
    expect(saveFocusAreas).toHaveBeenCalledWith(
      "org-1",
      [
        expect.objectContaining({ id: 13, sortOrder: 1 }),
        expect.objectContaining({ id: 12, sortOrder: 2 }),
      ],
      [],
    );
    expect(onFocusAreasChange).toHaveBeenCalledWith([
      focusAreas[0],
      expect.objectContaining({ id: 13, sortOrder: 1 }),
      focusAreas[1],
    ]);
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringMatching(/saved, but 1 of 2 focus areas didn't update/),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("does not expose focus area color presets from the departments editor", async () => {
    const user = userEvent.setup();
    const departments: Department[] = [
      {
        id: 1,
        orgId: "org-1",
        name: "North",
        abbr: "North",
        type: "scheduled",
        sortOrder: 0,
        archivedAt: null,
      },
    ];
    const focusAreas: FocusArea[] = [
      {
        id: 2,
        orgId: "org-1",
        departmentId: 1,
        name: "North",
        color: "#BFDBFE",
        sortOrder: 0,
        archivedAt: null,
      },
    ];

    render(
      <DepartmentsSettings
        departments={departments}
        focusAreas={focusAreas}
        orgId="org-1"
        focusAreaLabel="Focus Areas"
        departmentLabel="Scheduled Departments"
        canManageFocusAreas
        onDepartmentsChange={vi.fn()}
        onFocusAreasChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit North" }));

    expect(screen.queryByRole("button", { name: /color preset/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Color$/i)).not.toBeInTheDocument();
  });

  it("shift category editors prompt before switching away from dirty edits", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });
    const shiftCategories: ShiftCategory[] = [
      makeShiftCategory({
        id: 10,
        orgId: "org-1",
        name: "Days",
        focusAreaId: 1,
      }),
      makeShiftCategory({
        id: 11,
        orgId: "org-1",
        name: "Nights",
        focusAreaId: 1,
        sortOrder: 1,
      }),
    ];

    render(
      <ShiftCategoriesSettings
        shiftCategories={shiftCategories}
        focusAreas={[focusArea]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getAllByRole("button", { name: /^edit /i })[0]);

    const nameInput = screen.getByDisplayValue("Days");
    expect(screen.getByRole("button", { name: /^close$/i })).toBeInTheDocument();

    await user.clear(nameInput);
    await user.type(nameInput, "Days Updated");

    expect(screen.getByRole("button", { name: /^discard$/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^edit /i }));

    expect(
      await screen.findByRole("alertdialog", { name: /(save|discard) your changes/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /keep editing/i }));

    expect(
      screen.queryByRole("alertdialog", { name: /(save|discard) your changes/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Days Updated")).toBeInTheDocument();
  });

  it("shift category editors save the selected color", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Days",
      abbr: "D",
      focusAreaId: 1,
      color: "#E2E8F0",
    });

    vi.mocked(upsertShiftCategory).mockResolvedValue({
      ...shiftCategory,
      color: "#BFDBFE",
    });

    render(
      <ShiftCategoriesSettings
        shiftCategories={[shiftCategory]}
        focusAreas={[focusArea]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /^edit /i }));
    await user.click(screen.getByRole("radio", { name: "Blue" }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(upsertShiftCategory).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 10,
          color: "#BFDBFE",
        }),
      );
    });
  });

  it("uses a full-name shift preview without repeating its code in name mode", () => {
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
      color: "#E2E8F0",
    });

    render(
      <ShiftCategoriesSettings
        shiftCategories={[shiftCategory]}
        focusAreas={[focusArea]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
        shiftDisplayMode="name"
      />,
    );

    expect(document.querySelector('[data-shift-category-preview="name"]')).toHaveTextContent(
      "Day Shift",
    );
    expect(screen.getAllByText("Day Shift")).toHaveLength(1);
    expect(screen.queryByText("D", { exact: true })).not.toBeInTheDocument();
  });

  it("hides the shift code editor in name mode", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
    });

    render(
      <ShiftCategoriesSettings
        shiftCategories={[shiftCategory]}
        focusAreas={[focusArea]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
        shiftDisplayMode="name"
      />,
    );

    await user.click(screen.getByRole("button", { name: /^edit /i }));

    expect(screen.queryByText(/^code$/i)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("D")).not.toBeInTheDocument();
  });

  it("shift category editors let admins customize the code abbreviation", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
      color: "#E2E8F0",
    });

    vi.mocked(upsertShiftCategory).mockResolvedValue({
      ...shiftCategory,
      abbr: "DAY",
    });

    render(
      <ShiftCategoriesSettings
        shiftCategories={[shiftCategory]}
        focusAreas={[focusArea]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /^edit /i }));

    const codeInput = screen.getByLabelText("Code");
    await user.clear(codeInput);
    await user.type(codeInput, "day");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(upsertShiftCategory).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 10,
          abbr: "DAY",
        }),
      );
    });
  });

  it("Add shift shows Cancel on a pristine new row, and Cancel removes the draft", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });

    render(
      <ShiftCategoriesSettings
        shiftCategories={[]}
        focusAreas={[focusArea]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /^add shift/i }));

    expect(screen.getByRole("button", { name: /^cancel$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^cancel$/i }));

    expect(screen.queryByPlaceholderText("e.g. Day Shift")).not.toBeInTheDocument();
    expect(upsertShiftCategory).not.toHaveBeenCalled();
  });

  it("shift category editors auto-fill a code from the shift name before saving", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });

    vi.mocked(upsertShiftCategory).mockResolvedValue({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      startTime: null,
      endTime: null,
      color: "#E2E8F0",
      sortOrder: 0,
      focusAreaId: 1,
      breakMinutes: null,
      archivedAt: null,
    });

    render(
      <ShiftCategoriesSettings
        shiftCategories={[]}
        focusAreas={[focusArea]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /^add shift/i }));
    await user.type(screen.getByPlaceholderText("e.g. Day Shift"), "Day Shift");

    expect(screen.getByLabelText("Code")).toHaveValue("");
    expect(screen.getByText("Leave empty to use D.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(upsertShiftCategory).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Day Shift",
          abbr: "D",
        }),
      );
    });
  });

  it("disables schedule-code Save when the saved custom times only mirror the category", async () => {
    const user = userEvent.setup();
    const department = makeDepartment({
      id: 1,
      orgId: "org-1",
      name: "Nursing",
      type: "scheduled",
    });
    const focusArea = makeFocusArea({
      id: 1,
      orgId: "org-1",
      name: "North",
      departmentId: 1,
    });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
      sortOrder: 0,
    });
    const jobs: JobDefinition[] = [
      {
        id: 10,
        orgId: "org-1",
        name: "Supervisor",
        abbr: "SUP",
        showOnGrid: true,
        assignmentMode: "with_shift",
        focusAreaId: 1,
        focusAreaIds: [1],
        departmentIds: [1],
        applicableShiftIds: [10],
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#E2E8F0",
        border: "#CBD5E1",
        text: "#1E293B",
        defaultStartTime: null,
        defaultEndTime: null,
        defaultDurationHours: null,
        defaultDurationMinutes: null,
        sortOrder: 0,
        systemKey: null,
        archivedAt: null,
      },
    ];

    render(
      <JobsSettings
        jobs={jobs}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        departments={[department]}
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Supervisor" }));

    const saveButton = screen.getByRole("button", { name: /^save$/i });
    expect(saveButton).toBeDisabled();

    const nameInput = screen.getByDisplayValue("Supervisor");
    await user.clear(nameInput);
    await user.type(nameInput, "Supervisor Updated");
    expect(saveButton).toBeEnabled();

    await user.clear(nameInput);
    await user.type(nameInput, "Supervisor");
    expect(saveButton).toBeDisabled();
  });

  it("job editors swap Close for Discard, which puts the saved job back and stays open", async () => {
    const user = userEvent.setup();
    const jobs: JobDefinition[] = [
      {
        id: 10,
        orgId: "org-1",
        name: "Mentor",
        abbr: "MEN",
        showOnGrid: true,
        assignmentMode: "with_shift",
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#E2E8F0",
        border: "#CBD5E1",
        text: "#1E293B",
        defaultStartTime: null,
        defaultEndTime: null,
        defaultDurationHours: null,
        defaultDurationMinutes: null,
        sortOrder: 0,
        systemKey: null,
        archivedAt: null,
      },
    ];

    render(
      <JobsSettings
        jobs={jobs}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Mentor" }));

    expect(screen.getByRole("button", { name: /^close$/i })).toBeInTheDocument();

    const nameInput = screen.getByDisplayValue("Mentor");
    await user.clear(nameInput);
    await user.type(nameInput, "Mentor Updated");

    expect(screen.getByRole("button", { name: /^discard$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^close$/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^discard$/i }));

    expect(screen.getByDisplayValue("Mentor")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^close$/i }));
    expect(screen.getByRole("button", { name: "Edit Mentor" })).toHaveFocus();
    expect(upsertJobDefinition).not.toHaveBeenCalled();
  });

  it("opens one job at a time, and asks before leaving an edit", async () => {
    const user = userEvent.setup();
    const job = (id: number, name: string): JobDefinition => ({
      id,
      orgId: "org-1",
      name,
      abbr: name.slice(0, 3).toUpperCase(),
      showOnGrid: true,
      assignmentMode: "with_shift",
      eligibleRoleIds: [],
      requiredCertificationIds: [],
      color: "#E2E8F0",
      border: "#CBD5E1",
      text: "#1E293B",
      defaultStartTime: null,
      defaultEndTime: null,
      defaultDurationHours: null,
      defaultDurationMinutes: null,
      sortOrder: id,
      systemKey: null,
      archivedAt: null,
    });
    render(
      <JobsSettings
        jobs={[job(10, "Mentor"), job(11, "Nurse")]}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Mentor" }));
    await user.click(screen.getByRole("button", { name: "Edit Nurse" }));
    expect(screen.queryByDisplayValue("Mentor")).not.toBeInTheDocument();

    await user.type(screen.getByDisplayValue("Nurse"), " Lead");
    await user.click(screen.getByRole("button", { name: "Edit Mentor" }));
    const prompt = await screen.findByRole("alertdialog");
    expect(screen.getByDisplayValue("Nurse Lead")).toBeInTheDocument();
    await user.click(within(prompt).getByRole("button", { name: /discard/i }));
    expect(await screen.findByDisplayValue("Mentor")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Nurse" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /add general job/i }));
    await user.click(screen.getByRole("button", { name: /add general job/i }));
    expect(screen.getAllByRole("button", { name: /^cancel$/i })).toHaveLength(1);
  });

  it("Add Scheduled Job shows Cancel, and Cancel removes the unsaved draft without calling the API", async () => {
    const user = userEvent.setup();
    const department = makeDepartment({
      id: 1,
      orgId: "org-1",
      name: "Nursing",
      type: "scheduled",
    });
    const focusArea = makeFocusArea({
      id: 1,
      orgId: "org-1",
      name: "North",
      departmentId: 1,
    });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
      sortOrder: 0,
    });

    render(
      <JobsSettings
        jobs={[]}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        departments={[department]}
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /add scheduled job/i }));

    // Pristine new draft must offer Cancel, not Discard or Close.
    expect(screen.getByRole("button", { name: /^cancel$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^close$/i })).not.toBeInTheDocument();

    // Type something so the draft is "dirty" — Cancel must still be shown.
    await user.type(screen.getByPlaceholderText("e.g. Supervisor"), "Supervisor");
    expect(screen.getByRole("button", { name: /^cancel$/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^cancel$/i }));

    // Editor closes, no draft row remains, and no save fired.
    expect(screen.queryByPlaceholderText("e.g. Supervisor")).not.toBeInTheDocument();
    expect(upsertJobDefinition).not.toHaveBeenCalled();
  });

  it("hides job abbreviations in name mode", async () => {
    const user = userEvent.setup();
    const department = makeDepartment({
      id: 1,
      orgId: "org-1",
      name: "Nursing",
      type: "scheduled",
    });
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "North", departmentId: 1 });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
    });

    render(
      <JobsSettings
        jobs={[]}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        departments={[department]}
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
        organization={{ ...baseOrganization, shiftDisplayMode: "name" }}
      />,
    );

    await user.click(screen.getByRole("button", { name: /add scheduled job/i }));

    expect(screen.queryByText("GRID ABBR")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("e.g. SUP")).not.toBeInTheDocument();
  });

  it("general jobs clear legacy duration values when fixed times are already set", async () => {
    const user = userEvent.setup();
    const jobs: JobDefinition[] = [
      {
        id: 12,
        orgId: "org-1",
        name: "Office",
        abbr: "OFC",
        showOnGrid: true,
        assignmentMode: "shiftless",
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#E2E8F0",
        border: "#CBD5E1",
        text: "#1E293B",
        defaultStartTime: "08:00",
        defaultEndTime: "12:00",
        defaultDurationHours: 4,
        defaultDurationMinutes: 0,
        sortOrder: 0,
        systemKey: null,
        archivedAt: null,
      },
    ];

    vi.mocked(upsertJobDefinition).mockResolvedValue({
      ...jobs[0]!,
      name: "Office Support",
      defaultDurationHours: null,
      defaultDurationMinutes: null,
    });

    render(
      <JobsSettings
        jobs={jobs}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Office" }));
    await user.type(screen.getByDisplayValue("Office"), " Support");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(upsertJobDefinition).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Office Support",
          defaultStartTime: "08:00",
          defaultEndTime: "12:00",
          defaultDurationHours: null,
          defaultDurationMinutes: null,
        }),
      );
    });
  });

  it("general jobs require a complete fixed time or a duration before saving", async () => {
    const user = userEvent.setup();
    const jobs: JobDefinition[] = [
      {
        id: 12,
        orgId: "org-1",
        name: "Office",
        abbr: "OFC",
        showOnGrid: true,
        assignmentMode: "shiftless",
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#E2E8F0",
        border: "#CBD5E1",
        text: "#1E293B",
        defaultStartTime: "08:00",
        defaultEndTime: null,
        defaultDurationHours: null,
        defaultDurationMinutes: null,
        sortOrder: 0,
        systemKey: null,
        archivedAt: null,
      },
    ];

    vi.mocked(upsertJobDefinition).mockResolvedValue({
      ...jobs[0]!,
      name: "Office Support",
      defaultStartTime: null,
      defaultEndTime: null,
      defaultDurationHours: 8,
      defaultDurationMinutes: 0,
    });

    render(
      <JobsSettings
        jobs={jobs}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Office" }));
    await user.type(screen.getByDisplayValue("Office"), " Support");

    const saveButton = screen.getByRole("button", { name: /^save$/i });
    expect(saveButton).toBeDisabled();
    expect(
      screen.getByText(/choose both a start and an end time, or set a length instead/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Length" }));

    const [hoursInput] = screen.getAllByRole("spinbutton");
    await user.clear(hoursInput!);
    await user.type(hoursInput!, "8");

    expect(saveButton).toBeEnabled();

    await user.click(saveButton);

    await waitFor(() => {
      expect(upsertJobDefinition).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Office Support",
          defaultStartTime: null,
          defaultEndTime: null,
          defaultDurationHours: 8,
          defaultDurationMinutes: 0,
        }),
      );
    });
  });

  it("sorts saved jobs by qualification seniority while keeping unsaved drafts at the end", async () => {
    const user = userEvent.setup();
    const department = makeDepartment({
      id: 1,
      orgId: "org-1",
      name: "Nursing",
      type: "scheduled",
    });
    const focusArea = makeFocusArea({
      id: 1,
      orgId: "org-1",
      name: "North",
      departmentId: 1,
    });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
      sortOrder: 0,
    });
    const roles: NamedItem[] = [
      {
        id: 7,
        orgId: "org-1",
        name: "Supervisor",
        abbr: "SUP",
        isScheduleRole: true,
        sortOrder: 0,
      },
      {
        id: 9,
        orgId: "org-1",
        name: "Mentor",
        abbr: "MEN",
        isScheduleRole: true,
        sortOrder: 2,
      },
    ];
    const certifications: NamedItem[] = [
      {
        id: 1,
        orgId: "org-1",
        name: "CN III",
        abbr: "CN3",
        sortOrder: 0,
      },
    ];
    const jobs: JobDefinition[] = [
      {
        id: 10,
        orgId: "org-1",
        name: "Mentor",
        abbr: "MEN",
        showOnGrid: true,
        assignmentMode: "with_shift",
        focusAreaId: 1,
        focusAreaIds: [1],
        departmentIds: [1],
        applicableShiftIds: [10],
        eligibleRoleIds: [9],
        requiredCertificationIds: [],
        color: "#E2E8F0",
        border: "#CBD5E1",
        text: "#1E293B",
        defaultStartTime: null,
        defaultEndTime: null,
        defaultDurationHours: null,
        defaultDurationMinutes: null,
        sortOrder: 0,
        systemKey: null,
        archivedAt: null,
      },
      {
        id: 11,
        orgId: "org-1",
        name: "Supervisor",
        abbr: "SUP",
        showOnGrid: true,
        assignmentMode: "with_shift",
        focusAreaId: 1,
        focusAreaIds: [1],
        departmentIds: [1],
        applicableShiftIds: [10],
        eligibleRoleIds: [7],
        requiredCertificationIds: [],
        color: "#E2E8F0",
        border: "#CBD5E1",
        text: "#1E293B",
        defaultStartTime: null,
        defaultEndTime: null,
        defaultDurationHours: null,
        defaultDurationMinutes: null,
        sortOrder: 1,
        systemKey: null,
        archivedAt: null,
      },
      {
        id: 12,
        orgId: "org-1",
        name: "Office",
        abbr: "OFC",
        showOnGrid: true,
        assignmentMode: "shiftless",
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#E2E8F0",
        border: "#CBD5E1",
        text: "#1E293B",
        defaultStartTime: null,
        defaultEndTime: null,
        defaultDurationHours: null,
        defaultDurationMinutes: null,
        sortOrder: 0,
        systemKey: null,
        archivedAt: null,
      },
      {
        id: 13,
        orgId: "org-1",
        name: "Charge Nurse",
        abbr: "CN",
        showOnGrid: true,
        assignmentMode: "shiftless",
        eligibleRoleIds: [],
        requiredCertificationIds: [1],
        color: "#E2E8F0",
        border: "#CBD5E1",
        text: "#1E293B",
        defaultStartTime: null,
        defaultEndTime: null,
        defaultDurationHours: null,
        defaultDurationMinutes: null,
        sortOrder: 1,
        systemKey: null,
        archivedAt: null,
      },
    ];

    render(
      <JobsSettings
        jobs={jobs}
        orgId="org-1"
        orgRoles={roles}
        certifications={certifications}
        departments={[department]}
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    const supervisorRow = screen.getByRole("button", { name: "Edit Supervisor" });
    const mentorRow = screen.getByRole("button", { name: "Edit Mentor" });
    const chargeNurseRow = screen.getByRole("button", { name: "Edit Charge Nurse" });
    const officeRow = screen.getByRole("button", { name: "Edit Office" });

    expect(
      supervisorRow.compareDocumentPosition(mentorRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      mentorRow.compareDocumentPosition(chargeNurseRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      chargeNurseRow.compareDocumentPosition(officeRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /add scheduled job/i }));
    await user.type(screen.getByPlaceholderText("e.g. Supervisor"), "Draft Lead");
    await user.type(screen.getByPlaceholderText("e.g. SUP"), "DRF");

    const draftRow = screen.getByDisplayValue("Draft Lead");
    expect(
      mentorRow.compareDocumentPosition(draftRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  // A new scheduled job starts with no placement; the scheduler picks the
  // department, its focus areas and the shifts in that order.
  async function pickPlacement(
    user: ReturnType<typeof userEvent.setup>,
    labels: { departments: RegExp[]; focusAreas: RegExp[]; shifts: RegExp[] },
  ) {
    for (const name of [...labels.departments, ...labels.focusAreas]) {
      await user.click(screen.getByRole("button", { name }));
    }
    for (const name of labels.shifts) await user.click(screen.getByRole("checkbox", { name }));
  }

  it("starts a new scheduled job with nothing placed and only requires picks when narrowed to specific shifts", async () => {
    const user = userEvent.setup();
    const department = makeDepartment({
      id: 1,
      orgId: "org-1",
      name: "Nursing",
      type: "scheduled",
    });
    const focusArea = makeFocusArea({
      id: 1,
      orgId: "org-1",
      name: "North",
      departmentId: 1,
    });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
      sortOrder: 0,
    });

    render(
      <JobsSettings
        jobs={[]}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        departments={[department]}
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /add scheduled job/i }));

    const saveButton = screen.getByRole("button", { name: /^save$/i });
    expect(saveButton).toBeDisabled();
    expect(screen.getByRole("button", { name: "Nursing", pressed: false })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "North" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Day Shift" })).not.toBeInTheDocument();

    await pickPlacement(user, {
      departments: [/^Nursing$/i],
      focusAreas: [],
      shifts: [/^Day Shift$/i],
    });
    expect(screen.getByRole("button", { name: "Nursing", pressed: true })).toBeInTheDocument();
    // Its only area comes with it, so there is nothing more to choose.
    expect(screen.queryByRole("button", { name: "North" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Day Shift" })).toBeChecked();

    await user.type(screen.getByPlaceholderText("e.g. Supervisor"), "Supervisor");
    await user.type(screen.getByPlaceholderText("e.g. SUP"), "SUP");

    expect(saveButton).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Nursing" }));
    expect(saveButton).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Nursing" }));
    expect(saveButton).toBeDisabled();

    await user.click(screen.getByRole("checkbox", { name: "Day Shift" }));
    expect(saveButton).toBeEnabled();
  });

  it("scheduled jobs only show focus areas from the selected scheduled departments and can narrow into them", async () => {
    const user = userEvent.setup();
    const departments: Department[] = [
      makeDepartment({
        id: 1,
        orgId: "org-1",
        name: "Nursing",
        type: "scheduled",
      }),
      makeDepartment({
        id: 2,
        orgId: "org-1",
        name: "Specialty",
        type: "scheduled",
        sortOrder: 1,
      }),
    ];
    const focusAreas = [
      makeFocusArea({ id: 1, orgId: "org-1", name: "North", departmentId: 1 }),
      makeFocusArea({
        id: 2,
        orgId: "org-1",
        name: "South",
        departmentId: 1,
        sortOrder: 1,
      }),
      makeFocusArea({
        id: 3,
        orgId: "org-1",
        name: "East",
        departmentId: 2,
        sortOrder: 2,
      }),
    ];
    const shiftCategories = [
      makeShiftCategory({
        id: 10,
        orgId: "org-1",
        name: "Day Shift",
        abbr: "D",
        focusAreaId: 1,
      }),
      makeShiftCategory({
        id: 11,
        orgId: "org-1",
        name: "Night Shift",
        abbr: "N",
        focusAreaId: 2,
        sortOrder: 1,
      }),
      makeShiftCategory({
        id: 12,
        orgId: "org-1",
        name: "Evening Shift",
        abbr: "E",
        focusAreaId: 3,
        sortOrder: 2,
      }),
    ];

    render(
      <JobsSettings
        jobs={[]}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        departments={departments}
        focusAreas={focusAreas}
        shiftCategories={shiftCategories}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /add scheduled job/i }));
    await user.type(screen.getByPlaceholderText("e.g. Supervisor"), "Supervisor");
    await user.type(screen.getByPlaceholderText("e.g. SUP"), "SUP");
    await pickPlacement(user, {
      departments: [/^Nursing$/i],
      focusAreas: [/^North$/i, /^South$/i],
      shifts: [/^Day Shift$/i, /^Night Shift$/i],
    });

    const saveButton = screen.getByRole("button", { name: /^save$/i });
    expect(saveButton).toBeEnabled();
    expect(screen.getByRole("button", { name: "North" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "South" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "East" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Day Shift" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Night Shift" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Evening Shift" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "South" }));
    expect(saveButton).toBeEnabled();
    expect(screen.queryByRole("checkbox", { name: "Night Shift" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Specialty" }));
    expect(screen.queryByRole("button", { name: "East" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Night Shift" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Evening Shift" })).not.toBeChecked();

    await user.click(screen.getByRole("checkbox", { name: "Evening Shift" }));
    expect(screen.getByRole("checkbox", { name: "Evening Shift" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: /^Which shifts it is worked on/ }));
    expect(screen.getByText("2 of 2 shifts")).toBeInTheDocument();
  });

  it("select all only changes the current placement container and leaves downstream picks explicit", async () => {
    const user = userEvent.setup();
    const departments: Department[] = [
      makeDepartment({
        id: 1,
        orgId: "org-1",
        name: "Nursing",
        type: "scheduled",
      }),
      makeDepartment({
        id: 2,
        orgId: "org-1",
        name: "Specialty",
        type: "scheduled",
        sortOrder: 1,
      }),
    ];
    const focusAreas = [
      makeFocusArea({ id: 1, orgId: "org-1", name: "North", departmentId: 1 }),
      makeFocusArea({
        id: 2,
        orgId: "org-1",
        name: "South",
        departmentId: 1,
        sortOrder: 1,
      }),
      makeFocusArea({
        id: 3,
        orgId: "org-1",
        name: "East",
        departmentId: 2,
        sortOrder: 2,
      }),
    ];
    const shiftCategories = [
      makeShiftCategory({
        id: 10,
        orgId: "org-1",
        name: "Day Shift",
        abbr: "D",
        focusAreaId: 1,
      }),
      makeShiftCategory({
        id: 11,
        orgId: "org-1",
        name: "Night Shift",
        abbr: "N",
        focusAreaId: 2,
        sortOrder: 1,
      }),
      makeShiftCategory({
        id: 12,
        orgId: "org-1",
        name: "Evening Shift",
        abbr: "E",
        focusAreaId: 3,
        sortOrder: 2,
      }),
    ];

    render(
      <JobsSettings
        jobs={[]}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        departments={departments}
        focusAreas={focusAreas}
        shiftCategories={shiftCategories}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /add scheduled job/i }));
    await user.type(screen.getByPlaceholderText("e.g. Supervisor"), "Supervisor");
    await user.type(screen.getByPlaceholderText("e.g. SUP"), "SUP");
    await pickPlacement(user, {
      departments: [/^Nursing$/i],
      focusAreas: [/^North$/i],
      shifts: [/^Day Shift$/i],
    });

    await user.click(screen.getByRole("button", { name: "Select all departments" }));
    expect(screen.getByRole("button", { name: "South", pressed: false })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Night Shift" })).not.toBeInTheDocument();
    // Specialty has one area, so it came with the department; its shift is still a choice.
    expect(screen.getByRole("checkbox", { name: "Evening Shift" })).not.toBeChecked();

    await user.click(screen.getByRole("button", { name: /^Select all (?!departments)/ }));
    expect(screen.getByRole("button", { name: "South", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Night Shift" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Evening Shift" })).not.toBeChecked();

    await user.click(screen.getByRole("checkbox", { name: "Select all shifts" }));
    expect(screen.getByRole("checkbox", { name: "Evening Shift" })).toBeChecked();
  });

  it("scheduled jobs inherit shift times until one is changed, and go back to them", async () => {
    const user = userEvent.setup();
    const department = makeDepartment({
      id: 1,
      orgId: "org-1",
      name: "Nursing",
      type: "scheduled",
    });
    const focusArea = makeFocusArea({
      id: 1,
      orgId: "org-1",
      name: "North",
      departmentId: 1,
    });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
      sortOrder: 0,
      startTime: "07:00",
      endTime: "15:00",
    });

    render(
      <JobsSettings
        jobs={[]}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        departments={[department]}
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /add scheduled job/i }));
    await user.type(screen.getByPlaceholderText("e.g. Supervisor"), "Supervisor");
    await user.type(screen.getByPlaceholderText("e.g. SUP"), "SUP");
    await pickPlacement(user, {
      departments: [/^Nursing$/i],
      focusAreas: [],
      shifts: [/^Day Shift/i],
    });

    expect(screen.getByRole("button", { name: "Day Shift starts, hour: 7" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Reset to shift time/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Day Shift starts, hour: 7" }));
    await user.click(await screen.findByRole("option", { name: "9" }));

    expect(screen.getByRole("button", { name: "Day Shift starts, hour: 9" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i, hidden: true })).toBeEnabled();

    await user.keyboard("{Escape}");
    await user.click(
      screen.getByRole("button", {
        name: "Reset to shift time, 7:00 AM - 3:00 PM, for Day Shift",
      }),
    );
    expect(screen.getByRole("button", { name: "Day Shift starts, hour: 7" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Reset to shift time/ })).not.toBeInTheDocument();
  });

  it.each([
    { mode: "code" as const, shift: "D", jobLabel: "SUP", hidden: ["Day Shift", "Supervisor"] },
    { mode: "name" as const, shift: "Day Shift", jobLabel: "Supervisor", hidden: ["D", "SUP"] },
  ])(
    "scheduled job previews follow the $mode display mode",
    async ({ mode, shift, jobLabel, hidden }) => {
      const user = userEvent.setup();
      const department = makeDepartment({
        id: 1,
        orgId: "org-1",
        name: "Nursing",
        type: "scheduled",
      });
      const focusArea = makeFocusArea({
        id: 1,
        orgId: "org-1",
        name: "North",
        departmentId: 1,
      });
      const shiftCategory = makeShiftCategory({
        id: 10,
        orgId: "org-1",
        name: "Day Shift",
        abbr: "D",
        focusAreaId: 1,
        sortOrder: 0,
        startTime: "07:00",
        endTime: "15:00",
      });
      const job: JobDefinition = {
        id: 22,
        orgId: "org-1",
        name: "Supervisor",
        abbr: "SUP",
        showOnGrid: true,
        assignmentMode: "with_shift",
        focusAreaId: 1,
        focusAreaIds: [1],
        departmentIds: [1],
        applicableShiftIds: [10],
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#E2E8F0",
        border: "#CBD5E1",
        text: "#475569",
        shiftTimeOverrides: {},
        shiftColorOverrides: {},
        defaultStartTime: null,
        defaultEndTime: null,
        defaultDurationHours: null,
        defaultDurationMinutes: null,
        sortOrder: 0,
        systemKey: null,
        archivedAt: null,
      };

      render(
        <JobsSettings
          jobs={[job]}
          orgId="org-1"
          orgRoles={[]}
          certifications={[]}
          departments={[department]}
          focusAreas={[focusArea]}
          shiftCategories={[shiftCategory]}
          roleLabel="Roles"
          certificationLabel="Certifications"
          onChange={vi.fn()}
          canManageScheduleDefinitions
          organization={{ ...baseOrganization, shiftDisplayMode: mode }}
        />,
      );

      // The Shift only row and the job's own.
      expect(screen.getAllByText("North")).toHaveLength(2);
      expect(screen.getAllByText("Anyone")).toHaveLength(2);
      await user.click(screen.getByRole("button", { name: "Edit Supervisor" }));

      const preview = document.querySelector<HTMLElement>('[data-job-shift-preview="10"]');
      expect(preview).not.toBeNull();
      expect(within(preview!).getByText(shift)).toBeInTheDocument();
      expect(within(preview!).getByText(jobLabel)).toBeInTheDocument();
      for (const text of hidden) {
        expect(within(preview!).queryByText(text)).not.toBeInTheDocument();
      }
    },
  );

  it("the Shift only preview shows just the shift", async () => {
    const user = userEvent.setup();
    const department = makeDepartment({
      id: 1,
      orgId: "org-1",
      name: "Nursing",
      type: "scheduled",
    });
    const focusArea = makeFocusArea({
      id: 1,
      orgId: "org-1",
      name: "North",
      departmentId: 1,
    });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Day Shift",
      abbr: "D",
      focusAreaId: 1,
      sortOrder: 0,
      startTime: "07:00",
      endTime: "15:00",
    });
    const defaultShiftJob: JobDefinition = {
      id: 22,
      orgId: "org-1",
      name: "Default shift job",
      abbr: "SHIFT",
      showOnGrid: false,
      assignmentMode: "with_shift",
      focusAreaId: 1,
      focusAreaIds: [1],
      departmentIds: [1],
      applicableShiftIds: [10],
      eligibleRoleIds: [],
      requiredCertificationIds: [],
      color: "#E2E8F0",
      border: "#CBD5E1",
      text: "#475569",
      shiftTimeOverrides: {},
      shiftColorOverrides: {},
      defaultStartTime: null,
      defaultEndTime: null,
      defaultDurationHours: null,
      defaultDurationMinutes: null,
      sortOrder: -1000,
      systemKey: DEFAULT_SHIFT_JOB_SYSTEM_KEY,
      archivedAt: null,
    };

    render(
      <JobsSettings
        jobs={[defaultShiftJob]}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        departments={[department]}
        focusAreas={[focusArea]}
        shiftCategories={[shiftCategory]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    expect(screen.queryByText("Default shift job")).not.toBeInTheDocument();
    expect(screen.getByText("Allow shifts without a job")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit Shift only" }));

    const preview = document.querySelector<HTMLElement>('[data-job-shift-preview="10"]');
    expect(preview).not.toBeNull();
    expect(within(preview!).getByText(/^D$/)).toBeInTheDocument();
    expect(within(preview!).queryByText(/^SHIFT$/)).not.toBeInTheDocument();
    expect(within(preview!).queryByText(/^Default shift job$/)).not.toBeInTheDocument();
  });

  function renderJobsWithSwitch(defaultShiftEnabled: boolean) {
    render(
      <JobsSettings
        jobs={[]}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        departments={[]}
        focusAreas={[]}
        shiftCategories={[]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        organization={{ ...baseOrganization, defaultShiftEnabled }}
        onOrganizationSave={vi.fn()}
        canManageScheduleDefinitions
      />,
    );
    return screen.getByRole("switch", { name: "Allow shifts without a job" });
  }

  it("allows shifts without a job at once", async () => {
    const user = userEvent.setup();
    vi.mocked(updateOrganizationSettings).mockResolvedValue(baseOrganization);
    const toggle = renderJobsWithSwitch(false);

    await user.click(toggle);

    expect(saveOrganizationSettingsWithRecovery).toHaveBeenCalledWith(
      expect.objectContaining({ input: expect.objectContaining({ defaultShiftEnabled: true }) }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-checked", "true");
  });

  it("puts the switch back when allowing shifts without a job fails", async () => {
    const user = userEvent.setup();
    vi.mocked(saveOrganizationSettingsWithRecovery).mockRejectedValue(new Error("offline"));
    const toggle = renderJobsWithSwitch(false);

    await user.click(toggle);

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  it("asks before requiring a job on every shift", async () => {
    const user = userEvent.setup();
    vi.mocked(updateOrganizationSettings).mockResolvedValue({
      ...baseOrganization,
      defaultShiftEnabled: false,
    });
    const toggle = renderJobsWithSwitch(true);

    await user.click(toggle);

    expect(screen.getByText("Require a job on every shift?")).toBeInTheDocument();
    expect(saveOrganizationSettingsWithRecovery).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Require a job" }));

    expect(saveOrganizationSettingsWithRecovery).toHaveBeenCalledWith(
      expect.objectContaining({ input: expect.objectContaining({ defaultShiftEnabled: false }) }),
    );
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
  });

  it("scheduled jobs can override one shift while still applying to all matching shifts", async () => {
    const user = userEvent.setup();
    const department = makeDepartment({
      id: 1,
      orgId: "org-1",
      name: "Nursing",
      type: "scheduled",
    });
    const focusArea = makeFocusArea({
      id: 1,
      orgId: "org-1",
      name: "North",
      departmentId: 1,
    });
    const shiftCategories = [
      makeShiftCategory({
        id: 10,
        orgId: "org-1",
        name: "Day Shift",
        abbr: "D",
        focusAreaId: 1,
        sortOrder: 0,
        startTime: "07:00",
        endTime: "15:00",
      }),
      makeShiftCategory({
        id: 11,
        orgId: "org-1",
        name: "Night Shift",
        abbr: "N",
        focusAreaId: 1,
        sortOrder: 1,
        startTime: "23:00",
        endTime: "07:00",
        color: "#BFDBFE",
      }),
    ];

    vi.mocked(upsertJobDefinition).mockResolvedValue({
      id: 100,
      orgId: "org-1",
      name: "Supervisor",
      abbr: "SUP",
      showOnGrid: true,
      assignmentMode: "with_shift",
      focusAreaId: 1,
      focusAreaIds: [1],
      departmentIds: [],
      applicableShiftIds: [],
      eligibleRoleIds: [],
      requiredCertificationIds: [],
      color: "",
      border: "",
      text: "",
      shiftTimeOverrides: {
        "11": {
          startTime: "23:00",
          endTime: "07:00",
        },
      },
      shiftColorOverrides: {
        "11": "#BFDBFE",
      },
      defaultStartTime: null,
      defaultEndTime: null,
      defaultDurationHours: null,
      defaultDurationMinutes: null,
      sortOrder: 0,
      systemKey: null,
      archivedAt: null,
    });

    render(
      <JobsSettings
        jobs={[]}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        departments={[department]}
        focusAreas={[focusArea]}
        shiftCategories={shiftCategories}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /add scheduled job/i }));
    await user.type(screen.getByPlaceholderText("e.g. Supervisor"), "Supervisor");
    await user.type(screen.getByPlaceholderText("e.g. SUP"), "SUP");
    await pickPlacement(user, {
      departments: [/^Nursing$/i],
      focusAreas: [],
      shifts: [/^Day Shift/i, /^Night Shift/i],
    });

    await user.click(screen.getByRole("button", { name: "Night Shift ends, hour: 7" }));
    await user.click(await screen.findByRole("option", { name: "8" }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: /^Color for Night Shift:/ }));
    await user.click(await screen.findByRole("button", { name: /^slate$/i }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(upsertJobDefinition).toHaveBeenCalledWith(
        expect.objectContaining({
          // A new job asks for either list; an existing one keeps its own rule.
          eligibilityMode: "or",
          focusAreaIds: [1],
          color: "",
          border: "",
          text: "",
          shiftTimeOverrides: {
            "11": {
              startTime: "23:00",
              endTime: "08:00",
            },
          },
          shiftColorOverrides: {
            "11": "#E2E8F0",
          },
        }),
      );
    });
  });

  it("Add Absence Type shows Cancel on a pristine new row, and Cancel removes the draft", async () => {
    const user = userEvent.setup();

    render(
      <AbsenceTypesSettings
        absenceTypes={[]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
        shiftDisplayMode="code"
      />,
    );

    await user.click(screen.getByRole("button", { name: /^add absence type/i }));

    expect(screen.getByRole("button", { name: /^cancel$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^discard$/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^cancel$/i }));

    expect(screen.queryByPlaceholderText("e.g. Vacation")).not.toBeInTheDocument();
  });

  it("absence type editors disable Save until there is a real persisted-value change", async () => {
    const user = userEvent.setup();
    const absenceTypes: AbsenceType[] = [
      {
        id: 2,
        orgId: "org-1",
        label: "VAC",
        name: "Vacation",
        color: "#E2E8F0",
        border: "transparent",
        text: "#1E293B",
        sortOrder: 0,
        archivedAt: null,
      },
    ];

    render(
      <AbsenceTypesSettings
        absenceTypes={absenceTypes}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
        shiftDisplayMode="code"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Vacation" }));

    const saveButton = screen.getByRole("button", { name: /^save$/i });
    expect(saveButton).toBeDisabled();

    const nameInput = screen.getByDisplayValue("Vacation");
    await user.type(nameInput, "   ");
    expect(saveButton).toBeDisabled();

    await user.clear(nameInput);
    await user.type(nameInput, "Vacation Leave");
    expect(saveButton).toBeEnabled();
  });

  it("custom labels block invalid text before save", async () => {
    const user = userEvent.setup();

    render(<OrganizationLabels organization={baseOrganization} onSave={vi.fn()} />);

    const input = screen.getByDisplayValue("Focus Areas");
    await user.clear(input);
    await user.type(input, "https://units.example");

    expect(screen.getByText("Schedule area label cannot contain a URL")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    expect(updateOrganizationSettings).not.toHaveBeenCalled();
  });

  it("string list settings block invalid names before save", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <StringListSettings
        label="Roles"
        items={[{ id: 1, orgId: "org-1", name: "Charge Nurse", abbr: "CN", sortOrder: 0 }]}
        onSave={onSave}
        placeholder="Role"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Charge Nurse" }));
    const input = screen.getByDisplayValue("Charge Nurse");
    await user.clear(input);
    await user.type(input, "https://bad.example");

    expect(screen.getByText("Name cannot contain a URL")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("department settings block invalid department names before save", async () => {
    const user = userEvent.setup();

    render(
      <DepartmentsSettings
        departments={[
          {
            id: 1,
            orgId: "org-1",
            name: "North",
            abbr: "North",
            type: "scheduled",
            sortOrder: 0,
            archivedAt: null,
          },
        ]}
        focusAreas={[]}
        orgId="org-1"
        focusAreaLabel="Focus Areas"
        departmentLabel="Departments"
        canManageFocusAreas
        onDepartmentsChange={vi.fn()}
        onFocusAreasChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit North" }));
    const input = screen.getByDisplayValue("North");
    await user.clear(input);
    await user.type(input, "www.bad.example");

    expect(screen.getByText("Department name cannot contain a URL")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    expect(saveDepartments).not.toHaveBeenCalled();
  });

  it("indicator settings block invalid names before save", async () => {
    const user = userEvent.setup();
    const indicator: IndicatorType = {
      id: 1,
      orgId: "org-1",
      name: "Readings",
      color: "#ff0000",
      sortOrder: 0,
    };

    render(
      <Indicators
        indicatorTypes={[indicator]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageIndicatorTypes
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Readings" }));
    const input = screen.getByDisplayValue("Readings");
    await user.clear(input);
    await user.type(input, "https://bad.example");

    expect(screen.getByText("Schedule note name cannot contain a URL")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    expect(upsertIndicatorType).not.toHaveBeenCalled();
  });

  it("shift category settings block invalid names before save", async () => {
    const user = userEvent.setup();
    const focusArea = makeFocusArea({ id: 1, orgId: "org-1", name: "ICU" });
    const shiftCategory = makeShiftCategory({
      id: 10,
      orgId: "org-1",
      name: "Days",
      abbr: "D",
      focusAreaId: 1,
    });

    render(
      <ShiftCategoriesSettings
        shiftCategories={[shiftCategory]}
        focusAreas={[focusArea]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: /^edit /i }));
    const input = screen.getByDisplayValue("Days");
    await user.clear(input);
    await user.type(input, "https://bad.example");

    expect(screen.getByText("Shift name cannot contain a URL")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    expect(upsertShiftCategory).not.toHaveBeenCalled();
  });

  it("job settings block invalid names before save", async () => {
    const user = userEvent.setup();
    const jobs: JobDefinition[] = [
      {
        id: 12,
        orgId: "org-1",
        name: "Office",
        abbr: "OFC",
        showOnGrid: true,
        assignmentMode: "shiftless",
        eligibleRoleIds: [],
        requiredCertificationIds: [],
        color: "#E2E8F0",
        border: "#CBD5E1",
        text: "#1E293B",
        defaultStartTime: null,
        defaultEndTime: null,
        defaultDurationHours: 4,
        defaultDurationMinutes: 0,
        sortOrder: 0,
        systemKey: null,
        archivedAt: null,
      },
    ];

    render(
      <JobsSettings
        jobs={jobs}
        orgId="org-1"
        orgRoles={[]}
        certifications={[]}
        roleLabel="Roles"
        certificationLabel="Certifications"
        onChange={vi.fn()}
        canManageScheduleDefinitions
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Office" }));
    const input = screen.getByDisplayValue("Office");
    await user.clear(input);
    await user.type(input, "https://bad.example");

    expect(screen.getByText("Job name cannot contain a URL")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    expect(upsertJobDefinition).not.toHaveBeenCalled();
  });

  it("absence type settings block invalid names before save", async () => {
    const user = userEvent.setup();
    const absenceTypes: AbsenceType[] = [
      {
        id: 2,
        orgId: "org-1",
        label: "VAC",
        name: "Vacation",
        color: "#E2E8F0",
        border: "transparent",
        text: "#1E293B",
        sortOrder: 0,
        archivedAt: null,
      },
    ];

    render(
      <AbsenceTypesSettings
        absenceTypes={absenceTypes}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
        shiftDisplayMode="code"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit Vacation" }));
    const input = screen.getByDisplayValue("Vacation");
    await user.clear(input);
    await user.type(input, "https://bad.example");

    expect(screen.getByText("Absence name cannot contain a URL")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
  });
});
