import { describe, expect, it } from "vitest";
import { HOLIDAY_WASH, homeWash, type HomeWash } from "./home-wash";
import { fastestPace } from "./steady-wash";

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

// The eyebrows and caption are white at 98% over the wash.
const eyebrowOver = (ground: number[]) => ground.map((v) => v * 0.02 + 0.98);
const eyebrow = (wash: HomeWash, y: number) => ratio(eyebrowOver(at(wash, y)), at(wash, y));

// The caption under the week's hours sits about a third of the way down.
const CAPTION = 0.35;
const looks = Object.keys(HOLIDAY_WASH) as (keyof typeof HOLIDAY_WASH)[];

describe("homeWash", () => {
  it("keeps the blue on an ordinary day", () => {
    // The brand's hue, a step deeper so white words read all the way to the caption.
    expect(homeWash(null, false).colors[0]).toBe("#1F48CF");
    expect(homeWash(null, true).colors[0]).toBe("#1E3A9E");
  });

  it("ends every look on the page's own ground", () => {
    for (const look of looks) {
      expect(homeWash(look, false).colors.at(-1)).toBe("#FFFFFF");
      expect(homeWash(look, true).colors.at(-1)).toBe("#000000");
    }
  });

  it("reads the caption under the hours at AA on every look", () => {
    for (const look of [null, ...looks]) {
      for (const isDark of [false, true]) {
        expect(eyebrow(homeWash(look, isDark), CAPTION), `${look}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps the greeting and the date clear on every top", () => {
    for (const look of looks) {
      for (const isDark of [false, true]) {
        const wash = homeWash(look, isDark);
        expect(ratio([1, 1, 1], at(wash, 0.1)), look).toBeGreaterThanOrEqual(4.5);
        expect(eyebrow(wash, 0.08), look).toBeGreaterThanOrEqual(4.5);
        // The faint "h" beside the hours is large type.
        const faint = at(wash, 0.28).map((v) => v * 0.24 + 0.76);
        expect(ratio(faint, at(wash, 0.28)), look).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("changes at one pace all the way down, with no fast stretch", () => {
    for (const look of [null, ...looks]) {
      expect(fastestPace(homeWash(look, false)), `${look}`).toBeLessThan(1.9);
    }
  });
});
