import { describe, expect, it } from "vitest";
import { pendingRequestDayKey, pendingRequestDays } from "./pending-request-days";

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
});
