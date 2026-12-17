import { describe, expect, it } from "vitest";
import { PILL_BACK_AT, PILL_GROW_FROM, TURN_SPRING, weekAt } from "./turn";

describe("the calm page turning to the week and back", () => {
  it("starts the week at the pill, a little smaller and unseen, and lands it in place", () => {
    expect(weekAt(0, 480)).toEqual({ translateY: 480, scale: PILL_GROW_FROM, opacity: 0 });
    expect(weekAt(1, 480)).toEqual({ translateY: 0, scale: 1, opacity: 1 });
  });

  it("starts the fold where a scrolled page had the week, and still lands on the pill", () => {
    expect(weekAt(1, 480, 120).translateY).toBe(-120);
    expect(weekAt(0, 480, 120).translateY).toBe(480);
  });

  it("never jumps on the way", () => {
    for (let turn = 0; turn < 1; turn += 0.05) {
      const here = weekAt(turn, 400);
      const next = weekAt(turn + 0.05, 400);
      expect(next.opacity).toBeGreaterThanOrEqual(here.opacity);
      expect(here.translateY - next.translateY).toBeCloseTo(20);
    }
  });

  it("hands over between the pill and the week, never one read through the other", () => {
    expect(weekAt(PILL_BACK_AT, 400).opacity).toBe(0);
    expect(PILL_BACK_AT).toBeGreaterThan(0.1);
  });

  it("settles without a bounce", () => {
    expect(TURN_SPRING.dampingRatio).toBe(1);
  });
});
