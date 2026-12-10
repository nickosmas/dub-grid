import { describe, expect, it } from "vitest";
import {
  describeDepartedShift,
  describeShiftRequestResult,
  shiftRequestResultTone,
  type ShiftRequestResultInput,
} from "./shift-request-result";

const base: ShiftRequestResultInput = {
  requestType: "pickup",
  fromOpenShift: false,
  otherEmployeeName: "Aisha Khan",
  approvedAt: "2026-12-07T22:14:00Z",
  approvedByName: "Dana Lee",
};

describe("describeShiftRequestResult", () => {
  it("names who the shift was picked up from and who approved it", () => {
    expect(describeShiftRequestResult(base, "America/Los_Angeles")).toEqual({
      kind: "taken",
      title: "Picked up from Aisha Khan",
      approvedLine: "Approved by Dana Lee, Dec 7, 2:14 PM",
    });
  });

  it("reads an open shift as one, and a giver it can't name as no one", () => {
    expect(
      describeShiftRequestResult({ ...base, fromOpenShift: true }, "America/Los_Angeles").title,
    ).toBe("Picked up as an open shift");
    expect(
      describeShiftRequestResult({ ...base, otherEmployeeName: null }, "America/Los_Angeles").title,
    ).toBe("Picked up");
  });

  it("names the swap partner", () => {
    expect(
      describeShiftRequestResult({ ...base, requestType: "swap" }, "America/Los_Angeles").title,
    ).toBe("Swapped with Aisha Khan");
    expect(
      describeShiftRequestResult(
        { ...base, requestType: "swap", otherEmployeeName: null },
        "America/Los_Angeles",
      ).title,
    ).toBe("Swapped");
  });

  it("leaves the approver out when it is hidden from the viewer", () => {
    expect(
      describeShiftRequestResult({ ...base, approvedByName: null }, "America/Los_Angeles")
        .approvedLine,
    ).toBe("Approved Dec 7, 2:14 PM");
  });

  it("says an approval settled on asking was automatic, not a person's", () => {
    expect(
      describeShiftRequestResult({ ...base, approval: "automatic" }, "America/Los_Angeles")
        .approvedLine,
    ).toBe("Approved automatically, Dec 7, 2:14 PM");
  });

  it("calls the reader's own approval theirs", () => {
    expect(
      describeShiftRequestResult({ ...base, approval: "you" }, "America/Los_Angeles").approvedLine,
    ).toBe("Approved by you, Dec 7, 2:14 PM");
  });

  it("dates the approval in the organization's time zone", () => {
    expect(describeShiftRequestResult(base, "America/New_York").approvedLine).toBe(
      "Approved by Dana Lee, Dec 7, 5:14 PM",
    );
  });

  it("survives an unreadable time", () => {
    expect(
      describeShiftRequestResult({ ...base, approvedAt: "not a date" }, "America/Los_Angeles")
        .approvedLine,
    ).toBe("Approved by Dana Lee");
  });
});

describe("describeDepartedShift", () => {
  const departedBase = {
    approvedAt: "2026-12-07T22:14:00Z",
    approvedByName: "Dana Lee",
    otherEmployeeName: null,
  };

  it("names who picked up a given-away shift", () => {
    expect(
      describeDepartedShift(
        { ...departedBase, role: "given", otherEmployeeName: "Aisha Khan" },
        "UTC",
      ).title,
    ).toBe("Picked up by Aisha Khan");
    expect(describeDepartedShift({ ...departedBase, role: "given" }, "UTC").title).toBe(
      "Given away",
    );
  });

  it("reads a call-off plainly, with the same approved line", () => {
    expect(describeDepartedShift({ ...departedBase, role: "called_off" }, "UTC")).toEqual({
      kind: "called_off",
      title: "Called off",
      approvedLine: "Approved by Dana Lee, Dec 7, 10:14 PM",
    });
  });
});

describe("result kinds", () => {
  const at = { approvedAt: "2026-12-07T22:14:00Z", approvedByName: null, otherEmployeeName: null };

  it("names each kind of result", () => {
    expect(describeShiftRequestResult({ ...base, fromOpenShift: true }).kind).toBe("open_shift");
    expect(describeShiftRequestResult({ ...base, requestType: "swap" }).kind).toBe("swapped");
    expect(describeDepartedShift({ ...at, role: "given" }).kind).toBe("given");
  });

  it("reads green for a gained shift, amber for a swap, gray handed on and red called off", () => {
    expect(shiftRequestResultTone("open_shift")).toBe("gained");
    expect(shiftRequestResultTone("taken")).toBe("gained");
    expect(shiftRequestResultTone("swapped")).toBe("changed");
    expect(shiftRequestResultTone("given")).toBe("handed_on");
    expect(shiftRequestResultTone("called_off")).toBe("lost");
  });
});
