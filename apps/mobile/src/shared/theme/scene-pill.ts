import {
  calmFrostColors,
  calmFrostSolidColors,
  calmGlassColors,
  calmGlassSolidColors,
  type MobileColors,
  type MobilePillTone,
} from "./tokens";

const SCENES: ReadonlySet<MobileColors> = new Set([
  calmGlassColors,
  calmGlassSolidColors,
  calmFrostColors,
  calmFrostSolidColors,
]);
const AA = 4.5;

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const HEX = /^#[0-9a-f]{6}$/i;

function luminance(rgb: readonly number[]): number {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function ratio(a: readonly number[], b: readonly number[]): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

/**
 * Whether a face takes its dark-theme color here: over a deep picture the
 * light one stands out from the glass, where the dark one sank into it.
 */
export const isFaceDark = (colors: MobileColors, isDark: boolean) => isDark && !SCENES.has(colors);

/** `text` moved toward black or white, whichever reads better, only as far as AA on `fill` needs. */
export function readableOn(text: string, fill: string): string {
  if (!HEX.test(text) || !HEX.test(fill)) return text;
  const under = channels(fill);
  const from = channels(text);
  const to = ratio([0, 0, 0], under) > ratio([255, 255, 255], under) ? 0 : 255;
  for (let step = 0; step <= 10; step += 1) {
    const mixed = from.map((value) => Math.round(value + ((to - value) * step) / 10));
    if (ratio(mixed, under) >= AA) {
      return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
    }
  }
  return to === 0 ? "#000000" : "#FFFFFF";
}

/**
 * An organization picks its own job and absence colors. On a calm page's cards
 * the fill stays theirs and the word moves only as far as it must to read; the
 * outline goes, as no card there carries one (owner, 2026-12-17).
 */
export function scenePill<Tone extends MobilePillTone>(colors: MobileColors, tone: Tone): Tone {
  if (!SCENES.has(colors)) return tone;
  return {
    ...tone,
    borderColor: tone.backgroundColor,
    textColor: readableOn(tone.textColor, tone.backgroundColor),
  };
}
