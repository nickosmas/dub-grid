import { describe, expect, it } from "vitest";
import {
  hasPendingRequestOn,
  pendingRequestDayKey,
  pendingRequestDays,
} from "./pending-request-days";

type Request = Parameters<typeof pendingRequestDays>[0][number];

const request = (overrides: Partial<Request>): Request => ({
  type: "pickup",
  status: "open",
  requesterEmpId: "kenneth",
  requesterShiftDate: "2026-12-07",
  targetEmpId: null,
  targetShiftDate: null,
  parentRequestId: null,
  ...overrides,
});

const days = (...requests: Request[]) => [...pendingRequestDays(requests)].sort();

describe("pendingRequestDays", () => {
  it("marks the asker's shift while a pickup or call-off waits", () => {
    expect(days(request({}))).toEqual(["kenneth_2026-12-07"]);
    expect(days(request({ targetEmpId: "diane" }))).toEqual(["kenneth_2026-12-07"]);
    expect(days(request({ type: "calloff", status: "pending_approval" }))).toEqual([
      "kenneth_2026-12-07",
    ]);
  });

  it("marks both shifts of a swap, each on its own date", () => {
    expect(
      days(request({ type: "swap", targetEmpId: "diane", targetShiftDate: "2026-12-09" })),
    ).toEqual(["diane_2026-12-09", "kenneth_2026-12-07"]);
  });

  it("marks nothing for a shift someone would only gain", () => {
    expect(days(request({ status: "pending_approval" }))).toEqual([]);
    expect(
      days(request({ status: "pending_approval", parentRequestId: "c-1", targetEmpId: "diane" })),
    ).toEqual([]);
  });

  it("forgets a request once it is settled", () => {
    for (const status of ["approved", "rejected", "cancelled", "expired"] as const) {
      expect(days(request({ status }))).toEqual([]);
    }
  });

  it("keys a day by person and date", () => {
    expect(pendingRequestDayKey("kenneth", "2026-12-07")).toBe("kenneth_2026-12-07");
  });

  it("marks only the shift of a double the request is on", () => {
    const shifts = pendingRequestDays([
      request({
        requesterPresentation: {
          segments: [{ shiftId: 80, jobId: 44, startTime: "15:30:00", endTime: "00:00:00" }],
        } as Request["requesterPresentation"],
      }),
    ]);
    const day = { shiftId: 79, jobId: 44 };
    const evening = { shiftId: 80, jobId: 44 };
    expect(hasPendingRequestOn(shifts, "kenneth", "2026-12-07", evening)).toBe(true);
    expect(hasPendingRequestOn(shifts, "kenneth", "2026-12-07", day)).toBe(false);
    expect(hasPendingRequestOn(shifts, "kenneth", "2026-12-08", evening)).toBe(false);
    // With no shift given, any shift of the day counts.
    expect(hasPendingRequestOn(shifts, "kenneth", "2026-12-07")).toBe(true);
  });

  it("marks every shift of the day when the request names none", () => {
    const shifts = pendingRequestDays([request({})]);
    expect(hasPendingRequestOn(shifts, "kenneth", "2026-12-07", { shiftId: 79, jobId: 44 })).toBe(
      true,
    );
  });
});
