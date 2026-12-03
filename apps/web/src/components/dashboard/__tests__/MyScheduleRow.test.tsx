import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MyScheduleRow from "@/components/dashboard/MyScheduleRow";
import type {
  AbsenceType,
  AssignmentDefinition,
  IndicatorType,
  JobDefinition,
  PublishChange,
  ScheduleNote,
  ShiftCategory,
  ShiftMap,
} from "@/types";

const assignment: AssignmentDefinition = {
  id: 101,
  orgId: "org-1",
  label: "D",
  name: "Day shift",
  color: "#dbeafe",
  border: "#93c5fd",
  text: "#1e3a8a",
  categoryId: 10,
  shiftId: 10,
  jobId: 7,
  focusAreaId: 1,
  sortOrder: 1,
  defaultStartTime: "09:00",
  defaultEndTime: "17:00",
  requiredCertificationIds: [],
};

const absenceType: AbsenceType = {
  id: 5,
  orgId: "org-1",
  label: "V",
  name: "Vacation",
  color: "#fde68a",
  border: "#f59e0b",
  text: "#92400e",
  sortOrder: 1,
};

const staleAssignment: AssignmentDefinition = {
  id: 202,
  orgId: "org-1",
  label: "N",
  name: "Night shift",
  color: "#111827",
  border: "#374151",
  text: "#f9fafb",
  categoryId: 11,
  shiftId: 11,
  jobId: 8,
  focusAreaId: 1,
  sortOrder: 2,
  defaultStartTime: "22:00",
  defaultEndTime: "06:00",
  requiredCertificationIds: [],
};

const assignmentById = new Map([
  [assignment.id, assignment],
  [staleAssignment.id, staleAssignment],
]);
const absenceTypeById = new Map([[absenceType.id, absenceType]]);

const job: JobDefinition = {
  id: 7,
  orgId: "org-1",
  name: "Registered Nurse",
  abbr: "RN",
  showOnGrid: true,
  eligibleRoleIds: [],
  requiredCertificationIds: [],
  color: "#dbeafe",
  border: "#93c5fd",
  text: "#1e3a8a",
  sortOrder: 1,
};

const weekDates = [
  new Date("2026-05-11T00:00:00"),
  new Date("2026-05-12T00:00:00"),
  new Date("2026-05-13T00:00:00"),
  new Date("2026-05-14T00:00:00"),
  new Date("2026-05-15T00:00:00"),
  new Date("2026-05-16T00:00:00"),
  new Date("2026-05-17T00:00:00"),
];
const twoWeekDates = Array.from({ length: 14 }, (_, index) => new Date(2026, 4, 11 + index));

// The week under test is still ahead, so all its published changes show.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-05-10T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("MyScheduleRow", () => {
  it("keeps a past day's edit but not that it was new", () => {
    vi.setSystemTime(new Date("2026-05-13T12:00:00Z"));
    const shift = {
      label: "D",
      assignmentIds: [101],
      isDraft: false,
      draftKind: null,
      publishedAssignmentDefinitionIds: [101],
      publishedLabel: "D",
    };
    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={{ "emp-1_2026-05-11": shift, "emp-1_2026-05-12": shift }}
        recentPublishedChanges={
          new Map([
            [
              "emp-1_2026-05-11",
              {
                empId: "emp-1",
                date: "2026-05-11",
                kind: "modified" as const,
                from: [202],
                to: [101],
              },
            ],
            [
              "emp-1_2026-05-12",
              {
                empId: "emp-1",
                date: "2026-05-12",
                kind: "new" as const,
                from: [],
                to: [101],
                isNewAddition: true,
              },
            ],
          ])
        }
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
        orgTimeZone="UTC"
      />,
    );

    expect(screen.getByLabelText("Changed shift")).toHaveAttribute(
      "data-publish-badge",
      "modified",
    );
    expect(document.querySelector('[data-publish-badge="new"]')).toBeNull();
  });

  it("renders nothing when there is no linked employee", () => {
    const { container } = render(
      <MyScheduleRow
        currentEmpId={null}
        currentPeriodShifts={{}}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for a management-only viewer, even with real shift data", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
    };

    const { container } = render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
        isManagementOnly
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("shows the empty state when the employee has nothing scheduled all period", () => {
    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={{}}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    expect(screen.getByText("You're not scheduled this week")).toBeInTheDocument();
  });

  it("fills the full period with a chip per day, placeholders for unscheduled days", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
      "emp-1_2026-05-12": {
        label: "V",
        assignmentIds: [],
        absenceTypeId: 5,
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [],
        publishedLabel: "V",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    const row = screen.getByTestId("my-schedule-row");
    expect(screen.getByText("Day shift")).toBeInTheDocument();
    expect(screen.getByText("9:00 AM - 5:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Vacation")).toBeInTheDocument();
    // One chip per day in the period, including unscheduled placeholders.
    expect(row.querySelectorAll('a[href="/schedule"]')).toHaveLength(weekDates.length);
    expect(screen.getAllByText("-")).toHaveLength(weekDates.length - 2);
  });

  it("shows the grid's draft indication on every affected schedule pill", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        assignmentIds: [101],
        isDraft: true,
        draftKind: "new",
        publishedAssignmentDefinitionIds: [],
        publishedLabel: "",
      },
      "emp-1_2026-05-12": {
        label: "D",
        assignmentIds: [101],
        isDraft: true,
        draftKind: "modified",
        publishedAssignmentDefinitionIds: [202],
        publishedLabel: "N",
      },
      "emp-1_2026-05-13": {
        label: "OFF",
        assignmentIds: [],
        isDelete: true,
        isDraft: true,
        draftKind: "deleted",
        publishedAssignmentDefinitionIds: [202],
        publishedLabel: "N",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    expect(screen.queryByLabelText("New shift")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Changed shift")).toHaveAttribute("data-draft-badge", "modified");
    expect(screen.getByLabelText("Removed shift")).toHaveAttribute("data-draft-badge", "deleted");
    expect(screen.getByText("Night shift")).toBeInTheDocument();
  });

  it("marks only the pill a draft actually changed, like the grid", () => {
    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={{
          // A second shift added beside the published one: the new pill is
          // dashed green, the published sibling keeps its solid border, and
          // no chip appears until publication.
          "emp-1_2026-05-11": {
            label: "D/N",
            assignmentIds: [101, 202],
            segments: [
              { shiftId: 10, jobId: 7, position: 0, label: "D" },
              { shiftId: 11, jobId: 8, position: 1, label: "N" },
            ],
            isDraft: true,
            draftKind: "modified",
            publishedAssignmentDefinitionIds: [101],
            publishedLabel: "D",
            publishedSegments: [{ shiftId: 10, jobId: 7, position: 0, label: "D" }],
          },
          // Same content as published: the grid dashes it and says nothing.
          "emp-1_2026-05-12": {
            label: "D",
            assignmentIds: [101],
            isDraft: true,
            draftKind: "modified",
            publishedAssignmentDefinitionIds: [101],
            publishedLabel: "D",
          },
        }}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    expect(screen.queryByLabelText("Changed shift")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("New shift")).not.toBeInTheDocument();
    const dayPill = screen.getAllByText("Day shift")[0]!.parentElement as HTMLElement;
    const nightPill = screen.getByText("Night shift").parentElement as HTMLElement;
    expect(dayPill.style.border).toContain("1px solid");
    expect(nightPill.style.border).toContain("2px dashed");
  });

  it("shows a published edit with the same compact pill as the grid", () => {
    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={{
          "emp-1_2026-05-11": {
            label: "D",
            assignmentIds: [101],
            isDraft: false,
            draftKind: null,
            publishedAssignmentDefinitionIds: [101],
            publishedLabel: "D",
          },
        }}
        recentPublishedChanges={
          new Map([
            [
              "emp-1_2026-05-11",
              {
                empId: "emp-1",
                date: "2026-05-11",
                kind: "modified" as const,
                from: [202],
                to: [101],
              },
            ],
          ])
        }
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    expect(screen.getByLabelText("Changed shift")).toHaveAttribute(
      "data-publish-badge",
      "modified",
    );
  });

  it("badges a published time change the way the grid does", () => {
    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={{
          "emp-1_2026-05-11": {
            label: "D",
            assignmentIds: [101],
            isDraft: false,
            draftKind: null,
            customStartTime: "10:00",
            customEndTime: "18:00",
            publishedAssignmentDefinitionIds: [101],
            publishedLabel: "D",
          },
        }}
        recentPublishedChanges={
          new Map([
            [
              "emp-1_2026-05-11",
              {
                empId: "emp-1",
                date: "2026-05-11",
                kind: "modified" as const,
                from: [101],
                to: [101],
                toCustomStart: "10:00",
                toCustomEnd: "18:00",
              },
            ],
          ])
        }
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    const badge = screen.getByLabelText("Changed shift");
    expect(badge).toHaveAttribute("data-publish-badge", "time");
    expect(badge).toHaveTextContent("Changed");
  });

  it("keeps a long changed shift name readable beside its change pill", () => {
    const longAssignment: AssignmentDefinition = {
      ...assignment,
      id: 404,
      name: "Very long overnight medication support shift",
      label: "VL",
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={{
          "emp-1_2026-05-11": {
            label: "VL",
            assignmentIds: [404],
            isDraft: false,
            draftKind: null,
            publishedAssignmentDefinitionIds: [404],
            publishedLabel: "VL",
          },
        }}
        recentPublishedChanges={
          new Map([
            [
              "emp-1_2026-05-11",
              {
                empId: "emp-1",
                date: "2026-05-11",
                kind: "modified" as const,
                from: [101],
                to: [404],
              },
            ],
          ])
        }
        assignmentById={new Map([[longAssignment.id, longAssignment]])}
        absenceTypeById={absenceTypeById}
        jobs={[job]}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    const name = screen.getByText(longAssignment.name);
    const pill = name.parentElement as HTMLElement;
    expect(screen.getByLabelText("Changed shift")).toBeInTheDocument();
    // Only the name line can collide with the pill, but the whole cell moves
    // left together so its lines stay on one edge.
    expect(pill).toHaveStyle({ textAlign: "left" });
    expect(name).toHaveStyle({ paddingRight: "56px", paddingLeft: "" });
    expect(screen.getByText(job.name).style.paddingRight).toBe("");
  });

  it("keeps a short changed shift name centered clear of its change pill", () => {
    const shortAssignment: AssignmentDefinition = {
      ...assignment,
      id: 606,
      name: "Day",
      label: "D",
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={{
          "emp-1_2026-05-11": {
            label: "D",
            assignmentIds: [606],
            isDraft: false,
            draftKind: null,
            publishedAssignmentDefinitionIds: [606],
            publishedLabel: "D",
          },
        }}
        recentPublishedChanges={
          new Map([
            [
              "emp-1_2026-05-11",
              {
                empId: "emp-1",
                date: "2026-05-11",
                kind: "modified" as const,
                from: [101],
                to: [606],
              },
            ],
          ])
        }
        assignmentById={new Map([[shortAssignment.id, shortAssignment]])}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    const strip = screen.getByTestId("schedule-day-strip");
    Object.defineProperty(strip, "clientWidth", { value: 1400, configurable: true });
    fireEvent.scroll(strip);

    const name = screen.getByText("Day");
    const pill = name.parentElement as HTMLElement;
    expect(screen.getByLabelText("Changed shift")).toBeInTheDocument();
    expect(pill.style.textAlign).toBe("");
    expect(name).toHaveStyle({ paddingLeft: "56px", paddingRight: "56px" });
  });

  it("caps an extreme shift name without adding hover detail", () => {
    const runawayName =
      "Overnight medication support and resident escort coverage relief shift rotation";
    const runawayAssignment: AssignmentDefinition = {
      ...assignment,
      id: 505,
      name: runawayName,
      label: "RL",
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={{
          "emp-1_2026-05-11": {
            label: "RL",
            assignmentIds: [505],
            isDraft: false,
            draftKind: null,
            publishedAssignmentDefinitionIds: [505],
            publishedLabel: "RL",
          },
        }}
        assignmentById={new Map([[runawayAssignment.id, runawayAssignment]])}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    const name = screen.getByText(/^Overnight medication support/);
    expect(name.textContent?.length).toBeLessThanOrEqual(64);
    expect(name.textContent?.endsWith("\u2026")).toBe(true);
    expect(name).not.toHaveAttribute("title");
  });

  it("keeps unchanged shift cells centered", () => {
    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={{
          "emp-1_2026-05-11": {
            label: "D",
            assignmentIds: [101],
            isDraft: false,
            draftKind: null,
            publishedAssignmentDefinitionIds: [101],
            publishedLabel: "D",
          },
        }}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    const pill = screen.getByText(assignment.name).parentElement as HTMLElement;
    expect(pill.style.textAlign).toBe("");
  });

  it.each([
    ["Week", weekDates, 7],
    ["2 Weeks", twoWeekDates, 14],
  ])("renders every day supplied by the dashboard %s view", (_label, dates, expectedCount) => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={dates}
        periodLabel="selected period"
      />,
    );

    expect(
      screen.getByTestId("my-schedule-row").querySelectorAll("[data-schedule-day]"),
    ).toHaveLength(expectedCount);
  });

  it("shows every segment of a double (split) shift, each with its own color and time", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D+N",
        assignmentIds: [101, 202],
        segments: [
          { shiftId: 10, jobId: 7, position: 0, assignmentId: 101, label: "D" },
          { shiftId: 11, jobId: 8, position: 1, assignmentId: 202, label: "N" },
        ],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101, 202],
        publishedLabel: "D+N",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={twoWeekDates}
        periodLabel="these 2 weeks"
      />,
    );

    expect(screen.getByText("Day shift")).toBeInTheDocument();
    expect(screen.getByText("9:00 AM - 5:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Night shift")).toBeInTheDocument();
    expect(screen.getByText("10:00 PM - 6:00 AM")).toBeInTheDocument();
  });

  it("aligns both cards of a double shift left when one has to clear its pill", () => {
    const longAssignment: AssignmentDefinition = {
      ...assignment,
      id: 707,
      name: "Very long overnight medication support shift",
      label: "VL",
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={{
          "emp-1_2026-05-11": {
            label: "D+VL",
            assignmentIds: [101, 707],
            segments: [
              { shiftId: 10, jobId: 7, position: 0, assignmentId: 101, label: "D" },
              { shiftId: 11, jobId: 8, position: 1, assignmentId: 707, label: "VL" },
            ],
            isDraft: false,
            draftKind: null,
            publishedAssignmentDefinitionIds: [101, 707],
            publishedLabel: "D+VL",
          },
        }}
        recentPublishedChanges={
          new Map([
            [
              "emp-1_2026-05-11",
              {
                empId: "emp-1",
                date: "2026-05-11",
                kind: "modified" as const,
                from: [101, 202],
                to: [101, 707],
              },
            ],
          ])
        }
        assignmentById={new Map([...assignmentById, [longAssignment.id, longAssignment]])}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    // The long second segment must move left to clear its pill, so the short
    // first segment follows rather than staying centered above it.
    for (const name of ["Day shift", longAssignment.name]) {
      expect(screen.getByText(name).parentElement).toHaveStyle({ textAlign: "left" });
    }
  });

  it("keeps a single shift card at its own height next to a double shift", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D+N",
        assignmentIds: [101, 202],
        segments: [
          { shiftId: 10, jobId: 7, position: 0, assignmentId: 101, label: "D" },
          { shiftId: 11, jobId: 8, position: 1, assignmentId: 202, label: "N" },
        ],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101, 202],
        publishedLabel: "D+N",
      },
      "emp-1_2026-05-12": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    // A taller neighbouring day must not stretch a single card to match it.
    for (const card of document.querySelectorAll<HTMLElement>("[data-schedule-day] [style]")) {
      if (card.style.minHeight !== "62px") continue;
      expect(card.style.flex).toBe("");
      expect(card.style.flexGrow).toBe("");
    }
  });

  it("colors a chip from the segment's assignment, not a stale assignmentIds entry", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        // assignmentIds is stale/out of sync with the actual segment — the
        // segment's own assignmentId (per-segment UI metadata) must win.
        assignmentIds: [202],
        segments: [{ shiftId: 10, jobId: 7, position: 0, assignmentId: 101, label: "D" }],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={twoWeekDates}
        periodLabel="this week"
      />,
    );

    expect(screen.getByText("Day shift")).toBeInTheDocument();
    expect(screen.queryByText("Night shift")).not.toBeInTheDocument();
  });

  it("shows matching inset arrow cues only in directions with more days", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={twoWeekDates}
        periodLabel="these 2 weeks"
      />,
    );

    expect(screen.queryByRole("button", { name: "Scroll later days" })).not.toBeInTheDocument();

    const scrollShell = screen.getByTestId("schedule-scroll-shell");
    const scrollContainer = screen.getByTestId("schedule-day-strip");
    expect(scrollShell.parentElement).toHaveStyle({ padding: "16px 0" });
    expect(scrollShell).toHaveStyle({ position: "relative" });
    expect(screen.getByTestId("schedule-scroll-slot-left")).toBeInTheDocument();
    expect(screen.getByTestId("schedule-scroll-slot-right")).toBeInTheDocument();
    expect(screen.getByTestId("schedule-scroll-slot-left")).toHaveStyle({
      position: "absolute",
      left: "12px",
      top: "57px",
    });
    expect(screen.getByTestId("schedule-scroll-slot-right")).toHaveStyle({
      position: "absolute",
      right: "12px",
      top: "57px",
    });

    Object.defineProperty(scrollContainer, "scrollWidth", { value: 2000, configurable: true });
    Object.defineProperty(scrollContainer, "clientWidth", { value: 500, configurable: true });
    Object.defineProperty(scrollContainer, "scrollLeft", {
      value: 0,
      writable: true,
      configurable: true,
    });
    const scrollBySpy = vi.fn();
    scrollContainer.scrollBy = scrollBySpy;
    fireEvent.scroll(scrollContainer);

    const rightChevron = screen.getByRole("button", { name: "Scroll later days" });
    expect(rightChevron).toBeInTheDocument();
    expect(rightChevron.querySelector(".lucide-arrow-right")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Scroll earlier days" })).not.toBeInTheDocument();

    fireEvent.click(rightChevron);
    expect(scrollBySpy).toHaveBeenCalledWith(
      expect.objectContaining({ left: 388, behavior: "smooth" }),
    );

    scrollContainer.scrollLeft = 340;
    fireEvent.scroll(scrollContainer);
    expect(screen.getByRole("button", { name: "Scroll earlier days" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Scroll later days" })).toBeInTheDocument();
    const leftCue = screen.getByRole("button", { name: "Scroll earlier days" });
    const rightCue = screen.getByRole("button", { name: "Scroll later days" });
    expect(leftCue.querySelector(".lucide-arrow-left")).toBeInTheDocument();
    expect(leftCue).toHaveStyle({
      width: "28px",
      height: "28px",
      borderRadius: "50%",
    });
    expect(rightCue).toHaveStyle({
      width: "28px",
      height: "28px",
      borderRadius: "50%",
    });
    // Anchored to the first shift card, not the strip, so a double-shift day
    // elsewhere in the period cannot drag the cues down.
    for (const slot of ["left", "right"]) {
      expect(screen.getByTestId(`schedule-scroll-slot-${slot}`)).toHaveStyle({
        top: "57px",
        transform: "translateY(-50%)",
      });
    }

    scrollContainer.scrollLeft = 1500;
    fireEvent.scroll(scrollContainer);
    expect(screen.getByRole("button", { name: "Scroll earlier days" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Scroll later days" })).not.toBeInTheDocument();
  });

  it("uses readable cells and wraps a long name between words instead of truncating it", () => {
    const longAssignment: AssignmentDefinition = {
      ...assignment,
      id: 303,
      name: "Very long overnight medication support shift",
      label: "VL",
      categoryId: null,
      shiftId: null,
      defaultStartTime: "00:00",
      defaultEndTime: "08:00",
    };
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "VL",
        assignmentIds: [303],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [303],
        publishedLabel: "VL",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={new Map([[longAssignment.id, longAssignment]])}
        absenceTypeById={absenceTypeById}
        jobs={[job]}
        periodDates={twoWeekDates}
        periodLabel="these 2 weeks"
      />,
    );

    const day = screen.getByText(longAssignment.name).closest("[data-schedule-day]");
    const pill = screen.getByText(longAssignment.name).parentElement as HTMLElement;
    expect(day?.firstElementChild).toHaveStyle({ width: "184px", padding: "0 10px" });
    expect(pill).toHaveStyle({ minHeight: "62px", overflowWrap: "break-word" });
    for (const value of [longAssignment.name, job.name]) {
      const field = screen.getByText(value);
      expect(field.style.textOverflow).toBe("");
      expect(field.style.whiteSpace).toBe("");
      expect(field).toHaveStyle({ overflowWrap: "break-word" });
    }
    // A time range never breaks; the cell is sized so the longest one fits.
    const time = screen.getByText("12:00 AM - 8:00 AM");
    expect(time.style.textOverflow).toBe("");
    expect(time).toHaveStyle({ whiteSpace: "nowrap" });
  });

  it("gives every day one fixed width and scrolls when seven do not fit", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    const strip = screen.getByTestId("schedule-day-strip");
    expect(strip).toHaveStyle({ overflowX: "auto", alignItems: "stretch" });
    const days = strip.querySelectorAll<HTMLElement>("[data-schedule-day]");
    expect(days).toHaveLength(7);
    for (const day of days) {
      expect(day).toHaveStyle({ flexShrink: "0" });
      expect(day.firstElementChild).toHaveStyle({ width: "184px" });
    }
  });

  it("gives every card, and every empty day, the tallest card's height", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
      "emp-1_2026-05-12": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
    };
    // jsdom lays nothing out, so the first card reports the height a wrapped
    // long name would give it.
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        const first = this.closest("[data-schedule-day='2026-05-11']");
        const height = this.hasAttribute("data-my-schedule-pill") && first ? 90 : 62;
        return {
          height,
          width: 0,
          top: 0,
          left: 0,
          right: 0,
          bottom: height,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        };
      });

    try {
      render(
        <MyScheduleRow
          currentEmpId="emp-1"
          currentPeriodShifts={currentPeriodShifts}
          assignmentById={assignmentById}
          absenceTypeById={absenceTypeById}
          periodDates={weekDates}
          periodLabel="this week"
        />,
      );

      const pills = document.querySelectorAll<HTMLElement>("[data-my-schedule-pill]");
      expect(pills).toHaveLength(2);
      for (const pill of pills) expect(pill).toHaveStyle({ minHeight: "90px" });
      const emptyDay = screen.getAllByText("-")[0];
      expect(emptyDay).toHaveStyle({ minHeight: "90px" });
    } finally {
      rect.mockRestore();
    }
  });

  it("never opens shift popup cards on hover or keyboard focus", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        jobs={[job]}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    const day = document.querySelector('[data-schedule-day="2026-05-11"]') as HTMLElement;
    fireEvent.pointerEnter(day);
    fireEvent.focus(day);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.queryByTestId(/schedule-day-details-/)).not.toBeInTheDocument();
  });

  it("shows the job name under the shift name, and reserves the same space for shifts/absences without one", () => {
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
      "emp-1_2026-05-12": {
        label: "V",
        assignmentIds: [],
        absenceTypeId: 5,
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [],
        publishedLabel: "V",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        jobs={[job]}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    expect(screen.getByText("Registered Nurse")).toBeInTheDocument();

    // The absence pill (no job) still renders a job-name line — hidden, not
    // removed — so every pill reserves the same three-line height.
    const vacationPill = screen.getByText("Vacation").parentElement as HTMLElement;
    const reservedJobLine = vacationPill.querySelector('[aria-hidden="true"]');
    expect(reservedJobLine).toBeInTheDocument();
    expect(reservedJobLine).toHaveStyle({ visibility: "hidden" });
  });

  it("shows the shift's own name on top, not the assignment's combined code name", () => {
    // Some orgs name the assignment/code itself as a combined "shift + job"
    // string for clarity elsewhere in the app (e.g. "Evening Shift
    // Supervisor"). Now that the job gets its own line below, the top line
    // must stay shift-only — it should prefer the segment's pure shiftName
    // over the assignment's own name/label.
    const supervisorAssignment: AssignmentDefinition = {
      ...assignment,
      id: 303,
      name: "Evening Shift Supervisor",
      label: "ESS",
    };
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "ESS",
        assignmentIds: [303],
        segments: [
          {
            shiftId: 10,
            jobId: 7,
            position: 0,
            assignmentId: 303,
            label: "ESS",
            shiftName: "Evening Shift",
          },
        ],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [303],
        publishedLabel: "ESS",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={new Map([[supervisorAssignment.id, supervisorAssignment]])}
        absenceTypeById={absenceTypeById}
        jobs={[job]}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    expect(screen.getByText("Evening Shift")).toBeInTheDocument();
    expect(screen.queryByText("Evening Shift Supervisor")).not.toBeInTheDocument();
    expect(screen.getByText("Registered Nurse")).toBeInTheDocument();
  });

  it("resolves the shift's own name via the assignment's shift id when there are no explicit segments", () => {
    // The common case: entries only carry `assignmentIds`, no explicit
    // `segments` with their own `shiftName`. The top line must still
    // resolve to the pure shift name (looked up via shiftCategories), not
    // fall through to the assignment's combined code name.
    const supervisorAssignment: AssignmentDefinition = {
      ...assignment,
      id: 303,
      name: "Evening Shift Supervisor",
      label: "ESS",
      shiftId: 20,
      jobId: 7,
    };
    const eveningShift: ShiftCategory = {
      id: 20,
      orgId: "org-1",
      name: "Evening Shift",
      sortOrder: 2,
    };
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "ESS",
        assignmentIds: [303],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [303],
        publishedLabel: "ESS",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={new Map([[supervisorAssignment.id, supervisorAssignment]])}
        absenceTypeById={absenceTypeById}
        jobs={[job]}
        shiftCategories={[eveningShift]}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    expect(screen.getByText("Evening Shift")).toBeInTheDocument();
    expect(screen.queryByText("Evening Shift Supervisor")).not.toBeInTheDocument();
    expect(screen.getByText("Registered Nurse")).toBeInTheDocument();
  });

  it("does not repeat the job name below when a shiftless job's name is already the shift line", () => {
    // A shiftless assignment (no shift attached) resolves its "shift" label
    // to the job's own name — showing the job line too would just repeat
    // the same text twice.
    const shiftlessAssignment: AssignmentDefinition = {
      ...assignment,
      id: 404,
      name: "Registered Nurse",
      label: "RN",
      shiftId: null,
      categoryId: null,
      jobId: 7,
    };
    const currentPeriodShifts: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "RN",
        assignmentIds: [404],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [404],
        publishedLabel: "RN",
      },
    };

    render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        assignmentById={new Map([[shiftlessAssignment.id, shiftlessAssignment]])}
        absenceTypeById={absenceTypeById}
        jobs={[job]}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );

    expect(screen.getAllByText("Registered Nurse")).toHaveLength(1);
  });
  describe("schedule notes", () => {
    const indicatorTypes = [
      { id: 1, name: "Float" },
      { id: 2, name: "Training" },
    ] as IndicatorType[];

    function note(indicatorTypeId: number, overrides: Partial<ScheduleNote> = {}): ScheduleNote {
      return {
        id: indicatorTypeId,
        orgId: "org-1",
        empId: "emp-1",
        date: "2026-05-11",
        indicatorTypeId,
        focusAreaId: null,
        shiftId: 10,
        jobId: 7,
        status: "published",
        createdBy: null,
        updatedBy: null,
        createdAt: "2026-05-01T00:00:00Z",
        updatedAt: "2026-05-01T00:00:00Z",
        ...overrides,
      };
    }

    const dayShift: ShiftMap = {
      "emp-1_2026-05-11": {
        label: "D",
        assignmentIds: [101],
        isDraft: false,
        draftKind: null,
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "D",
      },
    };

    function renderRow(input: {
      shifts?: ShiftMap;
      notes: ScheduleNote[];
      isScheduleEditor?: boolean;
      recentPublishedChanges?: Map<string, never>;
    }) {
      return render(
        <MyScheduleRow
          currentEmpId="emp-1"
          currentPeriodShifts={input.shifts ?? dayShift}
          assignmentById={assignmentById}
          absenceTypeById={absenceTypeById}
          periodDates={weekDates}
          periodLabel="this week"
          scheduleNotes={input.notes}
          indicatorTypes={indicatorTypes}
          isScheduleEditor={input.isScheduleEditor}
          recentPublishedChanges={input.recentPublishedChanges}
        />,
      );
    }

    const noteDots = () =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-note-dots="overlay"]'));

    it("sets one note's dot in the pill's bottom-right corner, named for screen readers", () => {
      renderRow({ notes: [note(1)] });

      const [mark] = noteDots();
      expect(mark).toHaveAccessibleName("Float");
      expect(mark.style.position).toBe("absolute");
      expect(mark.style.right).toBe("4px");
      expect(mark.style.bottom).toBe("4px");
      expect(mark.closest("[data-my-schedule-pill]")).not.toBeNull();
      expect(mark.querySelectorAll("[data-note-mark]")).toHaveLength(1);
      expect(mark.querySelector("svg")).toBeNull();
    });

    it("draws a dot per note, naming each", () => {
      renderRow({ notes: [note(1), note(2)] });

      const [mark] = noteDots();
      expect(mark).toHaveAccessibleName("2 notes: Float, Training");
      expect(mark.querySelectorAll("[data-note-mark]")).toHaveLength(2);
    });

    it("shows no dots without notes", () => {
      renderRow({ notes: [note(1, { date: "2026-05-12" })] });

      expect(noteDots()).toHaveLength(0);
    });

    it("words an editor's drafts and hides a viewer's", () => {
      const notes = [note(1, { status: "draft" }), note(2)];

      const { unmount } = renderRow({ notes, isScheduleEditor: true });
      expect(noteDots()[0]).toHaveAccessibleName("2 notes: Float · Added, not published, Training");
      expect(noteDots()[0].querySelector("[data-note-mark=draft_added]")).not.toBeNull();
      unmount();

      renderRow({ notes });
      expect(noteDots()[0]).toHaveAccessibleName("Training");
    });

    it("gives each half of a double shift its own notes", () => {
      const shifts: ShiftMap = {
        "emp-1_2026-05-11": {
          label: "D+N",
          assignmentIds: [101, 202],
          segments: [
            { shiftId: 10, jobId: 7, position: 0, assignmentId: 101, label: "D", focusAreaId: 1 },
            { shiftId: 11, jobId: 8, position: 1, assignmentId: 202, label: "N", focusAreaId: 2 },
          ],
          isDraft: false,
          draftKind: null,
          publishedAssignmentDefinitionIds: [101, 202],
          publishedLabel: "D+N",
        },
      };

      renderRow({ shifts, notes: [note(1, { shiftId: 11, jobId: 8 }), note(2)] });

      expect(noteDots().map((mark) => mark.getAttribute("aria-label"))).toEqual([
        "Training",
        "Float",
      ]);
    });

    it("marks no note on an absence", () => {
      const shifts: ShiftMap = {
        "emp-1_2026-05-11": {
          label: "V",
          assignmentIds: [],
          absenceTypeId: 5,
          isDraft: false,
          draftKind: null,
          publishedAssignmentDefinitionIds: [],
          publishedLabel: "V",
        },
      };

      renderRow({ shifts, notes: [note(1)] });

      expect(screen.getByText("Vacation")).toBeInTheDocument();
      expect(noteDots()).toHaveLength(0);
    });
  });
});

describe("MyScheduleRow absence for the rest of the day", () => {
  const dayCell = {
    label: "D",
    assignmentIds: [101],
    segments: [{ shiftId: 10, jobId: 7, position: 0, assignmentId: 101, label: "D" }],
    isDraft: false,
    draftKind: null,
    publishedAssignmentDefinitionIds: [101],
    publishedLabel: "D",
  };

  function renderRow(
    currentPeriodShifts: ShiftMap,
    recentPublishedChanges?: Map<string, PublishChange>,
  ) {
    return render(
      <MyScheduleRow
        currentEmpId="emp-1"
        currentPeriodShifts={currentPeriodShifts}
        recentPublishedChanges={recentPublishedChanges}
        assignmentById={assignmentById}
        absenceTypeById={absenceTypeById}
        periodDates={weekDates}
        periodLabel="this week"
      />,
    );
  }

  it("lists the shift, then the absence", () => {
    const { container } = renderRow({
      "emp-1_2026-05-11": {
        ...dayCell,
        restOfDayAbsenceTypeId: absenceType.id,
        publishedRestOfDayAbsenceTypeId: absenceType.id,
      },
    });

    const text = container.textContent ?? "";
    expect(text.indexOf("Day shift")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("Vacation")).toBeGreaterThan(text.indexOf("Day shift"));
  });

  it("lists an arrived-late absence first, with the time it covers (item 50d)", () => {
    const { container } = renderRow({
      "emp-1_2026-05-11": {
        ...dayCell,
        customStartTime: "11:00",
        customEndTime: "17:00",
        restOfDayAbsenceTypeId: absenceType.id,
        restOfDayAbsenceStartTime: "09:00",
        restOfDayAbsenceEndTime: "11:00",
        publishedRestOfDayAbsenceTypeId: absenceType.id,
      },
    });

    const text = container.textContent ?? "";
    expect(text.indexOf("Vacation")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("Day shift")).toBeGreaterThan(text.indexOf("Vacation"));
    expect(screen.getByText("9:00 AM - 11:00 AM")).toBeInTheDocument();
  });

  it("keeps a deleted draft's published absence on show", () => {
    renderRow({
      "emp-1_2026-05-11": {
        ...dayCell,
        assignmentIds: [],
        segments: [],
        isDelete: true,
        isDraft: true,
        draftKind: "deleted",
        publishedSegments: dayCell.segments,
        publishedRestOfDayAbsenceTypeId: absenceType.id,
      },
    });

    expect(screen.getByText("Vacation")).toBeInTheDocument();
  });

  it("chips a published absence as new on its own card", () => {
    const { container } = renderRow(
      {
        "emp-1_2026-05-11": {
          ...dayCell,
          restOfDayAbsenceTypeId: absenceType.id,
          publishedRestOfDayAbsenceTypeId: absenceType.id,
        },
      },
      new Map([
        [
          "emp-1_2026-05-11",
          {
            empId: "emp-1",
            date: "2026-05-11",
            kind: "modified" as const,
            from: [101],
            to: [101],
            toRestOfDayAbsenceTypeId: absenceType.id,
          },
        ],
      ]),
    );

    const badges = container.querySelectorAll("[data-publish-badge]");
    expect(Array.from(badges).map((badge) => badge.getAttribute("data-publish-badge"))).toEqual([
      "new",
    ]);
  });
});
