import { colorDistance, toDarkDotColor, toDarkPillColors } from "@dubgrid/design-tokens";

export interface PredefinedColor {
  id: string;
  name: string;
  bg: string;
  text: string;
}

type ColorSeed = {
  id: string;
  name: string;
  bg: string;
};

type ColorGroup = {
  id: string;
  label: string;
  colors: ColorSeed[];
};

// Tuned together so no two look alike, in either theme (colors.test.ts). Migration
// 220 moved every saved color onto these, so changing one needs a migration too.
const PREDEFINED_COLOR_SECTIONS: ColorGroup[] = [
  {
    id: "standard",
    label: "Standard",
    colors: [
      { id: "slate", name: "Slate", bg: "#E2E8F0" },
      { id: "gray", name: "Gray", bg: "#C9CBCD" },
      { id: "red", name: "Red", bg: "#FFBEBF" },
      { id: "orange", name: "Orange", bg: "#FFBD97" },
      { id: "tan", name: "Tan", bg: "#F5D2B6" },
      { id: "amber", name: "Amber", bg: "#FFDA90" },
      { id: "yellow", name: "Yellow", bg: "#F9EE82" },
      { id: "lime", name: "Lime", bg: "#CEEFA0" },
      { id: "green", name: "Green", bg: "#A0E19C" },
      { id: "mint", name: "Mint", bg: "#B7E7C2" },
      { id: "teal", name: "Teal", bg: "#8BE1CB" },
      { id: "cyan", name: "Cyan", bg: "#9BEDF3" },
      { id: "sky", name: "Sky", bg: "#8EDAFB" },
      { id: "blue", name: "Blue", bg: "#B9DAFF" },
      { id: "indigo", name: "Indigo", bg: "#DCDBFE" },
      { id: "violet", name: "Violet", bg: "#ECCAFF" },
      { id: "fuchsia", name: "Fuchsia", bg: "#FEB1EA" },
      { id: "pink", name: "Pink", bg: "#FECFE3" },
    ],
  },
  {
    id: "lighter",
    label: "Lighter",
    colors: [
      { id: "blush", name: "Blush", bg: "#FFDFDE" },
      { id: "peach", name: "Peach", bg: "#FFE2C9" },
      { id: "cream", name: "Cream", bg: "#FFF0D0" },
      { id: "butter", name: "Butter", bg: "#F7F7C0" },
      { id: "meadow", name: "Meadow", bg: "#E1EDCF" },
      { id: "foam", name: "Foam", bg: "#CAFADF" },
      { id: "ice", name: "Ice", bg: "#C2FEFF" },
      { id: "mist", name: "Mist", bg: "#C9EFFF" },
      { id: "powder", name: "Powder", bg: "#EFF4FF" },
      { id: "lilac", name: "Lilac", bg: "#F3E2FF" },
      { id: "petal", name: "Petal", bg: "#FFE9F4" },
      { id: "pearl", name: "Pearl", bg: "#F4EFE6" },
    ],
  },
];

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function parseHex(hex: string | null | undefined): string | null {
  if (typeof hex !== "string") return null;
  const trimmed = hex.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toUpperCase();

  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }

  return null;
}

function normalizeHex(hex: string): string {
  const parsed = parseHex(hex);
  if (parsed) return parsed;

  return "#E2E8F0";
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

export function getReadableTextOnSurface(
  bgHex: string,
  preferredTextHex: string,
  surfaceHex = "#FFFFFF",
): string {
  const normalizedSurface = normalizeHex(surfaceHex);
  const normalizedPreferredText = normalizeHex(preferredTextHex);

  if (contrastRatio(normalizedPreferredText, normalizedSurface) >= 4.5) {
    return normalizedPreferredText;
  }

  const normalizedBackground = normalizeHex(bgHex);
  if (contrastRatio(normalizedBackground, normalizedSurface) >= 4.5) {
    return normalizedBackground;
  }

  return getReadableTextColor(normalizedBackground);
}

function toPredefinedColor(seed: ColorSeed): PredefinedColor {
  return {
    ...seed,
    bg: normalizeHex(seed.bg),
    text: getReadableTextColor(seed.bg),
  };
}

export const PREDEFINED_COLOR_GROUPS = PREDEFINED_COLOR_SECTIONS.map((group) => ({
  ...group,
  colors: group.colors.map(toPredefinedColor),
}));

export const PREDEFINED_COLORS: PredefinedColor[] = PREDEFINED_COLOR_GROUPS.flatMap(
  (group) => group.colors,
);

export const DEFAULT_PREDEFINED_COLOR =
  PREDEFINED_COLORS.find((color) => color.id === "slate") ?? PREDEFINED_COLORS[0]!;
export const DEFAULT_PREDEFINED_COLOR_BG = DEFAULT_PREDEFINED_COLOR.bg;

export function normalizePresetBg(bgHex: string | null | undefined): string {
  return parseHex(bgHex) ?? DEFAULT_PREDEFINED_COLOR_BG;
}

/**
 * The preset a shift, job or absence is saved with. Only presets are saved, so
 * any other color, such as one from a page opened before they changed, becomes
 * the closest one.
 */
export function toPreset(bgHex: string | null | undefined): PredefinedColor {
  const bg = normalizePresetBg(bgHex);
  return PREDEFINED_COLORS.reduce((closest, color) =>
    colorDistance(color.bg, bg) < colorDistance(closest.bg, bg) ? color : closest,
  );
}

/**
 * A filled pill needs no outline. The border stays, transparent, so a filled
 * pill keeps the same size as an outlined one. Stripes run under it because
 * `absenceStripeCss` puts `border-box` in the shorthand.
 */
export const FILLED_PILL_BORDER = "1px solid transparent";

/** Returns the text color as a semi-transparent rgba for use as a border. */
export function borderColor(textHex: string, opacity = 0.35): string {
  const { r, g, b } = hexToRgb(textHex);
  return `rgba(${r},${g},${b},${opacity})`;
}

/**
 * Darkens a `#RRGGBB` hex color by scaling each channel toward black, returning
 * an `rgb(...)` string. Non-hex input is returned unchanged (used for pill/shift
 * border colors derived from a fill color).
 */
export function darkenColor(color: string, amount = 0.25): string {
  const hex = color.replace("#", "");
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    const r = Math.max(0, Math.round(parseInt(hex.slice(0, 2), 16) * (1 - amount)));
    const g = Math.max(0, Math.round(parseInt(hex.slice(2, 4), 16) * (1 - amount)));
    const b = Math.max(0, Math.round(parseInt(hex.slice(4, 6), 16) * (1 - amount)));
    return `rgb(${r},${g},${b})`;
  }
  return color;
}

export { toDarkDotColor, toDarkPillColors };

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
  if (!stored || stored === TRANSPARENT_BORDER) return borderColor(textHex);
  return stored;
}

/**
 * Pure (non-hook) counterpart to `toDarkPillColors`, for call sites that
 * render pills inside a loop/map — where calling a hook per-iteration would
 * break the Rules of Hooks. Callers read the active theme once via
 * `useTheme()`/`useShiftPillColors` at the top of the component and pass
 * `isDark` down into this function for each pill.
 */
export function resolveShiftPillColors(style: ShiftPillColors, isDark: boolean): ShiftPillColors {
  if (!isDark) return { ...style, border: visiblePillBorder(style.border, style.text) };

  const dark = toDarkPillColors(style.color);
  return { color: dark.bg, text: dark.text, border: borderColor(dark.text) };
}

/** Resolve a preset color by background hex, preserving valid custom colors. */
export function getPresetByBg(bgHex: string): PredefinedColor {
  const normalizedBg = normalizeHex(bgHex);
  const match = PREDEFINED_COLORS.find((color) => color.bg === normalizedBg);
  if (match) return match;

  return {
    id: `custom-${normalizedBg.slice(1).toLowerCase()}`,
    name: "Custom",
    bg: normalizedBg,
    text: getReadableTextColor(normalizedBg),
  };
}

/** Legacy mapping for absences and default transparent assignments */
export const TRANSPARENT_BORDER = "transparent";

// ── Shared grid constants ────────────────────────────────────────────────────

/** Draft-mode cell border colors by change kind. */
export const DRAFT_BORDER_COLORS: Record<string, string> = {
  new: "#16A34A",
  modified: "#D97706",
  deleted: "#DC2626",
};
