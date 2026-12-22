import { describe, expect, it } from "vitest";
import { facesGiveWay } from "./faces-give-way";

describe("facesGiveWay", () => {
  it("fades little by little for as long as the faces move", () => {
    let last = facesGiveWay(0);
    for (let step = 1; step <= 100; step += 1) {
      const now = facesGiveWay(step / 100);
      expect(now.space).toBeLessThan(last.space);
      expect(last.opacity - now.opacity).toBeLessThan(0.02);
      if (step <= 80) expect(now.opacity).toBeLessThan(last.opacity);
      last = now;
    }
  });

  it("starts in place and ends with the space given over", () => {
    expect(facesGiveWay(0)).toEqual({ opacity: 1, space: 1 });
    expect(facesGiveWay(1)).toEqual({ opacity: 0, space: 0 });
  });

  it("holds still when the card is pulled past either end", () => {
    expect(facesGiveWay(-0.1)).toEqual({ opacity: 1, space: 1 });
    expect(facesGiveWay(1.1).opacity).toBe(0);
  });
});
