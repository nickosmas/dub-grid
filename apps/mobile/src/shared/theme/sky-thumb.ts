import { toHex, toLab, type Lab } from "./oklab";

// Enough color to belong to its sky, never a brighter one than the blue had.
const MAX_CHROMA = 0.11;
// Above AA's 4.5, where the blue it replaces stood, so every sky's thumb is as bright.
const LABEL_CONTRAST = 5.2;
const LIGHTEST = 0.62;
const STEP = 0.005;

function whiteContrast(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/**
 * The chosen segment on Home's dark sky: the sky's own hue, at the lightest
 * its white label still reads on. One blue for every sky clashed with the
 * holidays' colors and the calm pictures (owner, 2026-12-22). Solid, so no
 * picture shows through the label.
 * `maxChroma` lifts the cap on its strength, for a light top as vivid itself.
 */
export function skyThumb(sky: string, maxChroma = MAX_CHROMA): string {
  const [, a, b] = toLab(sky);
  const chroma = Math.hypot(a, b);
  const keep = chroma > maxChroma ? maxChroma / chroma : 1;
  const at = (lightness: number): Lab => [lightness, a * keep, b * keep];
  let lightness = LIGHTEST;
  while (whiteContrast(toHex(at(lightness))) < LABEL_CONTRAST) lightness -= STEP;
  return toHex(at(lightness));
}
