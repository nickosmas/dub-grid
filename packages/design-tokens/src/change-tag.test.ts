import { describe, expect, it } from "vitest";
import { changeTagColors } from "./change-tag";

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("changeTagColors", () => {
  it.each(Object.entries(changeTagColors))("%s text passes AA on its fill", (_, tag) => {
    expect(contrast(tag.fill, tag.ink)).toBeGreaterThanOrEqual(4.5);
  });
});
