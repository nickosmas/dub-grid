import { PRINT_INK } from "@/components/print-palette";

type Rgb = [number, number, number];

/** WCAG AA for small text. */
const MIN_CONTRAST = 4.5;
const BLEND_STEPS = 10;

const DARK_INK: Rgb = [23, 23, 23];
const LIGHT_INK: Rgb = [255, 255, 255];

/** Every opaque color in a CSS value, so a striped fill counts both of its stripes. */
function colorsIn(css: string): Rgb[] {
  return Array.from(css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b|rgb\(([^)]*)\)/gi), (match) => {
    if (match[2])
      return match[2]
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map(Number) as Rgb;
    const hex = match[1].length === 3 ? match[1].replace(/./g, "$&$&") : match[1];
    return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
  });
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The lowest contrast `ink` has on any color of `ground`. */
function lowestContrast(ink: Rgb, grounds: Rgb[]): number {
  const own = luminance(ink);
  return Math.min(
    ...grounds.map((ground) => {
      const other = luminance(ground);
      return (Math.max(own, other) + 0.05) / (Math.min(own, other) + 0.05);
    }),
  );
}

/**
 * `ink`, or the nearest shade of it that reads on `ground`. An organization
 * picks its own shift colors, and paper has no screen behind it to make up for
 * a faint one.
 */
export function printInkOn(ink: string, ground: string): string {
  const [own] = colorsIn(ink);
  const grounds = colorsIn(ground);
  if (!own) return PRINT_INK.text;
  if (grounds.length === 0 || lowestContrast(own, grounds) >= MIN_CONTRAST) return ink;

  const target =
    lowestContrast(DARK_INK, grounds) >= lowestContrast(LIGHT_INK, grounds) ? DARK_INK : LIGHT_INK;
  for (let step = 1; step < BLEND_STEPS; step++) {
    const share = step / BLEND_STEPS;
    const mixed = own.map((channel, i) =>
      Math.round(channel + (target[i] - channel) * share),
    ) as Rgb;
    if (lowestContrast(mixed, grounds) >= MIN_CONTRAST) return `rgb(${mixed.join(", ")})`;
  }
  return `rgb(${target.join(", ")})`;
}
