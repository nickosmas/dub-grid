import { describe, expect, it } from "vitest";
import { countNeedsYou, isSwapAwaitingAnswer } from "./needs-you";

describe("countNeedsYou", () => {
  it("counts each approval, plus one for drafts and one for urgent open shifts", () => {
    expect(
      countNeedsYou({
        kind: "manager",
        approvals: 3,
        hasDraftChanges: true,
        hasUrgentOpenShifts: true,
      }),
    ).toBe(5);
    expect(
      countNeedsYou({
        kind: "manager",
        approvals: 0,
        hasDraftChanges: false,
        hasUrgentOpenShifts: true,
      }),
    ).toBe(1);
    expect(
      countNeedsYou({
        kind: "manager",
        approvals: 0,
        hasDraftChanges: false,
        hasUrgentOpenShifts: false,
      }),
    ).toBe(0);
  });

  it("counts only swaps waiting on a staff member", () => {
    expect(countNeedsYou({ kind: "staff", swapsAwaitingYou: 2 })).toBe(2);
    expect(countNeedsYou({ kind: "staff", swapsAwaitingYou: 0 })).toBe(0);
  });

  it("never counts below zero", () => {
    expect(countNeedsYou({ kind: "staff", swapsAwaitingYou: -1 })).toBe(0);
    expect(
      countNeedsYou({
        kind: "manager",
        approvals: -2,
        hasDraftChanges: false,
        hasUrgentOpenShifts: false,
      }),
    ).toBe(0);
  });
});

describe("isSwapAwaitingAnswer", () => {
  const me = "emp-1";

  it("is an open swap offered to you", () => {
    expect(isSwapAwaitingAnswer({ type: "swap", status: "open", targetEmpId: me }, me)).toBe(true);
  });

  it("is not a swap waiting on a manager, offered to someone else, or a pickup", () => {
    expect(
      isSwapAwaitingAnswer({ type: "swap", status: "pending_approval", targetEmpId: me }, me),
    ).toBe(false);
    expect(isSwapAwaitingAnswer({ type: "swap", status: "open", targetEmpId: "emp-2" }, me)).toBe(
      false,
    );
    expect(isSwapAwaitingAnswer({ type: "pickup", status: "open", targetEmpId: me }, me)).toBe(
      false,
    );
  });
});
