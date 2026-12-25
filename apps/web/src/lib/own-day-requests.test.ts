import { describe, expect, it } from "vitest";
import type { ShiftRequest } from "@/types";
import { isRequestOnShift, ownDayRequests } from "./own-day-requests";

const DAY = { shiftId: 1, jobId: 10 };
const EVENING = { shiftId: 2, jobId: 10 };

function request(overrides: Partial<ShiftRequest> & { shift?: typeof DAY } = {}): ShiftRequest {
  const { shift = DAY, ...rest } = overrides;
  return {
    id: "r1",
    type: "pickup",
    status: "open",
    requesterEmpId: "me",
    requesterShiftDate: "2026-12-03",
    requesterState: { kind: "worked", segments: [{ ...shift, position: 0 }] },
    targetEmpId: null,
    targetShiftDate: null,
    absenceTypeId: null,
    parentRequestId: null,
    ...rest,
  } as ShiftRequest;
}

const on = (requests: ShiftRequest[], shifts = [DAY, EVENING]) =>
  ownDayRequests(requests, "me", "2026-12-03", shifts);

describe("ownDayRequests", () => {
  it("leaves a double's other shift free to offer or swap, but not to call off", () => {
    const offered = request();
    expect(on([offered])).toEqual({
      own: [offered],
      viewable: offered,
      canAsk: true,
      canAskAbsence: false,
    });
    expect(isRequestOnShift(offered, DAY)).toBe(true);
    expect(isRequestOnShift(offered, EVENING)).toBe(false);
  });

  it("closes the day while a request carries an absence", () => {
    expect(
      on([request({ type: "calloff", status: "pending_approval", absenceTypeId: 4 })]),
    ).toMatchObject({ canAsk: false, canAskAbsence: false });
    expect(on([request({ targetEmpId: "bob", absenceTypeId: 4 })]).canAsk).toBe(false);
  });

  it("never takes a shift they volunteered for as a request on the one they hold", () => {
    const volunteered = request({ id: "v", status: "pending_approval", shift: EVENING });
    const offered = request({ id: "mine" });
    const day = on([volunteered, offered], [DAY]);
    expect(day.own.map((own) => own.id)).toEqual(["mine"]);
    expect(day.viewable?.id).toBe("mine");
    expect(on([volunteered], [DAY])).toMatchObject({ own: [], viewable: null, canAsk: true });
  });

  it("never takes a call-off's open shift for their own request", () => {
    expect(on([request({ parentRequestId: "call-off" })])).toEqual({
      own: [],
      viewable: null,
      canAsk: true,
      canAskAbsence: true,
    });
  });

  it("closes the day a teammate asked about, and opens that request", () => {
    const swap = request({
      type: "swap",
      requesterEmpId: "bob",
      requesterShiftDate: "2026-12-05",
      targetEmpId: "me",
      targetShiftDate: "2026-12-03",
    });
    expect(on([swap])).toMatchObject({ own: [], canAsk: false });
    expect(on([swap]).viewable).toBe(swap);
  });

  it("ignores decided requests and other days", () => {
    expect(
      on([request({ status: "approved" }), request({ requesterShiftDate: "2026-12-04" })]).own,
    ).toEqual([]);
  });
});
