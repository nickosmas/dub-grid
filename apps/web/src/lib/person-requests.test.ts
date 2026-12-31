import { describe, expect, it } from "vitest";
import { buildPersonRequestRows, requestRowsInRange } from "./person-requests";
import type { ProfileChangeRequest } from "@/features/account/client/api";
import type { ShiftRequest } from "@/types";

const swap = {
  id: "r1",
  type: "swap",
  status: "pending_approval",
  requesterEmpId: "emp",
  requesterName: "Ann Hart",
  requesterShiftDate: "2026-11-08",
  requesterSegments: [{ shiftName: "Evening Shift" }],
  requesterShiftLabel: "E",
  targetEmpId: "emp-2",
  targetName: "Margaret Sullivan",
  targetShiftDate: "2026-11-09",
  targetSegments: [{ shiftName: "Day Shift" }],
  targetShiftLabel: "D",
  adminUserId: null,
  adminNote: null,
  absenceTypeId: null,
  parentRequestId: null,
  createdAt: "2026-10-28T12:00:00Z",
} as unknown as ShiftRequest;

const pickupTheyTook = {
  ...swap,
  id: "r2",
  type: "pickup",
  status: "approved",
  requesterEmpId: "emp-3",
  requesterName: "Cal Moss",
  targetEmpId: "emp",
  targetName: "Ann Hart",
  targetShiftDate: "2026-10-19",
  targetSegments: [],
  targetShiftLabel: "Day Shift",
  adminUserId: "user-admin",
  createdAt: "2026-10-15T12:00:00Z",
  resolvedAt: "2026-10-16T02:00:00Z",
} as unknown as ShiftRequest;

const profile = {
  id: "p1",
  type: "profile_update",
  status: "pending",
  requesterEmployeeId: "emp",
  requesterUserId: "user-emp",
  requesterName: "Ann Hart",
  currentValues: { firstName: "Ann", lastName: "Hart" },
  requestedChanges: { lastName: "Hart-Lee" },
  requestNote: "Married",
  resolverUserId: null,
  createdAt: "2026-10-26T09:00:00Z",
} as unknown as ProfileChangeRequest;

const names = (id: string) => (id === "user-admin" ? "QA SuperAdmin" : null);

const ZONE = "America/Los_Angeles";
const build = (
  shifts: ShiftRequest[],
  people: ProfileChangeRequest[],
  context: Parameters<typeof buildPersonRequestRows>[4] = {},
) => buildPersonRequestRows("emp", shifts, people, names, { timeZone: ZONE, ...context });

describe("buildPersonRequestRows", () => {
  it("keeps what waits apart from what was answered, the longest waiting first", () => {
    const { waiting, past } = build([swap, pickupTheyTook], [profile]);
    expect(waiting.map((row) => row.key)).toEqual(["people-p1", "shift-r1"]);
    expect(past.map((row) => row.key)).toEqual(["shift-r2"]);
    expect(waiting[0]).toMatchObject({ title: "Change name to Ann Hart-Lee", request: profile });
    expect(waiting[1]).toMatchObject({
      title: "Swap with Margaret Sullivan",
      detail: "Evening Shift on Sun, Nov 8 for Day Shift on Mon, Nov 9",
      waitingOn: "Waiting for approval",
    });
  });

  it("reads their side of a request someone else made, on the organization's day", () => {
    const [row] = build([pickupTheyTook], []).past;
    expect(row).toMatchObject({
      title: "Pickup from Cal Moss",
      detail: "Day Shift, Mon, Oct 19",
      outcome: "Approved",
      approved: true,
      // 7:00 PM on Oct 15 in Los Angeles.
      day: "2026-10-15",
    });
    expect(row!.steps.at(-1)?.title).toContain("QA SuperAdmin");
  });

  it("names a call-off by its absence", () => {
    const callOff = { ...swap, type: "calloff", targetEmpId: null, absenceTypeId: 4 };
    const [row] = build([callOff as ShiftRequest], [], { absenceNameOf: () => "Sick" }).waiting;
    expect(row!.title).toBe("Sick call-off");
  });

  it("calls the viewer you when they are the other side of the request", () => {
    expect(build([swap], [], { viewerEmpId: "emp-2" }).waiting[0]!.title).toBe("Swap with you");
  });

  it("keeps the area on a shift name another area shares", () => {
    const request = {
      ...pickupTheyTook,
      targetSegments: [{ shiftId: 5, jobId: 1, position: 0, shiftName: "Day Shift" }],
    } as unknown as ShiftRequest;
    const [row] = build([request], [], {
      shiftLabelById: new Map([[5, "Day Shift (East Wing)"]]),
    }).past;
    expect(row!.detail).toBe("Day Shift (East Wing), Mon, Oct 19");
  });

  it("keeps a request a teammate hasn't answered among the waiting ones", () => {
    const [row] = build([{ ...swap, status: "open" } as ShiftRequest], [], {
      viewerCanApproveShifts: true,
    }).waiting;
    expect(row).toMatchObject({
      needsViewer: false,
      waitingOn: "Waiting for Margaret to respond",
      reviewHref: null,
    });
  });

  it("waits on the viewer only when they can answer it", () => {
    const needs = (context: Parameters<typeof buildPersonRequestRows>[4], person = profile) =>
      build([swap], [person], context).waiting.map((row) => row.needsViewer);
    const deletion = { ...profile, type: "account_deletion", requestedChanges: {} };
    expect(needs({})).toEqual([false, false]);
    expect(needs({ viewerCanApproveShifts: true })).toEqual([false, true]);
    expect(needs({ viewerCanManageEmployees: true })).toEqual([true, false]);
    // Nobody decides their own, and only a Super Admin deletes an account.
    expect(needs({ viewerCanManageEmployees: true, viewerUserId: "user-emp" })[0]).toBe(false);
    expect(needs({ viewerCanManageEmployees: true }, deletion as never)[0]).toBe(false);
    expect(needs({ viewerIsSuperAdmin: true }, deletion as never)[0]).toBe(true);
  });

  it("calls a rejected name change declined", () => {
    const [row] = build(
      [],
      [
        {
          ...profile,
          status: "rejected",
          resolvedAt: "2026-10-20T18:00:00Z",
        } as ProfileChangeRequest,
      ],
    ).past;
    expect(row).toMatchObject({
      outcome: "Declined",
      title: "Asked to change name to Ann Hart-Lee",
    });
  });

  it("leaves out someone else's account request", () => {
    expect(build([], [{ ...profile, requesterEmployeeId: "emp-9" }])).toEqual({
      waiting: [],
      past: [],
    });
  });
});

describe("requestRowsInRange", () => {
  it("keeps the requests answered inside the period", () => {
    const { past } = build([pickupTheyTook], []);
    const inRange = (startDate: string, endDate: string) =>
      requestRowsInRange(past, { startDate, endDate }).length;
    expect(inRange("2026-10-15", "2026-10-15")).toBe(1);
    expect(inRange("2026-10-16", "2026-10-31")).toBe(0);
  });
});
