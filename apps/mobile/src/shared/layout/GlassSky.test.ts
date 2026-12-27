import { describe, expect, it } from "vitest";
import { contrast } from "../../features/calm-home/lib/scene";
import { HOLIDAY_WASH, homeWash } from "../theme/home-wash";
import { toLab } from "../theme/oklab";
import { calmGlassTint, washGlassTint } from "./GlassSky";

const LOOKS = [null, ...(Object.keys(HOLIDAY_WASH) as (keyof typeof HOLIDAY_WASH)[])];

describe("washGlassTint", () => {
  it("holds white symbols to AA on every day, in both themes", () => {
    for (const look of LOOKS) {
      for (const isDark of [false, true]) {
        expect(
          contrast("#FFFFFF", washGlassTint(look, isDark)),
          `${look} ${isDark}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps the hue of the top behind it", () => {
    const hue = (hex: string) => Math.atan2(toLab(hex)[2], toLab(hex)[1]);
    for (const look of LOOKS) {
      for (const isDark of [false, true]) {
        const apart = Math.abs(
          hue(washGlassTint(look, isDark)) - hue(homeWash(look, isDark).colors[0]!),
        );
        expect(Math.min(apart, 2 * Math.PI - apart), `${look} ${isDark}`).toBeLessThan(0.12);
      }
    }
  });

  it("stands out from the top it sits on", () => {
    for (const look of LOOKS) {
      for (const isDark of [false, true]) {
        const ground = homeWash(look, isDark).colors[0]!;
        expect(contrast(washGlassTint(look, isDark), ground), `${look} ${isDark}`).toBeGreaterThan(
          isDark ? 1.2 : 1.1,
        );
      }
    }
  });
});

describe("the everyday blue", () => {
  it("never tints the glass a grayer blue than its own", () => {
    const strength = (hex: string) => Math.hypot(toLab(hex)[1], toLab(hex)[2]);
    expect(strength(washGlassTint(null, false))).toBeGreaterThan(
      strength(homeWash(null, false).colors[0]!) * 0.9,
    );
  });
});

describe("calmGlassTint", () => {
  it("tints under light symbols and leaves a pale picture to show through", () => {
    expect(calmGlassTint({ switchGround: "#232B5C", ink: { isLight: true } })).toMatch(/^#/);
    expect(calmGlassTint({ switchGround: "#DDEBF7", ink: { isLight: false } })).toBeNull();
  });
});
