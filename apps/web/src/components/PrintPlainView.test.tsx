import type { ComponentProps } from "react";
import { act, render, screen, within } from "@testing-library/react";
import { flushSync } from "react-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PrintBoundary } from "@/components/PrintBoundary";
import { PrintPlainView, UNREADABLE_CELL } from "@/components/PrintPlainView";
import PrintScheduleView from "@/components/PrintScheduleView";
import * as Sentry from "@/lib/sentry";
import type { AssignmentDefinition, Employee } from "@/types";

vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));

const person = (id: string, firstName: string, extra: Partial<Employee> = {}) =>
  ({
    id,
    firstName,
    lastName: "Taylor",
    status: "active",
    certificationId: null,
    roleIds: [],
    focusAreaIds: [1],
    ...extra,
  }) as Employee;

const shift = (id: number, name: string, focusAreaId: number) =>
  ({
    id,
    orgId: "org-1",
    label: name[0],
    name,
    color: "#E5F3E8",
    border: "#2E9930",
    text: "#1A3D1B",
    focusAreaId,
    sortOrder: id,
  }) as AssignmentDefinition;

const people = [person("a", "Alex"), person("b", "Blair"), person("c", "Casey")];

function view(overrides: Partial<ComponentProps<typeof PrintScheduleView>> = {}) {
  const props: ComponentProps<typeof PrintScheduleView> = {
    orgName: "Test Org",
    config: {
      fontSize: 12,
      selectedFocusAreas: ["North"],
      spanWeeks: 2,
      starts: ["2024-01-07"],
      paper: "letter",
      color: "color",
    },
    todayKey: "2024-01-07",
    employees: people,
    allEmployees: people,
    focusAreas: [
      { id: 1, orgId: "org-1", departmentId: 1, name: "North", sortOrder: 1 },
      { id: 2, orgId: "org-1", departmentId: 1, name: "South", sortOrder: 2 },
    ],
    assignments: [shift(1, "Day Shift", 1), shift(2, "Night Shift", 2)],
    shiftCategories: [],
    jobs: [],
    certifications: [],
    orgRoles: [],
    shiftForKey: (id, date) => (date.getDate() === 8 ? (id === "b" ? "N" : "D") : null),
    assignmentIdsForKey: (id, date) => (date.getDate() === 8 ? [id === "b" ? 2 : 1] : []),
    getShiftStyle: () => shift(1, "Day Shift", 1),
    onClose: vi.fn(),
    ...overrides,
  };
  return (
    <PrintBoundary fallback={<PrintPlainView {...props} />}>
      <PrintScheduleView {...props} />
    </PrintBoundary>
  );
}

describe("PrintPlainView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("prints everyone's shifts when the design can't be drawn, and reports why", () => {
    const fault = new Error("bad note");
    render(
      view({
        getShiftStyle: () => {
          throw fault;
        },
        assignmentIdsForKey: () => [],
        getCustomShiftTimes: () => ({ start: "07:00", end: "15:00" }),
      }),
    );
    expect(Sentry.captureException).toHaveBeenCalledWith(fault, expect.anything());
    expect(document.querySelector(".dg-print-plain")).not.toBeNull();
    expect(screen.getAllByText(/^[DN], 7/)).toHaveLength(3);
    expect(screen.queryByText(UNREADABLE_CELL)).toBeNull();
    expect(screen.getByRole("button", { name: "Print" })).toBeEnabled();
  });

  it("marks only the cells it can't read", () => {
    render(
      view({
        assignmentIdsForKey: (id, date) => {
          if (id === "c") throw new Error("bad record");
          return date.getDate() === 8 ? [id === "b" ? 2 : 1] : [];
        },
      }),
    );
    const week = screen.getByRole("table", { name: "North, Jan 7 - 13, 2024" });
    expect(within(week).getByRole("row", { name: /Alex Taylor/ })).toHaveTextContent("Day Shift");
    expect(within(week).getByRole("row", { name: /Blair Taylor/ })).toHaveTextContent(
      "Night Shift, South",
    );
    expect(within(week).getByRole("row", { name: /Casey Taylor/ })).toHaveTextContent(
      UNREADABLE_CELL,
    );
    expect(screen.getAllByText(UNREADABLE_CELL)).toHaveLength(1);
    expect(screen.getByRole("table", { name: "North, Jan 14 - 20, 2024" })).toBeInTheDocument();
  });

  it("is there before the browser takes its picture", () => {
    const { rerender } = render(<p>Schedule</p>);
    let drawnInTime = false;
    act(() => {
      flushSync(() =>
        rerender(
          view({
            noteMarksForKey: () => {
              throw new Error("bad note");
            },
          }),
        ),
      );
      drawnInTime = document.querySelector(".dg-print-plain table") !== null;
    });
    expect(drawnInTime).toBe(true);
  });
});
