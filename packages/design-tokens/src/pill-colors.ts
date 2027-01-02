// Shared, platform-neutral pill-color darkening for dark mode. User-picked
// shift/job/absence colors (stored as hex) are tuned for a white page —
// rendered as-is on a dark surface they read as blown-out, glaring blocks
// (web) or washed-out/illegible pastels (mobile). This module remaps them.

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function parseHex(hex: string | null | undefined): string | null {
  if (!hex) return null;
  const trimmed = hex.trim();

  const sixDigit = /^#?([0-9a-fA-F]{6})$/.exec(trimmed);
  if (sixDigit) {
    return `#${sixDigit[1]}`.toUpperCase();
  }

  const threeDigit = /^#?([0-9a-fA-F]{3})$/.exec(trimmed);
  if (threeDigit) {
    const [, r, g, b] = threeDigit;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }

  return null;
}

function normalizeHex(hex: string): string {
  return parseHex(hex) ?? "#E2E8F0";
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHex(hex);
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  };
}

function rgbToHex(rgb: { r: number; g: number; b: number }): string {
  return `#${[rgb.r, rgb.g, rgb.b]
    .map((value) => clampChannel(value).toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();
}

function rgbToHsl(rgb: { r: number; g: number; b: number }): { h: number; s: number; l: number } {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l };
  }

  const delta = max - min;
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;

  switch (max) {
    case r:
      h = (g - b) / delta + (g < b ? 6 : 0);
      break;
    case g:
      h = (b - r) / delta + 2;
      break;
    default:
      h = (r - g) / delta + 4;
      break;
  }

  h /= 6;

  return { h: h * 360, s, l };
}

function hueToRgb(p: number, q: number, t: number): number {
  let nextT = t;
  if (nextT < 0) nextT += 1;
  if (nextT > 1) nextT -= 1;
  if (nextT < 1 / 6) return p + (q - p) * 6 * nextT;
  if (nextT < 1 / 2) return q;
  if (nextT < 2 / 3) return p + (q - p) * (2 / 3 - nextT) * 6;
  return p;
}

function hslToRgb(hsl: { h: number; s: number; l: number }): { r: number; g: number; b: number } {
  const h = (((hsl.h % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(1, hsl.s));
  const l = Math.max(0, Math.min(1, hsl.l));

  if (s === 0) {
    const value = clampChannel(l * 255);
    return { r: value, g: value, b: value };
  }

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;

  return {
    r: clampChannel(hueToRgb(p, q, h + 1 / 3) * 255),
    g: clampChannel(hueToRgb(p, q, h) * 255),
    b: clampChannel(hueToRgb(p, q, h - 1 / 3) * 255),
  };
}

function rgbToHsv(rgb: { r: number; g: number; b: number }): { h: number; s: number; v: number } {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const v = max;
  const s = max === 0 ? 0 : delta / max;

  if (delta === 0) return { h: 0, s, v };

  let h: number;
  switch (max) {
    case r:
      h = ((g - b) / delta) % 6;
      break;
    case g:
      h = (b - r) / delta + 2;
      break;
    default:
      h = (r - g) / delta + 4;
      break;
  }
  h *= 60;
  if (h < 0) h += 360;

  return { h, s, v };
}

function hsvToRgb(hsv: { h: number; s: number; v: number }): { r: number; g: number; b: number } {
  const h = ((hsv.h % 360) + 360) % 360;
  const s = Math.max(0, Math.min(1, hsv.s));
  const v = Math.max(0, Math.min(1, hsv.v));

  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;

  let r: number;
  let g: number;
  let b: number;
  if (h < 60) {
    [r, g, b] = [c, x, 0];
  } else if (h < 120) {
    [r, g, b] = [x, c, 0];
  } else if (h < 180) {
    [r, g, b] = [0, c, x];
  } else if (h < 240) {
    [r, g, b] = [0, x, c];
  } else if (h < 300) {
    [r, g, b] = [x, 0, c];
  } else {
    [r, g, b] = [c, 0, x];
  }

  return {
    r: clampChannel((r + m) * 255),
    g: clampChannel((g + m) * 255),
    b: clampChannel((b + m) * 255),
  };
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const transform = (channel: number) => {
    const normalized = channel / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * transform(r) + 0.7152 * transform(g) + 0.0722 * transform(b);
}

function contrastRatio(left: string, right: string): number {
  const leftLum = relativeLuminance(left);
  const rightLum = relativeLuminance(right);
  const lighter = Math.max(leftLum, rightLum);
  const darker = Math.min(leftLum, rightLum);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getReadableTextColor(bgHex: string): string {
  const normalizedBg = normalizeHex(bgHex);
  const { h, s, l } = rgbToHsl(hexToRgb(normalizedBg));
  const isDark = relativeLuminance(normalizedBg) < 0.34 || l < 0.44;

  const candidate = rgbToHex(
    hslToRgb({
      h,
      s: isDark ? Math.max(s, 0.34) : Math.max(s, 0.2),
      l: isDark ? 0.82 : 0.2,
    }),
  );

  if (contrastRatio(normalizedBg, candidate) >= 4.5) {
    return candidate;
  }

  return isDark ? "#F8FAFC" : "#0F172A";
}

/** Returns the text color as a semi-transparent rgba for use as a border. */
export function borderColor(textHex: string, opacity = 0.35): string {
  const { r, g, b } = hexToRgb(textHex);
  return `rgba(${r},${g},${b},${opacity})`;
}

interface Oklch {
  l: number;
  c: number;
  h: number;
}

function toLinear(channel: number): number {
  const v = channel / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function fromLinear(value: number): number {
  const v = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  return v * 255;
}

function hexToOklab(hex: string): [number, number, number] {
  const rgb = hexToRgb(hex);
  const [r, g, b] = [toLinear(rgb.r), toLinear(rgb.g), toLinear(rgb.b)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklchToLinearRgb({ l: L, c, h }: Oklch): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

// Gives up chroma, never lightness or hue, until the screen can show the color.
function oklchToHex(color: Oklch): string {
  let { c } = color;
  const fits = () => oklchToLinearRgb({ ...color, c }).every((v) => v >= -1e-4 && v <= 1.0001);
  while (c > 0 && !fits()) c -= 0.002;
  const [r, g, b] = oklchToLinearRgb({ ...color, c: Math.max(c, 0) }).map((v) =>
    fromLinear(Math.max(0, Math.min(1, v))),
  ) as [number, number, number];
  return rgbToHex({ r, g, b });
}

/** How far apart two colors look: 0 is the same, and under about 0.03 they are easy to mix up. */
export function colorDistance(left: string, right: string): number {
  const a = hexToOklab(left);
  const b = hexToOklab(right);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * The dark theme's version of a pastel shift, job or absence color. It keeps
 * the hue and turns the narrow range of pastel lightness (0.85 to 0.965) into
 * a wider dark one, so colors that are easy to tell apart in light stay so in
 * dark. A gray stays gray.
 */
export function toDarkPillColors(bgHex: string): { bg: string; text: string } {
  const [l, a, b] = hexToOklab(bgHex);
  const chroma = Math.hypot(a, b);
  const paleness = Math.max(0, Math.min(1, (l - 0.85) / 0.115));
  const bg = oklchToHex({
    l: 0.35 + 0.17 * paleness,
    c: chroma < 0.015 ? chroma : Math.min(0.095, Math.max(0.028, chroma * 0.95)),
    h: (Math.atan2(b, a) * 180) / Math.PI,
  });
  return { bg, text: getReadableTextColor(bg) };
}

/** A schedule note's dot in the dark theme. Notes can be any color, so it only dims them. */
export function toDarkDotColor(hex: string): string {
  const { h, s, v } = rgbToHsv(hexToRgb(hex));
  return rgbToHex(
    hsvToRgb({ h, s: Math.min(s * 1.8, 1), v: Math.max(0.22, Math.min(v * 0.45, 0.46)) }),
  );
}

export interface ShiftPillColors {
  color: string;
  text: string;
  border: string;
}

/**
 * Every pill gets a visible edge. `jobs.border_color` and
 * `absence_types.border_color` both default to `'transparent'` in the schema
 * and the color picker never writes anything else, so a stored border is
 * almost always the transparent sentinel — rendering it literally leaves the
 * pill as a borderless block of fill. Fall back to the same text-derived tint
 * dark mode uses so light and dark match.
 */
export function visiblePillBorder(border: string | null | undefined, textHex: string): string {
  const stored = border?.trim();
  if (!stored || stored === "transparent") return borderColor(textHex);
  return stored;
}

/**
 * Pure (non-hook) helper for call sites that build pills inside a loop/map —
 * where calling a hook per-iteration would break the Rules of Hooks. Callers
 * read the active theme once at the top of the component and pass `isDark`
 * down into this function for each pill.
 */
export function resolveShiftPillColors(style: ShiftPillColors, isDark: boolean): ShiftPillColors {
  if (!isDark) return { ...style, border: visiblePillBorder(style.border, style.text) };

  const dark = toDarkPillColors(style.color);
  return { color: dark.bg, text: dark.text, border: borderColor(dark.text) };
}

export interface AbsenceStripeColors {
  stripeA: string;
  stripeB: string;
  text: string;
  border: string;
}

const ABSENCE_STRIPE_WIDTH = 6;
// Approved: the Sick preset #FECACA pairs with #FEE2E2, a 45% mix toward white.
const LIGHT_STRIPE_MIX = 0.45;
const DARK_STRIPE_MIX = 0.4;
const DARK_STRIPE_TARGET = "#18181B";
// Red's approved pair sits at 1.18:1. Pale presets (Ice, Pearl, Cloud) mixed
// toward white land near 1.05:1, where the stripes disappear.
const MIN_STRIPE_SEPARATION = 1.15;
const STRIPE_NUDGE_TARGET = "#1E293B";
const MIN_TEXT_CONTRAST = 4.5;

function mixHex(from: string, to: string, amount: number): string {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return rgbToHex({
    r: a.r + (b.r - a.r) * amount,
    g: a.g + (b.g - a.g) * amount,
    b: a.b + (b.b - a.b) * amount,
  });
}

function separateStripes(base: string, stripeB: string): string {
  let stripeA = base;
  for (
    let step = 1;
    contrastRatio(stripeA, stripeB) < MIN_STRIPE_SEPARATION && step <= 50;
    step++
  ) {
    stripeA = mixHex(base, STRIPE_NUDGE_TARGET, step / 100);
  }
  return stripeA;
}

// A deep tone of the stripe's own hue, darkened until it clears 4.5:1 on the
// darker stripe; the lighter stripe then clears it too.
function deepToneText(stripeA: string): string {
  const { h, s } = rgbToHsl(hexToRgb(stripeA));
  const saturation = Math.min(s, 0.65);
  for (let lightness = 0.3; lightness >= 0; lightness -= 0.02) {
    const candidate = rgbToHex(hslToRgb({ h, s: saturation, l: lightness }));
    if (contrastRatio(candidate, stripeA) >= MIN_TEXT_CONTRAST) return candidate;
  }
  return "#0F172A";
}

/**
 * The two stripe tints, text and border for an absence pill, derived from the
 * absence type's own color. Text clears 4.5:1 against both stripes: the
 * stripe nearer the text's lightness is always `stripeA`, so it is the one
 * checked.
 */
export function resolveAbsenceStripes(color: string, isDark: boolean): AbsenceStripeColors {
  const base = normalizeHex(color);
  if (isDark) {
    const dark = toDarkPillColors(base);
    return {
      stripeA: dark.bg,
      stripeB: mixHex(dark.bg, DARK_STRIPE_TARGET, DARK_STRIPE_MIX),
      text: dark.text,
      border: borderColor(dark.text),
    };
  }
  const stripeB = mixHex(base, "#FFFFFF", LIGHT_STRIPE_MIX);
  const stripeA = separateStripes(base, stripeB);
  const text = deepToneText(stripeA);
  return { stripeA, stripeB, text, border: borderColor(text) };
}

/**
 * A `background` shorthand value. It carries `border-box` so the stripes run
 * under a transparent pill border; a separate `backgroundOrigin` is reset
 * whenever the shorthand is set after it.
 */
export function absenceStripeCss(stripeA: string, stripeB: string): string {
  const w = ABSENCE_STRIPE_WIDTH;
  return `repeating-linear-gradient(135deg, ${stripeA} 0, ${stripeA} ${w}px, ${stripeB} ${w}px, ${stripeB} ${w * 2}px) border-box`;
}
