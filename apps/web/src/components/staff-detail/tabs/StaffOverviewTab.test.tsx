import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StaffOverviewTab } from "./StaffOverviewTab";
import type { ReactNode } from "react";
import type { AssignmentDefinition, Employee, ShiftCategory, ShiftMap } from "@/types";

vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));

const day = { id: 10, name: "Day Shift", startTime: "07:00", endTime: "15:00" } as ShiftCategory;
const assignment = {
  id: 1,
  name: "Day Supervisor",
  label: "D",
  color: "#dbeafe",
  text: "#1e3a8a",
  border: "#93c5fd",
  shiftId: 10,
  categoryId: 10,
  jobId: 100,
} as AssignmentDefinition;
const worked = { assignmentIds: [1], isDelete: false } as ShiftMap[string];
function renderTab({
  periodShifts = {} as ShiftMap,
  about = <p>About them</p>,
}: {
  periodShifts?: ShiftMap | "loading";
  about?: ReactNode;
} = {}) {
  render(
    <StaffOverviewTab
      employee={{ id: "emp", firstName: "Thomas" } as Employee}
      periodShifts={periodShifts === "loading" ? undefined : periodShifts}
      range={{ startDate: "2026-10-01", endDate: "2026-10-31" }}
      timeZone={null}
      periodPhrase="this month"
      assignments={[assignment]}
      shiftCategories={[day]}
      jobs={[{ id: 100, name: "Day Shift Supervisor" } as never]}
      focusAreas={[]}
      about={about}
    />,
  );
}

describe("StaffOverviewTab", () => {
  it("counts the period in three numbers", () => {
    renderTab({ periodShifts: { "emp_2026-10-05": worked, "emp_2026-10-06": worked } as ShiftMap });

    const summary = within(screen.getByTestId("overview-summary"));
    expect(summary.getByText("Hours")).toBeInTheDocument();
    expect(summary.getByText("16h")).toBeInTheDocument();
    expect(summary.getByText("Shifts")).toBeInTheDocument();
    expect(summary.getByText("2")).toBeInTheDocument();
    expect(summary.getByText("Average per week")).toBeInTheDocument();
  });

  it("holds its numbers while the period loads", () => {
    renderTab({ periodShifts: "loading" });
    expect(within(screen.getByTestId("overview-summary")).getAllByText("-")).toHaveLength(3);
  });

  it("has no week strip: the shifts list below covers the period", () => {
    renderTab();
    expect(screen.queryByTestId("my-schedule-row")).toBeNull();
  });

  it("leaves the section out when the page has nowhere else for it", () => {
    renderTab({ about: null });
    expect(screen.queryByText("About")).toBeNull();
  });

  it("shows who they are when it's given", () => {
    renderTab();
    expect(screen.getByText("About them")).toBeInTheDocument();
  });
});
