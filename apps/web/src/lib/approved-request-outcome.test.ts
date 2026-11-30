import { describe, expect, it } from "vitest";
import type { ApprovedRequestChange } from "@/types";
import { approvedRequestOutcome } from "./approved-request-outcome";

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
    ).toEqual({ label: "Picked up", kind: "modified", title: "Picked up an open shift" });
    expect(
      approvedRequestOutcome(
        { empId: "thomas", kind: "new", approvedRequest: request({ fromCallOff: true }) },
        nameOf,
      )?.title,
    ).toBe("Picked up an open shift");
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
