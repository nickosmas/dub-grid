import { describe, expect, it } from "vitest";
import { dayPageColorAt, dayPageWash } from "../../../../shared/theme/day-page";
import { previewFadeColors } from "./PreviewFade";

describe("previewFadeColors", () => {
  it("ends as the page itself, point for point, so no box shows at a preview's foot", () => {
    const wash = dayPageWash("holidays", false, 250, 874);
    const page = (above: number) => dayPageColorAt(wash, (745 - above) / 874);
    const stops = previewFadeColors(page, 80);
    const hex = page(0);
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
    expect(stops[0]).toMatch(/, 0\)$/);
    expect(stops.at(-1)).toBe(`rgba(${r}, ${g}, ${b}, 1)`);
    // Each stop takes the page's color where it stands, not one color for all.
    expect(new Set(stops.map((stop) => stop.replace(/, [\d.]+\)$/, ""))).size).toBeGreaterThan(5);
  });
});
