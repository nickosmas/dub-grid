import { describe, expect, it } from "vitest";
import {
  canReviewEveryRequest,
  canSeeAllOpenShifts,
  isCalloffShiftHidden,
} from "./open-shift-visibility";

const HIDDEN = { coverageGap: "matched", calloff: "hidden" } as const;
const leftover = { status: "open", parentRequestId: "call-off" };

describe("isCalloffShiftHidden", () => {
  it("hides an open shift a call-off left from staff when the setting is Hidden", () => {
    expect(isCalloffShiftHidden(leftover, HIDDEN, {})).toBe(true);
    expect(isCalloffShiftHidden(leftover, { ...HIDDEN, calloff: "matched" }, {})).toBe(false);
    expect(isCalloffShiftHidden(leftover, undefined, {})).toBe(false);
  });

  it("keeps a shift a teammate offered, and one already claimed", () => {
    expect(isCalloffShiftHidden({ status: "open", parentRequestId: null }, HIDDEN, {})).toBe(false);
    expect(isCalloffShiftHidden({ ...leftover, status: "pending_approval" }, HIDDEN, {})).toBe(
      false,
    );
  });

  it("never hides one from whoever staffs the schedule", () => {
    expect(isCalloffShiftHidden(leftover, HIDDEN, { canEditShifts: true })).toBe(false);
    expect(canSeeAllOpenShifts({ canManageEmployees: true })).toBe(true);
    expect(canSeeAllOpenShifts({})).toBe(false);
  });
});

describe("canReviewEveryRequest", () => {
  it("includes someone who only approves requests", () => {
    expect(canReviewEveryRequest({ canApproveShiftRequests: true })).toBe(true);
    expect(canReviewEveryRequest({ canManageEmployees: true })).toBe(true);
    expect(canReviewEveryRequest({})).toBe(false);
  });
});
