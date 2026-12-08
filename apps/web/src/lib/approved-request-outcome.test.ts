import { describe, expect, it } from "vitest";
import type { ApprovedRequestChange } from "@/types";
import {
  approvedDayOutcome,
  approvedRequestOutcome,
  approvedShiftOutcomes,
} from "./approved-request-outcome";

const NAMES: Record<string, string> = {
  diane: "Diane Patterson",
  carol: "Carol Henderson",
  laura: "Laura Marshall",
  thomas: "Thomas Crawford",
};
const nameOf = (empId: string) => NAMES[empId] ?? null;

const request = (overrides: Partial<ApprovedRequestChange>): ApprovedRequestChange => ({
  requestId: "r1",
  type: "pickup",
  requesterEmpId: "laura",
  targetEmpId: "thomas",
  fromCallOff: false,
  ...overrides,
});

describe("approvedRequestOutcome", () => {
  it("is nothing for a publish", () => {
    expect(approvedRequestOutcome({ empId: "laura", kind: "new" }, nameOf)).toBeNull();
  });

  it("names a pickup from both sides", () => {
    const approvedRequest = request({});

    expect(
      approvedRequestOutcome({ empId: "thomas", kind: "new", approvedRequest }, nameOf),
    ).toEqual({ label: "Picked up", kind: "new", title: "Picked up from Laura Marshall" });
    expect(
      approvedRequestOutcome({ empId: "laura", kind: "deleted", approvedRequest }, nameOf),
    ).toEqual({ label: "Given away", kind: "deleted", title: "Picked up by Thomas Crawford" });
  });

  it("tells giver from taker when both days only changed", () => {
    const approvedRequest = request({});

    expect(
      approvedRequestOutcome({ empId: "laura", kind: "modified", approvedRequest }, nameOf)?.label,
    ).toBe("Given away");
    expect(
      approvedRequestOutcome({ empId: "thomas", kind: "modified", approvedRequest }, nameOf)?.label,
    ).toBe("Picked up");
  });

  it("calls a volunteer's or a call-off claimer's shift an open shift", () => {
    expect(
      approvedRequestOutcome(
        {
          empId: "thomas",
          kind: "modified",
          approvedRequest: request({ requesterEmpId: "thomas", targetEmpId: null }),
        },
        nameOf,
      ),
    ).toEqual({ label: "Picked up", kind: "modified", title: "Picked up as an open shift" });
    expect(
      approvedRequestOutcome(
        { empId: "thomas", kind: "new", approvedRequest: request({ fromCallOff: true }) },
        nameOf,
      )?.title,
    ).toBe("Picked up as an open shift");
  });

  it("names the other person in a swap", () => {
    const approvedRequest = request({
      type: "swap",
      requesterEmpId: "diane",
      targetEmpId: "carol",
    });

    expect(
      approvedRequestOutcome({ empId: "diane", kind: "modified", approvedRequest }, nameOf),
    ).toEqual({ label: "Swapped", kind: "modified", title: "Swapped with Carol Henderson" });
    expect(
      approvedRequestOutcome({ empId: "carol", kind: "modified", approvedRequest }, nameOf)?.title,
    ).toBe("Swapped with Diane Patterson");
  });

  it("calls off in amber", () => {
    expect(
      approvedRequestOutcome(
        {
          empId: "carol",
          kind: "modified",
          approvedRequest: request({ type: "calloff", requesterEmpId: "carol", targetEmpId: null }),
        },
        nameOf,
      ),
    ).toEqual({ label: "Called off", kind: "modified", title: "Called off" });
  });

  it("leaves out a name it can't find", () => {
    expect(
      approvedRequestOutcome(
        {
          empId: "laura",
          kind: "deleted",
          approvedRequest: request({ targetEmpId: "someone-hidden" }),
        },
        nameOf,
      )?.title,
    ).toBe("Given away");
  });
});

describe("approvedShiftOutcomes", () => {
  const day = { shiftId: 1, jobId: 10, start: null, end: null };
  const request = (type: ApprovedRequestChange["type"]): ApprovedRequestChange => ({
    requestId: "r1",
    type,
    requesterEmpId: "laura",
    targetEmpId: "brian",
    fromCallOff: false,
  });

  it("tags only the shift a pickup moved, not the day's other shift", () => {
    const outcomes = approvedShiftOutcomes({
      approvedRequest: request("pickup"),
      shiftChanges: [
        {
          item: "shift",
          shiftKey: "picked",
          kind: "added",
          from: null,
          to: day,
          requestRole: "taken",
        },
      ],
    });
    expect(outcomes).toEqual(new Map([["picked", { label: "Picked up", kind: "new" }]]));
  });

  it("names a swap both ways, and a given or called-off shift by what happened", () => {
    expect(
      approvedShiftOutcomes({
        approvedRequest: request("swap"),
        shiftChanges: [
          {
            item: "shift",
            shiftKey: "a",
            kind: "removed",
            from: day,
            to: null,
            requestRole: "given",
          },
          {
            item: "shift",
            shiftKey: "b",
            kind: "added",
            from: null,
            to: day,
            requestRole: "taken",
          },
        ],
      }),
    ).toEqual(
      new Map([
        ["a", { label: "Swapped", kind: "modified" }],
        ["b", { label: "Swapped", kind: "modified" }],
      ]),
    );
    expect(
      approvedShiftOutcomes({
        approvedRequest: request("pickup"),
        shiftChanges: [
          {
            item: "shift",
            shiftKey: "a",
            kind: "removed",
            from: day,
            to: null,
            requestRole: "given",
          },
        ],
      })?.get("a"),
    ).toEqual({ label: "Given away", kind: "deleted" });
    expect(
      approvedShiftOutcomes({
        approvedRequest: request("calloff"),
        shiftChanges: [
          {
            item: "shift",
            shiftKey: "a",
            kind: "removed",
            from: day,
            to: null,
            requestRole: "called_off",
          },
        ],
      })?.get("a"),
    ).toEqual({ label: "Called off", kind: "deleted" });
  });

  it("knows nothing per shift for a change read without its shifts", () => {
    expect(approvedShiftOutcomes({ approvedRequest: request("pickup") })).toBeNull();
  });
});

describe("approvedDayOutcome", () => {
  const day = { shiftId: 1, jobId: 10, start: null, end: null };
  const pickup: ApprovedRequestChange = {
    requestId: "r1",
    type: "pickup",
    requesterEmpId: "laura",
    targetEmpId: "brian",
    fromCallOff: false,
  };

  it("reads a pickup beside a kept shift as a gained shift, green", () => {
    const outcome = approvedDayOutcome(
      {
        empId: "brian",
        kind: "modified",
        approvedRequest: pickup,
        shiftChanges: [
          {
            item: "shift",
            shiftKey: "k",
            kind: "added",
            from: null,
            to: day,
            requestRole: "taken",
          },
        ],
      },
      () => null,
    );
    expect(outcome).toMatchObject({ label: "Picked up", kind: "new" });
  });

  it("reads a swap as a swap", () => {
    const outcome = approvedDayOutcome(
      {
        empId: "laura",
        kind: "modified",
        approvedRequest: { ...pickup, type: "swap" },
        shiftChanges: [
          {
            item: "shift",
            shiftKey: "a",
            kind: "removed",
            from: day,
            to: null,
            requestRole: "given",
          },
          {
            item: "shift",
            shiftKey: "b",
            kind: "added",
            from: null,
            to: day,
            requestRole: "taken",
          },
        ],
      },
      () => null,
    );
    expect(outcome).toMatchObject({ label: "Swapped", kind: "modified" });
  });

  it("keeps the day's own outcome without per-shift records", () => {
    expect(
      approvedDayOutcome({ empId: "brian", kind: "modified", approvedRequest: pickup }, () => null),
    ).toMatchObject({ label: "Picked up", kind: "modified" });
  });
});
