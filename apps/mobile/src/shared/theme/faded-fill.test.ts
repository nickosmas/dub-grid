import { describe, expect, it } from "vitest";
import { FADED_FILL, fadedFill } from "./faded-fill";
import { darkMobileColors, mobileColors, raisedDarkMobileColors } from "./tokens";

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const FILLS = [
  ["buttonPrimaryBg", "textInverse"],
  ["buttonDangerBg", "textInverse"],
  ["buttonSuccessBg", "textInverse"],
  ["buttonWarningBg", "buttonWarningFg"],
] as const;

describe.each([
  ["light", mobileColors],
  ["dark", darkMobileColors],
  ["a dark sheet", raisedDarkMobileColors],
])("a filled button that can't be pressed yet, %s", (_name, colors) => {
  it.each(FILLS)("reads on a faded %s", (fill, label) => {
    for (const ground of [colors.background, colors.surface]) {
      const under = channels(ground);
      const faded = channels(colors[fill]).map(
        (v, i) => v * FADED_FILL + under[i]! * (1 - FADED_FILL),
      );
      expect(ratio(channels(colors[label]), faded)).toBeGreaterThanOrEqual(3);
      expect(ratio(faded, under)).toBeGreaterThanOrEqual(1.5);
    }
  });

  it("is plainly fainter than one that can", () => {
    const under = channels(colors.surface);
    const fill = channels(colors.buttonPrimaryBg);
    const faded = fill.map((v, i) => v * FADED_FILL + under[i]! * (1 - FADED_FILL));
    expect(ratio(faded, fill)).toBeGreaterThanOrEqual(1.3);
  });
});

it("keeps the button's own hue", () => {
  expect(fadedFill("#2563EB")).toBe(`rgba(37, 99, 235, ${FADED_FILL})`);
});
