import { describe, expect, it } from "vitest";
import { readableOn, scenePill } from "./scene-pill";
import { calmFrostColors, calmGlassColors, mobileColors, mobileDarkenTone } from "./tokens";

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};
const LEVELS = ["00", "40", "80", "C0", "FF"];
const ANY = LEVELS.flatMap((r) => LEVELS.flatMap((g) => LEVELS.map((b) => `#${r}${g}${b}`)));

describe("an organization's own pill colors on a calm card", () => {
  it.each([
    ["deep", calmGlassColors, true],
    ["pale", calmFrostColors, false],
  ] as const)(
    "read whatever fill and word they pick, over a %s picture",
    (_name, colors, isDark) => {
      for (const fill of ANY) {
        for (const text of ANY) {
          const picked = { backgroundColor: fill, borderColor: text, textColor: text };
          const pill = scenePill(colors, mobileDarkenTone(picked, isDark));
          expect(ratio(pill.textColor, pill.backgroundColor)).toBeGreaterThanOrEqual(4.5);
        }
      }
    },
  );

  it("leaves a word that already reads, and every other page, alone", () => {
    expect(readableOn("#1E3A8A", "#DBEAFE")).toBe("#1e3a8a");
    const faint = { backgroundColor: "#FFFFFF", borderColor: "#EEEEEE", textColor: "#DDDDDD" };
    expect(scenePill(mobileColors, faint)).toBe(faint);
  });
});
