import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

let currentSection = "schedule-absence-types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => ({
    get: (key: string) => (key === "section" ? currentSection : null),
  }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
    replace: _replace,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    replace?: boolean;
    [key: string]: unknown;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/MobileSubNavContext", () => ({
  useSetMobileSubNav: () => undefined,
}));

vi.mock("@/components/ui/sidebar", () => {
  const React = require("react") as typeof import("react");

  const passthrough = ({
    children,
    className,
    style,
  }: {
    children?: React.ReactNode;
    className?: string;
    style?: React.CSSProperties;
  }) => (
    <div className={className} style={style}>
      {children}
    </div>
  );

  return {
    SidebarProvider: passthrough,
    Sidebar: passthrough,
    SidebarContent: passthrough,
    SidebarGroup: passthrough,
    SidebarGroupLabel: passthrough,
    SidebarGroupContent: passthrough,
    SidebarMenu: passthrough,
    SidebarMenuItem: passthrough,
    SidebarFooter: passthrough,
    SidebarMenuButton: ({
      render,
      children,
    }: {
      render?: React.ReactElement;
      children?: React.ReactNode;
    }) =>
      render ? (
        React.cloneElement(render, undefined, children)
      ) : (
        <button type="button">{children}</button>
      ),
  };
});

vi.mock("@/components/settings/OrganizationGeneral", () => ({
  default: () => <div>Organization general</div>,
}));

vi.mock("@/components/settings/OrganizationLabels", () => ({
  default: () => <div>Organization labels</div>,
}));

vi.mock("@/components/settings/BillingSettings", () => ({
  default: () => <div>Billing settings</div>,
}));

vi.mock("@/components/settings/DisplayMode", () => ({
  default: () => <div>Display mode</div>,
}));

vi.mock("@/components/settings/ScheduleRules", () => ({
  default: () => <div>Schedule rules</div>,
}));

vi.mock("@/components/settings/ShiftCategories", () => ({
  default: () => <div>Shift categories</div>,
}));

vi.mock("@/components/settings/Jobs", () => ({
  default: () => <div>Jobs</div>,
}));

vi.mock("@/components/settings/AbsenceTypes", () => ({
  default: () => <div>Absence types</div>,
}));

vi.mock("@/components/settings/Coverage", () => ({
  default: () => <div>Coverage</div>,
}));

vi.mock("@/components/settings/StringListSettings", () => ({
  default: ({ onSave }: { onSave: (items: never[], hardDeleteIds: number[]) => Promise<void> }) => (
    <button type="button" onClick={() => void onSave([], []).catch(() => {})}>
      Save the list
    </button>
  ),
}));

vi.mock("@/components/settings/DepartmentsSettings", () => ({
  default: () => <div>Departments</div>,
}));

vi.mock("@/components/settings/Indicators", () => ({
  default: () => <div>Indicators</div>,
}));

vi.mock("@/features/settings/client", () => ({
  checkCertificationDependencies: vi.fn(),
  checkRoleDependencies: vi.fn(),
  saveCertifications: vi.fn(),
  saveOrganizationRoles: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import SettingsPage from "@/components/settings/SettingsPage";
import { saveCertifications, saveOrganizationRoles } from "@/features/settings/client";
import { toast } from "sonner";

vi.mock("@/features/billing/queries", () => ({
  organizationBillingQueryOptions: (orgId: string) => ({
    queryKey: ["org", orgId, "billing"],
    queryFn: async () => ({ billingAccess: { state: "active" } }),
  }),
}));

function renderSettings(props: React.ComponentProps<typeof SettingsPage>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SettingsPage {...props} />
    </QueryClientProvider>,
  );
}

const organization = {
  id: "org-1",
  focusAreaLabel: "Units",
  certificationLabel: "Certifications",
  roleLabel: "Roles",
  departmentLabel: "Scheduled Departments",
  shiftDisplayMode: "name",
  updatedAt: "2026-01-01T00:00:00.000Z",
} as const;

const baseProps = {
  organization: organization as never,
  focusAreas: [],
  shiftCategories: [],
  jobs: [],
  indicatorTypes: [],
  certifications: [],
  orgRoles: [],
  departments: [],
  coverageRequirements: [],
  absenceTypes: [],
  onOrganizationSave: vi.fn(),
  onFocusAreasChange: vi.fn(),
  onShiftCategoriesChange: vi.fn(),
  onJobsChange: vi.fn(),
  onIndicatorTypesChange: vi.fn(),
  onCertificationsChange: vi.fn(),
  onOrgRolesChange: vi.fn(),
  onDepartmentsChange: vi.fn(),
  onCoverageRequirementsChange: vi.fn(),
  onAbsenceTypesChange: vi.fn(),
  canManageOrg: true,
  canAccessSettings: true,
  isSuperAdmin: true,
  isGridmaster: false,
  canManageOrgLabels: true,
  canViewOrgLabels: true,
  canManageFocusAreas: true,
  canViewFocusAreas: true,
  canManageScheduleDefinitions: true,
  canViewScheduleDefinitions: true,
  canManageIndicatorTypes: true,
  canViewIndicatorTypes: true,
  canManageOrgSettings: true,
  canManageCoverageRequirements: true,
  canViewCoverageRequirements: true,
};

describe("SettingsPage title help", () => {
  beforeEach(() => {
    currentSection = "schedule-absence-types";
    localStorage.clear();
  });

  it("renders the shared heading label as visible copy instead of a help button", () => {
    renderSettings(baseProps);

    expect(screen.getByText("Reasons someone is off, like sick or vacation.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Help" })).not.toBeInTheDocument();
  });

  it("does not render a shared help hint for sections without title help", () => {
    currentSection = "org-general";

    renderSettings(baseProps);

    expect(
      screen.queryByText("Reasons someone is off, like sick or vacation."),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Help" })).not.toBeInTheDocument();
  });

  it("keeps the footer navigation group label visible", () => {
    renderSettings(baseProps);

    expect(screen.getByText("Danger Zone")).toBeInTheDocument();
  });

  it.each([
    ["staff-roles", saveOrganizationRoles, "Positions saved", "Couldn't save the positions."],
    ["staff-certifications", saveCertifications, "Skills saved", "Couldn't save the skills."],
  ])(
    "says how a %s save went in the organization's own word",
    async (section, save, ok, failed) => {
      currentSection = section;
      renderSettings({
        ...baseProps,
        organization: {
          ...organization,
          roleLabel: "Positions",
          certificationLabel: "Skills",
        } as never,
      });
      const saveList = await screen.findByRole("button", { name: "Save the list" });

      vi.mocked(save).mockResolvedValueOnce([]);
      fireEvent.click(saveList);
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith(ok));

      vi.mocked(save).mockRejectedValueOnce(new Error("nope"));
      fireEvent.click(saveList);
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(`${failed} Try again.`));
    },
  );
});
