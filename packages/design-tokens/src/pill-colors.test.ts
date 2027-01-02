import { describe, expect, it } from "vitest";
import {
  absenceStripeCss,
  colorDistance,
  resolveAbsenceStripes,
  toDarkDotColor,
  toDarkPillColors,
} from "./pill-colors";

// The Settings color presets (apps/web/src/lib/colors.ts), Standard then Lighter.
const PRESETS = [
  "#E2E8F0",
  "#C9CBCD",
  "#FFBEBF",
  "#FFBD97",
  "#F5D2B6",
  "#FFDA90",
  "#F9EE82",
  "#CEEFA0",
  "#A0E19C",
  "#B7E7C2",
  "#8BE1CB",
  "#9BEDF3",
  "#8EDAFB",
  "#B9DAFF",
  "#DCDBFE",
  "#ECCAFF",
  "#FEB1EA",
  "#FECFE3",
  "#FFDFDE",
  "#FFE2C9",
  "#FFF0D0",
  "#F7F7C0",
  "#E1EDCF",
  "#CAFADF",
  "#C2FEFF",
  "#C9EFFF",
  "#EFF4FF",
  "#F3E2FF",
  "#FFE9F4",
  "#F4EFE6",
];

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(left: string, right: string): number {
  const [hi, lo] = [luminance(left), luminance(right)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

describe("resolveAbsenceStripes", () => {
  it("reproduces the approved Sick pair", () => {
    const stripes = resolveAbsenceStripes("#FECACA", false);
    expect(stripes.stripeA).toBe("#FECACA");
    expect(stripes.stripeB).toBe("#FEE2E2");
  });

  it("keeps a deep tone of the absence's own hue for light text", () => {
    const { text } = resolveAbsenceStripes("#FECACA", false);
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(text.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g + 60);
    expect(g).toBe(b);
  });

  it.each([false, true])(
    "gives every preset text of at least 4.5:1 on both stripes (dark %s)",
    (isDark) => {
      for (const preset of PRESETS) {
        const { stripeA, stripeB, text } = resolveAbsenceStripes(preset, isDark);
        expect(contrast(text, stripeA), `${preset} on A`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(text, stripeB), `${preset} on B`).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it.each([false, true])("keeps every preset's stripes visibly apart (dark %s)", (isDark) => {
    for (const preset of PRESETS) {
      const { stripeA, stripeB } = resolveAbsenceStripes(preset, isDark);
      expect(contrast(stripeA, stripeB), preset).toBeGreaterThanOrEqual(1.15);
    }
  });

  it("separates a near-white color by darkening stripe A", () => {
    const { stripeA, stripeB } = resolveAbsenceStripes("#FFFFFF", false);
    expect(stripeB).toBe("#FFFFFF");
    expect(contrast(stripeA, stripeB)).toBeGreaterThanOrEqual(1.15);
  });

  it("darkens toward the page in dark mode", () => {
    const { stripeA, stripeB } = resolveAbsenceStripes("#FECACA", true);
    expect(luminance(stripeB)).toBeLessThan(luminance(stripeA));
  });

  it.each(["", "not-a-color", "#12"])("falls back safely for %j", (bad) => {
    const stripes = resolveAbsenceStripes(bad, false);
    expect(stripes.stripeA).toMatch(/^#[0-9A-F]{6}$/);
    expect(contrast(stripes.text, stripes.stripeA)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("toDarkPillColors", () => {
  it("keeps every preset readable", () => {
    for (const preset of PRESETS) {
      const { bg, text } = toDarkPillColors(preset);
      expect(contrast(bg, text), preset).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps every two presets apart", () => {
    const dark = PRESETS.map((preset) => toDarkPillColors(preset).bg);
    for (const [index, color] of dark.entries()) {
      for (const other of dark.slice(index + 1)) {
        expect(colorDistance(color, other), `${color} and ${other}`).toBeGreaterThan(0.025);
      }
    }
  });

  it("keeps a gray gray", () => {
    const { bg } = toDarkPillColors("#CCCCCC");
    expect(new Set(bg.slice(1).match(/../g)).size).toBe(1);
  });
});

describe("toDarkDotColor", () => {
  it("dims a schedule note's color and keeps its hue", () => {
    expect(toDarkDotColor("#EF4444")).toBe("#6C0000");
  });
});

describe("colorDistance", () => {
  it("is zero for one color and about one from black to white", () => {
    expect(colorDistance("#FFBEBF", "#FFBEBF")).toBe(0);
    expect(colorDistance("#000000", "#FFFFFF")).toBeCloseTo(1, 2);
  });
});

describe("absence stripe drawing", () => {
  it("writes the approved CSS", () => {
    expect(absenceStripeCss("#FECACA", "#FEE2E2")).toBe(
      "repeating-linear-gradient(135deg, #FECACA 0, #FECACA 6px, #FEE2E2 6px, #FEE2E2 12px) border-box",
    );
  });
});
