import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SuperAdminDashboard from "@/components/dashboard/SuperAdminDashboard";
import type { DashboardContentProps } from "@/components/dashboard/DashboardContentProps";

function makeProps(overrides: Partial<DashboardContentProps> = {}): DashboardContentProps {
  const props = {
    absenceTypeById: new Map(),
    assignmentById: new Map(),
    activeEmployees: [],
    activityItems: [],
    coverageRequirements: [{ id: 1 }],
    hasCoverageRequirements: true,
    currentEmpId: "emp-1",
    currentHours: [],
    currentPeriodShifts: {},
    periodDates: [new Date("2026-05-11T00:00:00")],
    focusAreas: [{ id: 1, name: "Front Desk" }],
    isMobile: false,
    onExpandPanel: vi.fn(),
    openShifts: [],
    org: { id: "org-1", focusAreaLabel: "Wing" },
    overtimeThreshold: 80,
    permissions: { canManageCoverageRequirements: true },
    periodLabel: "this week",
    publishedWindowState: "published",
    sectionCoverage: [],
    shiftCategories: [],
    assignmentNameMap: new Map(),
    draftNewCount: 0,
    draftModifiedCount: 0,
    draftDeletedCount: 0,
    shiftRequests: { pendingApproval: [], resolve: vi.fn() },
  } as unknown as DashboardContentProps;

  return { ...props, ...overrides };
}

describe("SuperAdminDashboard", () => {
  it("renders the org-wide cards, with the own week left to the Home card (61d)", () => {
    render(<SuperAdminDashboard {...makeProps()} />);

    expect(screen.queryByTestId("my-schedule-row")).not.toBeInTheDocument();
    expect(screen.getByText("Coverage by wing")).toBeInTheDocument();
    expect(screen.getByText("Open shifts")).toBeInTheDocument();
  });

  it("lists unpublished drafts under Needs you, as the old summary did (61d)", () => {
    render(<SuperAdminDashboard {...makeProps({ draftNewCount: 2, draftModifiedCount: 1 })} />);

    expect(screen.getByText("3 unpublished changes")).toBeInTheDocument();
  });

  it("stacks the card-row grids to one column at tablet widths", () => {
    const { container } = render(<SuperAdminDashboard {...makeProps({ isTablet: true })} />);

    const gridRows = Array.from(container.querySelectorAll<HTMLDivElement>("div")).filter(
      (el) => el.style.display === "grid" && el.style.gap === "var(--dg-space-lg)",
    );
    expect(gridRows.length).toBeGreaterThan(0);
    for (const row of gridRows) {
      expect(row.style.gridTemplateColumns).toBe("1fr");
    }
  });

  it("omits the my-schedule row when the admin has no linked employee", () => {
    render(<SuperAdminDashboard {...makeProps({ currentEmpId: null })} />);

    expect(screen.queryByTestId("my-schedule-row")).not.toBeInTheDocument();
  });

  it("hides the schedule card for a management-only super admin", () => {
    render(
      <SuperAdminDashboard
        {...makeProps({
          permissions: {
            canManageCoverageRequirements: true,
            isManagementUser: true,
            isOnSchedule: false,
          } as unknown as DashboardContentProps["permissions"],
        })}
      />,
    );

    expect(screen.queryByTestId("my-schedule-row")).not.toBeInTheDocument();
  });

  it("leaves the super admin's own week to the Home card, even when they are scheduled (61d)", () => {
    render(
      <SuperAdminDashboard
        {...makeProps({
          permissions: {
            canManageCoverageRequirements: true,
            isManagementUser: true,
            isOnSchedule: true,
          } as unknown as DashboardContentProps["permissions"],
        })}
      />,
    );

    expect(screen.queryByTestId("my-schedule-row")).not.toBeInTheDocument();
  });
});
