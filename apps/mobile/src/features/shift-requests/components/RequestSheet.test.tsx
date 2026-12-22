import type { MobileShiftRequest, ResolvedSchedulePresentation } from "@dubgrid/contracts";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../../test/native";

const { useWorkingShifts } = vi.hoisted(() => ({ useWorkingShifts: vi.fn() }));

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("../hooks/useWorkingShifts", () => ({ useWorkingShifts }));

const { RequestSheet, shiftLines } = await import("./RequestSheet");

const presentation = (shiftName: string) =>
  ({
    label: shiftName,
    shiftName,
    startTime: "07:00:00",
    endTime: "15:00:00",
    segments: [],
    displayFocusAreaName: "West Wing",
  }) as unknown as ResolvedSchedulePresentation;
const worked = { kind: "worked", segments: [{ shiftId: 1, jobId: 1, position: 0 }] };
const request = {
  id: "r",
  type: "calloff",
  status: "pending_approval",
  requesterEmpId: "emp-jane",
  requesterName: "Jane Morgan",
  requesterShiftDate: "2026-12-30",
  requesterPresentation: presentation("Day Shift"),
  requesterState: worked,
  targetEmpId: null,
  targetName: null,
  targetShiftDate: null,
  parentRequestId: null,
  adminNote: null,
} as unknown as MobileShiftRequest;
const person = (employeeId: string, name: string) => ({
  employeeId,
  name,
  avatarColor: null,
  focusArea: "West Wing",
  time: null,
});
const working = (...people: ReturnType<typeof person>[]) => ({
  hidden: false,
  days: [
    {
      date: "2026-12-30",
      shifts: people.length
        ? [{ key: "d", title: "Day Shift", time: "7:00 AM - 3:00 PM", people, isRequested: true }]
        : [],
    },
  ],
});
const approve = vi.fn();
const show = (shown: MobileShiftRequest = request) =>
  render(
    <RequestSheet
      absenceName="Sick"
      actions={[{ key: "approve", label: "Approve", onPress: approve }] as never}
      item={{ kind: "request", request: shown }}
      linkedEmployeeId={null}
      now={new Date("2026-12-21T12:00:00.000Z")}
      timeZone="America/Los_Angeles"
      viewerCanApprove
      onDismiss={vi.fn()}
    />,
  );

describe("RequestSheet", () => {
  beforeEach(() => {
    approve.mockReset();
    useWorkingShifts.mockReset();
  });

  it("opens into who else works the shift, with its answer still there", () => {
    useWorkingShifts.mockReturnValue(working(person("a", "Ana Ruiz"), person("b", "Ben Ortiz")));
    show();

    fireEvent.click(screen.getByRole("button", { name: "2 others on this shift, show the list" }));
    expect(
      screen.getByRole("button", { name: "2 others on this shift, hide the list" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Ana Ruiz")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it("says when nobody else works, with nothing to open", () => {
    useWorkingShifts.mockReturnValue(working());
    show();
    expect(screen.getByText("Nobody else on this shift")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /show the list/ })).toBeNull();
  });

  it("counts only the shifts traded when a swap spans two days", () => {
    useWorkingShifts.mockReturnValue(working(person("a", "Ana Ruiz")));
    show({
      ...request,
      type: "swap",
      targetEmpId: "emp-owen",
      targetName: "Owen Lee",
      targetShiftDate: "2027-01-01",
      targetPresentation: presentation("Night Shift"),
      targetState: worked,
    } as MobileShiftRequest);
    expect(
      screen.getByRole("button", { name: "1 other on these shifts, show the list" }),
    ).toBeInTheDocument();
  });

  it("leaves the row out for someone who can't see the schedule", () => {
    useWorkingShifts.mockReturnValue({ days: null, hidden: true });
    show();
    expect(screen.queryByText(/on this shift/)).toBeNull();
  });

  it("tells a finished request as a receipt: its outcome, each step and the note", () => {
    useWorkingShifts.mockReturnValue(working(person("a", "Ana Ruiz")));
    render(
      <RequestSheet
        absenceName="Sick"
        actions={[]}
        item={{
          kind: "request",
          request: {
            ...request,
            type: "swap",
            status: "approved",
            targetEmpId: "emp-owen",
            targetName: "Owen Lee",
            targetShiftDate: "2026-12-31",
            targetPresentation: presentation("Night Shift"),
            targetState: worked,
            adminName: "Maria Lopez",
            adminNote: "Thanks for covering!",
            history: [
              { kind: "asked", at: "2026-12-14T17:12:00Z", by: "requester", name: null },
              { kind: "accepted", at: "2026-12-14T19:30:00Z", by: "target", name: null },
              {
                kind: "approved",
                at: "2026-12-15T14:40:00Z",
                by: "manager",
                name: "Maria Lopez",
              },
            ],
          } as MobileShiftRequest,
        }}
        linkedEmployeeId="emp-owen"
        now={new Date("2026-12-21T12:00:00.000Z")}
        timeZone="America/Los_Angeles"
        viewerCanApprove={false}
        onDismiss={vi.fn()}
      />,
    );

    // How it ended reads in the banner every request reads with, not a pill.
    expect(screen.getByText("You and Jane swapped shifts")).toBeInTheDocument();
    expect(screen.getByText("Approved by Maria Lopez.")).toBeInTheDocument();
    expect(screen.queryByText("Approved")).toBeNull();
    // The banner says who did what, so the ask isn't said above it again.
    expect(screen.queryByText(/asked you to swap shifts/)).toBeNull();
    expect(screen.getByText("Jane Morgan asked")).toBeInTheDocument();
    expect(screen.getByText("You accepted")).toBeInTheDocument();
    expect(screen.getByText("Mon, Dec 14, 11:30 AM")).toBeInTheDocument();
    expect(screen.getByText("Approved by Maria Lopez")).toBeInTheDocument();
    expect(screen.getByText("Thanks for covering!")).toBeInTheDocument();
    // Who works its shifts isn't what a finished request changed.
    expect(screen.queryByText(/on these shifts/)).toBeNull();
    expect(useWorkingShifts).toHaveBeenLastCalledWith([], expect.any(Set));
  });

  it("tells an older server's finished request from its own fields", () => {
    useWorkingShifts.mockReturnValue(working());
    render(
      <RequestSheet
        absenceName="Sick"
        actions={[]}
        item={{
          kind: "request",
          request: {
            ...request,
            status: "expired",
            createdAt: "2026-09-21T23:05:00Z",
            resolvedAt: "2026-09-24T14:00:00Z",
            updatedAt: "2026-09-24T14:00:00Z",
          } as MobileShiftRequest,
        }}
        linkedEmployeeId={null}
        now={new Date("2026-12-21T12:00:00.000Z")}
        timeZone="America/Los_Angeles"
        viewerCanApprove={false}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByText("Jane Morgan asked")).toBeInTheDocument();
    expect(screen.getByText("Thu, Sep 24, 7:00 AM")).toBeInTheDocument();
  });
});

describe("shiftLines", () => {
  const lines = (shown: ResolvedSchedulePresentation, owner: string | null = null) =>
    shiftLines({
      date: "2026-12-30",
      owner,
      presentation: shown,
      state: null,
      absenceName: "Sick",
      day: () => "Wed, Dec 30",
    });

  it("keeps the absence on a line of its own", () => {
    expect(lines(presentation("Day Shift"))).toMatchObject([
      {
        title: "Day Shift",
        detail: "West Wing",
        absence: "Sick",
        day: "Wed, Dec 30",
        time: "7:00 AM - 3:00 PM",
      },
    ]);
  });

  it("names whose shift it is when the request holds two people's", () => {
    expect(lines(presentation("Day Shift"), "Owen Lee's shift")[0]?.title).toBe(
      "Owen Lee's Day Shift",
    );
  });
});
