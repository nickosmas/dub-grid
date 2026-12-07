import { describe, expect, it } from "vitest";
import { describeShiftRequestResult, type ShiftRequestResultInput } from "./shift-request-result";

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
      title: "Picked up from Aisha Khan",
      approvedLine: "Approved by Dana Lee, Dec 7, 2:14 PM",
    });
  });

  it("reads an open shift as one, and a giver it can't name as no one", () => {
    expect(
      describeShiftRequestResult({ ...base, fromOpenShift: true }, "America/Los_Angeles").title,
    ).toBe("Picked up an open shift");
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
