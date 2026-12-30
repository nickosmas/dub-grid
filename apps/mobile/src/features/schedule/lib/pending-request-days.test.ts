import { describe, expect, it } from "vitest";
import {
  describePendingRequestBanner,
  findPendingRequestOn,
  hasPendingRequestOn,
  isInWaitingRequestOn,
  newRequestRulesOn,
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

describe("findPendingRequestOn", () => {
  it("finds the waiting request on the person's shift that day", () => {
    const swap = request({ type: "swap", targetEmpId: "diane", targetShiftDate: "2026-12-09" });
    expect(findPendingRequestOn([swap], "kenneth", "2026-12-07")).toBe(swap);
    expect(findPendingRequestOn([swap], "diane", "2026-12-09")).toBe(swap);
    expect(findPendingRequestOn([swap], "diane", "2026-12-07")).toBe(null);
  });

  it("skips a decided request and a shift someone would only gain", () => {
    expect(findPendingRequestOn([request({ status: "approved" })], "kenneth", "2026-12-07")).toBe(
      null,
    );
    expect(
      findPendingRequestOn([request({ status: "pending_approval" })], "kenneth", "2026-12-07"),
    ).toBe(null);
  });
});

describe("newRequestRulesOn", () => {
  const rules = (...requests: Request[]) => newRequestRulesOn(requests, "diane", "2026-12-07");
  const open = { canAsk: true, canAskAbsence: true };
  const closed = { canAsk: false, canAskAbsence: false };

  it("leaves a day with nothing waiting on it open", () => {
    expect(rules()).toEqual(open);
    expect(rules(request({ requesterEmpId: "diane", status: "expired" }))).toEqual(open);
    expect(rules(request({ requesterEmpId: "diane", requesterShiftDate: "2026-12-08" }))).toEqual(
      open,
    );
  });

  it("closes the day for a teammate asked to swap, on their own date only", () => {
    const swap = request({ type: "swap", targetEmpId: "diane", targetShiftDate: "2026-12-07" });
    expect(rules(swap)).toEqual(closed);
    expect(rules({ ...swap, status: "pending_approval" })).toEqual(closed);
    expect(rules({ ...swap, targetShiftDate: "2026-12-09" })).toEqual(open);
  });

  it("closes the day for someone holding a claim on another shift that day", () => {
    expect(
      rules(
        request({
          status: "pending_approval",
          targetEmpId: "diane",
          targetShiftDate: "2026-12-07",
        }),
      ),
    ).toEqual(closed);
  });

  it("closes the day while an absence they asked for waits", () => {
    expect(rules(request({ requesterEmpId: "diane", type: "calloff" }))).toEqual(closed);
    expect(
      rules(request({ requesterEmpId: "diane", targetEmpId: "kenneth", absenceTypeId: 3 })),
    ).toEqual(closed);
  });

  it("allows a drop or a swap, but no absence, beside a shift they only volunteered for or called off", () => {
    const dropOnly = { canAsk: true, canAskAbsence: false };
    expect(rules(request({ requesterEmpId: "diane", status: "pending_approval" }))).toEqual(
      dropOnly,
    );
    expect(rules(request({ requesterEmpId: "diane", parentRequestId: "c-1" }))).toEqual(dropOnly);
  });
});

describe("isInWaitingRequestOn", () => {
  const swap = request({ type: "swap", targetEmpId: "diane", targetShiftDate: "2026-12-09" });

  it("finds both people of a waiting request, each on their own date", () => {
    expect(isInWaitingRequestOn([swap], "kenneth", "2026-12-07")).toBe(true);
    expect(isInWaitingRequestOn([swap], "diane", "2026-12-09")).toBe(true);
    expect(isInWaitingRequestOn([swap], "diane", "2026-12-07")).toBe(false);
  });

  it("forgets a decided request", () => {
    expect(isInWaitingRequestOn([{ ...swap, status: "approved" }], "diane", "2026-12-09")).toBe(
      false,
    );
  });
});

describe("describePendingRequestBanner", () => {
  const names = { requesterName: "Kenneth Brown", targetName: "Diane Patterson" };
  const ask = (overrides: Partial<Parameters<typeof describePendingRequestBanner>[0]>) => ({
    type: "swap" as const,
    status: "open" as const,
    requesterEmpId: "kenneth",
    targetEmpId: "diane",
    ...names,
    ...overrides,
  });

  const staff = (employeeId: string) => ({ employeeId, canApprove: false });

  it("says what a swap is and that it waits on the teammate, in slate", () => {
    expect(describePendingRequestBanner(ask({}), staff("kenneth"))).toEqual({
      tone: "teammate",
      glyph: "arrows",
      title: "Swap with Diane Patterson",
      line: "Waiting for Diane",
    });
  });

  it("names the asker to the teammate a swap waits on", () => {
    expect(describePendingRequestBanner(ask({}), staff("diane"))).toMatchObject({
      title: "Swap with Kenneth Brown",
      line: "Waiting for your answer",
    });
  });

  it("waits on a manager, in amber, once the teammate accepts", () => {
    expect(
      describePendingRequestBanner(ask({ status: "pending_approval" }), staff("kenneth")),
    ).toMatchObject({
      tone: "manager",
      line: "Diane accepted, waiting for a manager",
    });
  });

  it("reads a call-off as waiting on a manager", () => {
    expect(
      describePendingRequestBanner(
        ask({ type: "calloff", status: "pending_approval", targetEmpId: null, targetName: null }),
        staff("kenneth"),
      ),
    ).toEqual({
      tone: "manager",
      glyph: "arrow_down",
      title: "Call-off",
      line: "Waiting for a manager",
    });
  });

  it("reads an offered shift as given away, waiting for a taker", () => {
    expect(
      describePendingRequestBanner(
        ask({ type: "pickup", targetEmpId: null, targetName: null }),
        staff("kenneth"),
      ),
    ).toEqual({
      tone: "teammate",
      glyph: "arrow_out",
      title: "Offered for pickup",
      line: "Waiting for someone to pick it up",
    });
    expect(describePendingRequestBanner(ask({ type: "pickup" }), staff("kenneth"))).toMatchObject({
      title: "Offered to Diane Patterson",
      line: "Waiting for Diane",
    });
  });

  it("says it waits on you when you can approve it, never your own", () => {
    const accepted = ask({ status: "pending_approval" });
    expect(
      describePendingRequestBanner(accepted, { employeeId: "sam", canApprove: true }),
    ).toMatchObject({ line: "Diane accepted, waiting for your approval" });
    expect(
      describePendingRequestBanner(accepted, { employeeId: "kenneth", canApprove: true }),
    ).toMatchObject({ line: "Diane accepted, waiting for a manager" });
  });

  it("names the other side of the shift it is read on", () => {
    const sam = { employeeId: "sam", canApprove: true };
    expect(describePendingRequestBanner(ask({}), sam, "kenneth").title).toBe(
      "Swap with Diane Patterson",
    );
    expect(describePendingRequestBanner(ask({}), sam, "diane").title).toBe(
      "Swap with Kenneth Brown",
    );
    expect(describePendingRequestBanner(ask({}), staff("diane"), "kenneth").title).toBe(
      "Swap with you",
    );
  });

  it("says you when a shift was offered to you", () => {
    expect(describePendingRequestBanner(ask({ type: "pickup" }), staff("diane")).title).toBe(
      "Offered to you",
    );
  });
});
