import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Employee } from "@dubgrid/domain";
import type { OpenShiftStaffingCandidate } from "@/app/(app)/schedule/_lib/open-shift-staffing";
import { OpenShiftStaffingModal } from "./OpenShiftStaffingModal";

function employee(
  id: string,
  firstName: string,
  employmentType: "full_time" | "part_time" = "full_time",
): Employee {
  return {
    id,
    firstName,
    lastName: "Nurse",
    employmentType,
    status: "active",
    statusChangedAt: null,
    statusNote: "",
    certificationId: 4,
    roleIds: [3],
    seniority: 1,
    focusAreaIds: [7],
    phone: "",
    email: `${firstName.toLowerCase()}@example.com`,
    contactNotes: "",
    userId: null,
    departmentIds: [1],
    deptAdminIds: [],
    version: 1,
  };
}

const dayOption = {
  assignmentIds: [100],
  alignedTimeRanges: [{ start: "07:00", end: "15:00" }],
  timeRanges: [{ start: "07:00", end: "15:00" }],
  alignedCustomTimeRanges: [null],
};
const eveningOption = {
  assignmentIds: [101],
  alignedTimeRanges: [{ start: "15:00", end: "23:00" }],
  timeRanges: [{ start: "15:00", end: "23:00" }],
  alignedCustomTimeRanges: [null],
};

function candidates(): OpenShiftStaffingCandidate[] {
  return [
    {
      employee: employee("ada", "Ada"),
      options: [dayOption, eveningOption],
      existingState: null,
      existingAssignments: [],
      adjacentCheckUnverified: false,
    },
    {
      employee: employee("grace", "Grace", "part_time"),
      options: [dayOption],
      existingState: {
        kind: "worked",
        segments: [{ shiftId: 2, jobId: 11, position: 0, isMentored: false }],
        assignmentIds: [101],
        absenceTypeId: null,
        customStartTime: null,
        customEndTime: null,
      },
      existingAssignments: [{ assignmentId: 101, timeRange: { start: "15:00", end: "23:00" } }],
      adjacentCheckUnverified: false,
    },
    {
      employee: employee("lin", "Lin"),
      options: [dayOption],
      existingState: {
        kind: "absence",
        segments: [],
        assignmentIds: [],
        absenceTypeId: 9,
        customStartTime: null,
        customEndTime: null,
      },
      existingAssignments: [],
      adjacentCheckUnverified: false,
    },
  ];
}

function renderModal(overrides: Partial<React.ComponentProps<typeof OpenShiftStaffingModal>> = {}) {
  const onAssign = vi.fn();
  const onClose = vi.fn();
  render(
    <OpenShiftStaffingModal
      assignmentLabel="Day shift · Nurse"
      assignmentLabelById={
        new Map([
          [100, "Day shift · Nurse"],
          [101, "Evening · Support"],
        ])
      }
      absenceTypeLabelById={new Map([[9, "Annual leave"]])}
      candidates={candidates()}
      dateLabel="Monday, September 14"
      needed={2}
      onAssign={onAssign}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { onAssign, onClose };
}

describe("OpenShiftStaffingModal", () => {
  it("shows the opening and eligible staff with compact availability context", () => {
    renderModal();
    const dialog = screen.getByRole("dialog", { name: "Assign open shift" });
    expect(within(dialog).getAllByText("Day shift · Nurse").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("2 people needed")).toBeInTheDocument();
    expect(within(dialog).getByText("Ada Nurse")).toBeInTheDocument();
    expect(within(dialog).getByText("Available all day")).toBeInTheDocument();
    expect(within(dialog).getByText("Evening · Support, 3:00 PM - 11:00 PM")).toBeInTheDocument();
    expect(within(dialog).getByText("Absent: Annual leave")).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /Ada Nurse/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(within(dialog).getByRole("button", { name: "Assign to schedule" })).toBeDisabled();
  });

  it("offers Remove only when the open shift can be removed", () => {
    const onRemove = vi.fn();
    renderModal({ onRemove, candidates: [] });
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("has no Remove for an open shift from a requirement or a call-off", () => {
    renderModal();
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
  });

  it("says a suspended person won't see the shift, and still lets you assign them", () => {
    const list = candidates();
    list[0] = {
      ...list[0],
      employee: { ...list[0].employee, suspendedAt: "2026-10-26T12:00:00Z" },
    };
    const { onAssign } = renderModal({ candidates: list });

    const ada = screen.getByRole("radio", { name: /Ada Nurse/ });
    expect(ada).toHaveAccessibleName(/Suspended. They can't sign in to see their shifts./);
    expect(screen.getByRole("radio", { name: /Grace Nurse/ })).not.toHaveAccessibleName(
      /Suspended/,
    );
    fireEvent.click(ada);
    fireEvent.click(screen.getByRole("button", { name: "Assign to schedule" }));
    expect(onAssign).toHaveBeenCalledWith(list[0], dayOption);
  });

  it("pins and identifies the current employee without selecting them automatically", () => {
    renderModal({ currentEmployeeId: "grace" });
    const radios = screen.getAllByRole("radio");
    expect(radios[0]).toHaveAccessibleName(/Grace Nurse \(You\)/);
    expect(radios[0]).toHaveAttribute("aria-checked", "false");

    fireEvent.click(radios[0]);
    expect(screen.getByRole("button", { name: "Assign myself" })).toBeEnabled();
  });

  it("searches candidates and reports a no-match state", () => {
    renderModal();
    fireEvent.change(screen.getByPlaceholderText("Search eligible staff"), {
      target: { value: "Grace" },
    });
    expect(screen.queryByText("Ada Nurse")).not.toBeInTheDocument();
    expect(screen.getByText("Grace Nurse")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Search eligible staff"), {
      target: { value: "Nobody" },
    });
    expect(screen.getByText("No matching staff")).toBeInTheDocument();
  });

  it("selects a person and submits their available assignment", () => {
    const { onAssign } = renderModal();
    fireEvent.click(screen.getByRole("radio", { name: /Grace Nurse/ }));
    fireEvent.click(screen.getByRole("button", { name: "Assign to schedule" }));
    expect(onAssign).toHaveBeenCalledWith(
      expect.objectContaining({ employee: expect.objectContaining({ id: "grace" }) }),
      dayOption,
    );
  });

  it("cannot submit a selected person after search hides them", () => {
    renderModal();
    fireEvent.click(screen.getByRole("radio", { name: /Grace Nurse/ }));
    expect(screen.getByRole("button", { name: "Assign to schedule" })).toBeEnabled();

    fireEvent.change(screen.getByPlaceholderText("Search eligible staff"), {
      target: { value: "Ada" },
    });
    expect(screen.getByRole("button", { name: "Assign to schedule" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Ada Nurse/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("shows a useful empty state and disables assignment", () => {
    renderModal({ candidates: [] });
    expect(screen.getByText("No eligible staff")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign to schedule" })).toBeDisabled();
    expect(screen.queryByPlaceholderText("Search eligible staff")).not.toBeInTheDocument();
  });

  it("keeps both adjacent actions equal-sized and disables them while submitting", () => {
    renderModal({ isSubmitting: true });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    const assign = screen.getByRole("button", { name: "Assign to schedule" });
    expect(cancel).toBeDisabled();
    expect(assign).toBeDisabled();
    expect(cancel.parentElement).toHaveClass("dg-open-shift-staffing-actions");
  });
});

describe("OpenShiftStaffingModal adjacent-day notice", () => {
  it("stays quiet when both neighbouring days were checked", () => {
    renderModal();
    expect(screen.queryByText(/could not be checked/)).not.toBeInTheDocument();
  });

  it("warns when a neighbouring day was outside the loaded window", () => {
    renderModal({
      candidates: candidates().map((candidate) => ({
        ...candidate,
        adjacentCheckUnverified: true,
      })),
    });
    expect(screen.getByText(/overnight overlaps weren't checked/)).toBeInTheDocument();
  });
});
