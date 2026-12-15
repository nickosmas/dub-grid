import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import CoverageByAreaCard from "@/components/dashboard/team/CoverageByAreaCard";
import ShortShiftsCard from "@/components/dashboard/team/ShortShiftsCard";
import TeamHoursCard from "@/components/dashboard/team/TeamHoursCard";
import type { OpenShift, SectionCoverage } from "@/lib/dashboard-stats";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const dateKeys = Array.from({ length: 14 }, (_, i) => `2026-05-${String(10 + i).padStart(2, "0")}`);

const frontDesk: SectionCoverage = {
  daily: [
    {
      dateKey: "2026-05-11",
      dayLabel: "Mon",
      filledCount: 1,
      requiredCount: 2,
      staffCount: 1,
      status: "amber",
    },
    {
      dateKey: "2026-05-12",
      dayLabel: "Tue",
      filledCount: 2,
      requiredCount: 2,
      staffCount: 2,
      status: "green",
    },
  ],
  filledTotal: 3,
  focusAreaId: 1,
  focusAreaName: "Front Desk",
  pct: 75,
  requiredTotal: 4,
};

const shortShift: OpenShift = {
  id: "gap-1",
  assignmentLabel: "Day shift",
  date: new Date(2026, 4, 11, 12),
  dayOfMonth: 11,
  dayOfWeek: "MON",
  eligibleAssignmentDefinitionIds: [101],
  focusAreaId: 1,
  focusAreaName: "Front Desk",
  needed: 1,
  preferredOpenAssignmentDefinitionId: 101,
  requirementAssignmentDefinitionId: 101,
  ruleLabel: "Day shift",
  timeRange: "7:00 AM - 3:00 PM",
  urgency: "high",
  scheduled: 1,
  required: 2,
};

const coverage = {
  title: "Coverage by focus area",
  dateKeys,
  todayKey: "2026-05-10",
  canManageCoverage: true,
};

describe("team cards on the Home", () => {
  it("offers to set coverage up when nothing is required", () => {
    render(
      <CoverageByAreaCard
        {...coverage}
        sections={[]}
        hasRequirements={false}
        publishedWindowState="published"
      />,
    );
    expect(screen.getByText("Coverage isn't set up")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set up coverage" })).toHaveAttribute(
      "href",
      "/settings?section=schedule-coverage",
    );
  });

  it("waits for a publish before measuring coverage", () => {
    render(
      <CoverageByAreaCard
        {...coverage}
        sections={[frontDesk]}
        hasRequirements
        publishedWindowState="unpublished"
      />,
    );
    expect(screen.getByText("Not published yet")).toBeInTheDocument();
  });

  it("shows each day as staff scheduled out of staff needed, with the area's total", () => {
    render(
      <CoverageByAreaCard
        {...coverage}
        sections={[frontDesk]}
        hasRequirements
        publishedWindowState="published"
      />,
    );
    expect(screen.getByText("3 of 4 staff scheduled · 1 short")).toBeInTheDocument();
    const monday = screen.getByRole("cell", { name: /Front Desk, Mon, May 11/ });
    expect(monday).toHaveTextContent("1/2");
    expect(monday).toHaveAttribute("href", "/schedule?view=day&date=2026-05-11");
    expect(screen.getByText("3 of 4")).toBeInTheDocument();
  });

  it("lists short shifts with their counts, and is left out when nothing is short or without coverage", () => {
    const props = {
      title: "Short these 2 weeks",
      shortShifts: [shortShift],
      todayKey: "2026-05-10",
      publishedWindowState: "published" as const,
      coverageLinkLabel: "Coverage by focus area",
    };
    const { unmount } = render(<ShortShiftsCard {...props} hasRequirements />);
    expect(screen.getByText("Day shift")).toBeInTheDocument();
    expect(screen.getByText("1 short")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 scheduled")).toBeInTheDocument();
    unmount();

    const { container } = render(<ShortShiftsCard {...props} hasRequirements={false} />);
    expect(container).toBeEmptyDOMElement();

    const staffed = render(<ShortShiftsCard {...props} shortShifts={[]} hasRequirements />);
    expect(staffed.container).toBeEmptyDOMElement();
  });

  it("marks a week past 40 hours, and lists everyone in the floating panel", () => {
    render(
      <TeamHoursCard
        title="Hours these 2 weeks"
        weekStarts={["2026-05-10", "2026-05-17"]}
        nameOf={(empId) => (empId === "emp-1" ? "Alex Rivera" : `Person ${empId}`)}
        rows={[
          {
            empId: "emp-1",
            total: 74,
            pastLimit: true,
            weeks: [
              { weekStart: "2026-05-10", hours: 48, days: 6, pastLimit: true },
              { weekStart: "2026-05-17", hours: 26, days: 3, pastLimit: false },
            ],
          },
          ...["emp-2", "emp-3", "emp-4", "emp-5", "emp-6"].map((empId) => ({
            empId,
            total: 8,
            pastLimit: false,
            weeks: [
              { weekStart: "2026-05-10", hours: 8, days: 1, pastLimit: false },
              { weekStart: "2026-05-17", hours: 0, days: 0, pastLimit: false },
            ],
          })),
        ]}
      />,
    );
    expect(screen.getByText("Alex Rivera")).toBeInTheDocument();
    expect(screen.getByText("48h · 6 days")).toBeInTheDocument();
    expect(screen.getByText(/1 past 40 hours or 5 days in a week/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /See everyone/ }));
    const panel = screen.getByRole("dialog", { name: "Hours these 2 weeks" });
    expect(panel).toHaveClass("dg-panel");
    expect(within(panel).getByText("74h in all")).toBeInTheDocument();
    expect(within(panel).getAllByText("Week of May 10")).toHaveLength(6);
  });
});
