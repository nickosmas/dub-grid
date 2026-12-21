import { describe, expect, it } from "vitest";
import { mobileHomeGlass } from "../../../shared/theme/tokens";
import { CALM_BUTTON } from "./scene";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = ([r, g, b]: number[]) => {
  const f = (v: number) =>
    v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
  return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
};
const ratio = (a: number[], b: number[]) => {
  const [lo, hi] = [lum(a), lum(b)].sort((x, y) => x - y);
  return (hi! + 0.05) / (lo! + 0.05);
};
const over = (rgba: string, ground: number[]) => {
  const [r, g, b, a] = rgba.match(/[\d.]+/g)!.map(Number);
  return [r!, g!, b!].map((c, i) => c * a! + ground[i]! * (1 - a!));
};

// The palest and deepest grounds the calm top sits on.
const PALE = ["#FFFFFF", "#F4F6FB", "#E3EAF5", "#F2F8FE"].map(rgb);
const DEEP = ["#172142", "#253257", "#3D4E7E"].map(rgb);

describe("the calm page's round buttons show on every sky", () => {
  it("parts from a pale sky by fill, and more by its edge", () => {
    for (const ground of PALE) {
      expect(ratio(over(CALM_BUTTON.onPale.fill, ground), ground)).toBeGreaterThanOrEqual(1.1);
      expect(ratio(over(CALM_BUTTON.onPale.edge, ground), ground)).toBeGreaterThanOrEqual(1.3);
    }
  });
  it("parts from a deep sky by fill, and more by its edge", () => {
    for (const ground of DEEP) {
      expect(ratio(over(CALM_BUTTON.onDeep.fill, ground), ground)).toBeGreaterThanOrEqual(1.2);
      expect(ratio(over(CALM_BUTTON.onDeep.edge, ground), ground)).toBeGreaterThanOrEqual(1.3);
    }
  });
});

describe("My schedule | Team on a pale sky", () => {
  it("raises its chosen segment clear of the track", () => {
    for (const ground of PALE) {
      const track = over(mobileHomeGlass.pale.track, ground);
      expect(ratio(rgb(mobileHomeGlass.pale.thumb), track)).toBeGreaterThanOrEqual(1.15);
      expect(ratio(over(mobileHomeGlass.pale.trackEdge, ground), ground)).toBeGreaterThanOrEqual(
        1.3,
      );
    }
  });
});
