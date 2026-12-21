import { describe, expect, it } from "vitest";
import { HOLIDAY_WASH, auroraStops, homeWash, type HomeWash } from "./home-wash";
import {
  darkMobileColors,
  mobileColors,
  mobileSoftGradient,
  mobileSoftGradientStops,
} from "./tokens";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

function at({ colors, locations }: HomeWash, y: number): number[] {
  const next = locations.findIndex((location) => location >= y);
  if (next <= 0) return rgb(colors[0]);
  const mix = (y - locations[next - 1]) / (locations[next] - locations[next - 1]);
  const [a, b] = [rgb(colors[next - 1]), rgb(colors[next])];
  return a.map((v, i) => v + (b[i] - v) * mix);
}

// The eyebrows and caption are white at 80% over the wash.
const eyebrowOver = (ground: number[]) => ground.map((v) => v * 0.2 + 0.8);
const eyebrow = (wash: HomeWash, y: number) => ratio(eyebrowOver(at(wash, y)), at(wash, y));

// The caption under the week's hours sits about a third of the way down.
const CAPTION = 0.35;
const looks = Object.keys(HOLIDAY_WASH) as (keyof typeof HOLIDAY_WASH)[];

describe("homeWash", () => {
  it("keeps the blue on an ordinary day", () => {
    expect(homeWash(null, false).colors[0]).toBe("#2D5BE3");
    expect(homeWash(null, true).colors[0]).toBe("#1E3A9E");
  });

  it("ends every look on the page's own ground", () => {
    for (const look of looks) {
      expect(homeWash(look, false).colors.at(-1)).toBe("#FFFFFF");
      expect(homeWash(look, true).colors.at(-1)).toBe("#000000");
    }
  });

  it("reads the caption under the hours at least as well as the blue does", () => {
    const blue = eyebrow(homeWash(null, false), CAPTION);
    for (const look of looks) {
      expect(eyebrow(homeWash(look, false), CAPTION), look).toBeGreaterThanOrEqual(blue);
      expect(eyebrow(homeWash(look, true), CAPTION), look).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the greeting and the date clear on every top", () => {
    for (const look of looks) {
      for (const isDark of [false, true]) {
        const wash = homeWash(look, isDark);
        expect(ratio([1, 1, 1], at(wash, 0.1)), look).toBeGreaterThanOrEqual(4.5);
        expect(eyebrow(wash, 0.08), look).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe("auroraStops", () => {
  const over = (stop: string, page: string) => {
    const [r, g, b, a] = stop.match(/[\d.]+/g)!.map(Number);
    return [r, g, b].map((v, i) => (v / 255) * a + rgb(page)[i] * (1 - a));
  };

  it("keeps the brand's halo on an ordinary day", () => {
    for (const isDark of [false, true])
      expect(auroraStops(null, isDark)).toEqual(mobileSoftGradientStops("aurora", isDark));
  });

  it("reads every word of signing in over each day's halo, and still shows its color", () => {
    for (const look of looks) {
      for (const isDark of [false, true]) {
        const colors = isDark ? darkMobileColors : mobileColors;
        const stops = auroraStops(look, isDark);
        // The wordmark sits at the top; the form's words from the middle stop down.
        expect(
          ratio(rgb(colors.textPrimary), over(stops[0], colors.background)),
          look,
        ).toBeGreaterThanOrEqual(4.5);
        for (const ink of ["textPrimary", "textSecondary", "textMuted"] as const)
          expect(
            ratio(rgb(colors[ink]), over(stops[1], colors.background)),
            `${look} ${ink}`,
          ).toBeGreaterThanOrEqual(4.5);
        expect(
          ratio(over(stops[0], colors.background), rgb(colors.background)),
          look,
        ).toBeGreaterThanOrEqual(isDark ? 1.2 : 1.1);
        expect(stops[2]).toMatch(/,0\)$/);
      }
    }
  });

  it("keeps a field standing out from every day's halo, all the way down to the page", () => {
    const { locations } = mobileSoftGradient;
    const tint = (color: string, ground: number[]) => {
      const [r, g, b, a] = color.match(/[\d.]+/g)!.map(Number);
      return [r, g, b].map((v, i) => (v / 255) * a + ground[i] * (1 - a));
    };
    for (const look of [null, ...looks]) {
      for (const isDark of [false, true]) {
        const colors = isDark ? darkMobileColors : mobileColors;
        const stops = auroraStops(look, isDark).map((stop) => over(stop, colors.background));
        // The first field sits about 257 points down: 27% of the tallest phone.
        for (let y = 0.25; y <= 1; y += 0.05) {
          const next = Math.max(
            1,
            locations.findIndex((location) => location >= y - 1e-9),
          );
          const from = locations[next - 1]!;
          const mix = (y - from) / (locations[next]! - from);
          const ground = stops[next - 1]!.map((v, i) => v + (stops[next]![i]! - v) * mix);
          const field = tint(colors.inputBackgroundOnHalo, ground);
          const where = `${look} ${isDark} ${y.toFixed(2)}`;
          expect(ratio(field, ground), where).toBeGreaterThanOrEqual(isDark ? 1.2 : 1.1);
          for (const ink of ["textPrimary", "textMuted"] as const)
            expect(ratio(rgb(colors[ink]), field), `${where} ${ink}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
