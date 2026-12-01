import { describe, expect, it } from "vitest";
import { darkMobileColors, mobileColors } from "../../theme/tokens";
import { EMPTY_SCENE_SHADE } from "./EmptyScene";

function over(ground: string, shade: { color: string; opacity: number }): number[] {
  const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const top = channels(shade.color);
  return channels(ground).map((value, i) =>
    Math.round(value * (1 - shade.opacity) + top[i] * shade.opacity),
  );
}

describe("the empty scene's see-through ink", () => {
  it("lands on the scenes' gray on the light page", () => {
    over(mobileColors.background, EMPTY_SCENE_SHADE.light).forEach((value, i) =>
      expect(Math.abs(value - [0xc7, 0xc7, 0xcc][i])).toBeLessThanOrEqual(3),
    );
  });

  it("lands on the scenes' gray on the dark page", () => {
    over(darkMobileColors.background, EMPTY_SCENE_SHADE.dark).forEach((value, i) =>
      expect(Math.abs(value - [0x48, 0x48, 0x4a][i])).toBeLessThanOrEqual(3),
    );
  });
});
