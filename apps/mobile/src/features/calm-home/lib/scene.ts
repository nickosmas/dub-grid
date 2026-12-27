import {
  smoothCurve,
  smoothGradient,
  type SmoothOptions,
  type SmoothStops,
} from "@dubgrid/design-tokens";
import { holidayDark, type SceneHoliday } from "../art/holiday-skies";
import { WET_DECK, type PictureKind, type PictureSeason, type PictureTime } from "../art/scenery";
import type { Headline } from "./headline";

/** Which pictures a day deals from: what kind of day it is. */
export type CalmScene = PictureKind;

/**
 * Playful pictures only beside a happy headline; a day that isn't one, a
 * call-off among them, gets the quiet everyday set.
 */
export function sceneFor({ headline, reading }: Pick<Headline, "headline" | "reading">): CalmScene {
  if (headline.startsWith("Enjoy")) {
    return reading === "vacation" ? "vacation" : reading === "holiday" ? "holiday" : "off";
  }
  switch (reading) {
    case "plain":
      return headline.startsWith("You're off") ? "pto" : "other";
    case "sick":
      return "sick";
    case "bereavement":
      return "bereave";
    case "leave":
      return "leave";
    default:
      return "other";
  }
}

/** The season by the calendar, in the northern hemisphere, where every organization is. */
export function seasonOf(isoDate: string): PictureSeason {
  const month = Number(isoDate.slice(5, 7));
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "fall";
  return "winter";
}

/** A color part of the way to another, both "#RRGGBB". */
export function mixHex(from: string, to: string, by: number): string {
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5]
    .map((at) =>
      Math.round(channel(from, at) * (1 - by) + channel(to, at) * by)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function luminance(hex: string): number {
  const linear = (at: number) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}

export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/**
 * How the dark theme turns a picture down: its sky deepens toward `deep`,
 * most overhead and least at the horizon, so a day keeps a blue sky and a lit
 * sun and land, and only night is navy. A wall deepens like a room with the
 * lights low. Null in the light theme.
 */
export type CalmDark = {
  deep: string;
  sky: readonly [number, number, number];
  /** A holiday's own colors after dark, stop by stop, in place of `deep`. */
  toward?: readonly [string, string, string];
  /** What settles over the whole picture, so the land sits with the dark pages. */
  dim: { color: string; opacity: number };
};

/** Black over the whole picture in the dark theme, so the land sits with the dark pages. */
export const DARK_DIM = 0.15;
const DIM = { color: "#000000", opacity: DARK_DIM } as const;

export function calmDark(
  isDark: boolean,
  time: PictureTime,
  top: readonly string[] | string,
  holiday: SceneHoliday | null = null,
): CalmDark | null {
  if (!isDark) return null;
  if (holiday) return holidayDark(holiday, time);
  if (typeof top === "string") return { deep: "#2A1F1A", sky: [0.72, 0.72, 0.72], dim: DIM };
  if (time === "day") return { deep: "#1A3F9C", sky: [0.86, 0.72, 0.5], dim: DIM };
  if (time === "night") return { deep: "#0A0F1E", sky: [0.6, 0.5, 0.4], dim: DIM };
  return { deep: "#2B2363", sky: [0.82, 0.66, 0.44], dim: DIM };
}

/** `deep` over the top, under the words, gone by `SHADE_END`. */
export const DARK_SHADE = 0.25;
const SHADE_END = 0.45;
export const SHADE_STOPS = smoothOpacity([
  { at: 0, opacity: DARK_SHADE },
  { at: SHADE_END, opacity: 0 },
]);

/** The same opacities at the same places, eased so no line shows where the shade starts or ends. */
function smoothOpacity(
  stops: readonly { at: number; opacity: number }[],
  options?: SmoothOptions,
): { at: number; opacity: number }[] {
  return smoothCurve(
    stops.map(({ at, opacity }) => ({ at, value: [opacity] })),
    options,
  ).map(({ at, value }) => ({ at, opacity: value[0]! }));
}

function shadeAt(at: number): number {
  const next = SHADE_STOPS.findIndex((stop) => stop.at >= at);
  if (next < 0) return 0;
  const [from, to] = [SHADE_STOPS[Math.max(0, next - 1)]!, SHADE_STOPS[next]!];
  const mix = to.at > from.at ? (at - from.at) / (to.at - from.at) : 1;
  return from.opacity + (to.opacity - from.opacity) * mix;
}

/** The sky's colors once the dark theme has deepened them. */
export function deepenTop<Top extends readonly string[] | string>(
  top: Top,
  dark: CalmDark | null,
): Top {
  if (!dark) return top;
  if (typeof top === "string") return mixHex(top, dark.deep, dark.sky[0]) as Top;
  return top.map((color, at) =>
    mixHex(color, dark.toward?.[at] ?? dark.deep, dark.sky[at] ?? dark.sky[2]),
  ) as unknown as Top;
}

/** How far down the sky a wet day's cloud deck hangs, under the words. */
const DECK_AT = 0.31;

/**
 * The picture with its sky, or its wall, drawn in the deepened colors. A wet
 * sky's cloud deck is part of the sky and deepens as much as the sky at its height.
 */
export function deepenMarkup(
  markup: string,
  top: readonly string[] | string,
  dark: CalmDark | null,
): string {
  if (!dark) return smoothSky(markup);
  const deep = deepenTop(top, dark);
  // The sky is drawn first, so the first match is the sky and never a figure in front of it.
  if (typeof top === "string") return markup.replace(`fill="${top}"`, `fill="${deep as string}"`);
  const sky = top.reduce(
    (drawn, color, at) => drawn.replace(`stop-color="${color}"`, `stop-color="${deep[at]}"`),
    markup,
  );
  const deckBy = dark.sky[0] + ((dark.sky[1] - dark.sky[0]) * DECK_AT) / SKY_STOPS[1];
  // No figure is drawn in a deck's colors, so every match is the deck, filled or fading.
  return Object.values(WET_DECK)
    .flat()
    .reduce((drawn, color) => {
      const deep = mixHex(color, dark.deep, deckBy);
      return drawn
        .split(`fill="${color}"`)
        .join(`fill="${deep}"`)
        .split(`stop-color="${color}"`)
        .join(`stop-color="${deep}"`);
    }, smoothSky(sky));
}

const smoothSkies = new Map<string, SmoothStops>();

/** A sky as one curve, worked out once: every word and control over it asks again. */
function smoothSkyOf(sky: readonly string[]): SmoothStops {
  const key = sky.join();
  const known = smoothSkies.get(key);
  if (known) return known;
  const smooth = smoothGradient(sky, SKY_STOPS);
  smoothSkies.set(key, smooth);
  return smooth;
}

const SKY_MARKUP =
  /<stop offset="0" stop-color="(#\w{6})"\/><stop offset="\.45" stop-color="(#\w{6})"\/><stop offset="\.72" stop-color="(#\w{6})"\/>/;

/** The sky's three colors run through as one curve, so no line shows across it. */
function smoothSky(markup: string): string {
  return markup.replace(SKY_MARKUP, (_, ...sky: string[]) => {
    const { colors, locations } = smoothSkyOf(sky.slice(0, 3));
    return colors
      .map((color, i) => `<stop offset="${locations[i]}" stop-color="${color}"/>`)
      .join("");
  });
}

/** Where a sky's colors change, from the top down; the words never go past two fifths. */
export const SKY_STOPS = [0, 0.45, 0.72] as const;
export const WORDS_END = 0.4;

/**
 * What the words sit on: a wall, or the sky from the top to where the words
 * end. `top` is the sky as drawn, already deepened in the dark theme.
 */
export function groundUnderWords(top: readonly string[] | string, dark: CalmDark | null): string[] {
  // Nine steps from the top to where the words end; under the open week the last holds to the foot.
  const sky = smoothSkyOf(typeof top === "string" ? [top, top, top] : top);
  return Array.from({ length: 9 }, (_, step) => {
    const at = (WORDS_END * step) / 8;
    const next = sky.locations.findIndex((stop) => stop >= at);
    const color =
      next <= 0
        ? sky.colors[0]
        : mixHex(
            sky.colors[next - 1]!,
            sky.colors[next]!,
            (at - sky.locations[next - 1]!) / (sky.locations[next]! - sky.locations[next - 1]!),
          );
    if (!dark) return color;
    const dimmed = mixHex(color, dark.dim.color, dark.dim.opacity);
    return mixHex(dimmed, dark.deep, shadeAt(at));
  });
}

/** The sky, or the wall, at the foot of the words, where My schedule | Team sits. */
export function groundUnderSwitch(top: readonly string[] | string, dark: CalmDark | null): string {
  return groundUnderWords(top, dark)[7];
}

/** How strong the veil under a week's cards is, and where down the page it comes in. */
export const VEIL_OPACITY = 0.68;
export const VEIL_STOPS = smoothOpacity(
  [
    { at: 0.18, opacity: 0 },
    { at: 0.34, opacity: VEIL_OPACITY },
    { at: 1, opacity: VEIL_OPACITY },
  ],
  { startsFlat: true },
);

/**
 * Under a week's cards, Team's or the opened week's, the picture stays and a
 * veil in its own sky's tone settles over it: darker under light words, paler
 * under dark ones, never black or white, so the page keeps one picture
 * whichever view is on it and everything written over it still reads (owner,
 * 2026-12-20, replacing the sky alone). `top` is the sky as drawn.
 */
export function veilColor(top: readonly string[] | string, isLightInk: boolean): string {
  const held = groundUnderWords(top, null)[8];
  return isLightInk ? mixHex(held, "#08090D", 0.6) : mixHex(held, "#FFFFFF", 0.2);
}

/** What a color of the picture becomes under the veil, dimmed first as the dark theme dims it all. */
export function underVeil(color: string, veil: string, dark: CalmDark | null): string {
  return mixHex(dark ? mixHex(color, dark.dim.color, dark.dim.opacity) : color, veil, VEIL_OPACITY);
}

const DARK_INK = { primary: "#18213A", secondary: ["#4A5674", "#3D4966", "#2C3752"] } as const;
const LIGHT_INK = { primary: "#EEF2FC", secondary: ["#C3CEE8", "#D3DCEF", "#E2E8F6"] } as const;

export type CalmInk = { isLight: boolean; primary: string; secondary: string };

/**
 * The words over a picture: in the dark theme always light, as on every dark
 * page; in the light theme whichever ink stands out more from everything
 * behind them. The second line is the softest that still clears AA there.
 */
export function pictureInk(top: readonly string[] | string, dark: CalmDark | null): CalmInk {
  const ground = groundUnderWords(top, dark);
  const weakest = (ink: string) => Math.min(...ground.map((color) => contrast(ink, color)));
  const isLight = dark != null || weakest(LIGHT_INK.primary) > weakest(DARK_INK.primary);
  const ink = isLight ? LIGHT_INK : DARK_INK;
  return {
    isLight,
    primary: ink.primary,
    secondary: ink.secondary.find((color) => weakest(color) >= 4.5) ?? ink.primary,
  };
}

/**
 * Under the calm page's round buttons: a frost under white glyphs on a deep
 * sky, a faint ink tint with an edge under dark ones on a pale sky, so the
 * bell and the week's arrows show as buttons on every picture.
 */
export const CALM_BUTTON = {
  onDeep: { fill: "rgba(255, 255, 255, 0.2)", edge: "rgba(255, 255, 255, 0.38)" },
  onPale: { fill: "rgba(24, 33, 58, 0.1)", edge: "rgba(24, 33, 58, 0.22)" },
} as const;

export type CalmPillTone = {
  /** Light words, as on a deep sky. */
  isLight: boolean;
  fill: string;
  /** The veil Liquid Glass wears for words its own frost can't hold up. */
  glassTint: string | undefined;
  edge: string;
  primary: string;
  secondary: string;
};

/** Each frost the pill may take, the buttons' own first, then veils that hold its words up. */
const PILL_FROSTS = {
  light: [
    CALM_BUTTON.onDeep.fill,
    "rgba(14, 20, 38, 0.3)",
    "rgba(14, 20, 38, 0.45)",
    "rgba(14, 20, 38, 0.6)",
  ],
  dark: [
    CALM_BUTTON.onPale.fill,
    "rgba(255, 255, 255, 0.35)",
    "rgba(255, 255, 255, 0.5)",
    "rgba(255, 255, 255, 0.65)",
  ],
} as const;

/** An "rgba()" laid over "#RRGGBB". */
export function overHex(rgba: string, ground: string): string {
  const [r, g, b, a] = rgba.match(/[\d.]+/g)!.map(Number) as [number, number, number, number];
  const hex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
  return mixHex(ground, hex, a);
}

/**
 * The pill at the foot, see-through like the round buttons: their frost and
 * edge, and words in the ink that reads over the ground it sits on (in the
 * dark theme always light). Where the buttons' frost leaves the words under
 * AA, a stronger veil of the same family holds them up.
 */
export function calmPillTone(ground: readonly string[], isDarkTheme: boolean): CalmPillTone {
  const weakest = (ink: string, frost: string) =>
    Math.min(...ground.map((color) => contrast(ink, overHex(frost, color))));
  const isLight =
    isDarkTheme ||
    weakest(LIGHT_INK.primary, CALM_BUTTON.onDeep.fill) >
      weakest(DARK_INK.primary, CALM_BUTTON.onPale.fill);
  const ink = isLight ? LIGHT_INK : DARK_INK;
  const frosts = PILL_FROSTS[isLight ? "light" : "dark"];
  const fill =
    frosts.find((frost) => weakest(ink.primary, frost) >= 4.5) ?? frosts[frosts.length - 1];
  return {
    isLight,
    fill,
    glassTint: fill === frosts[0] ? undefined : fill,
    edge: CALM_BUTTON[isLight ? "onDeep" : "onPale"].edge,
    primary: ink.primary,
    secondary: ink.secondary.find((color) => weakest(color, fill) >= 4.5) ?? ink.primary,
  };
}

export const SCENE_WIDTH = 390;
export const SCENE_HEIGHT = 844;
/** A picture run on by its own width past each edge. */
export const WIDE_VIEW = `${-SCENE_WIDTH} 0 ${SCENE_WIDTH * 3} ${SCENE_HEIGHT}`;

/** The `WashInkProvider` height that keeps section titles white all the way down a deep sky. */
export function calmInkHeight(sky: { ink: { isLight: boolean } }): number {
  return sky.ink.isLight ? Number.MAX_SAFE_INTEGER : 0;
}

/** The night sky's stars, the only dots this small. */
const STAR = /<circle cx="[^"]*" cy="([^"]*)" r="(?:1|1\.6)" fill="[^"]*" opacity="[^"]*"\/>/g;

/**
 * The picture without the stars between two of its rows. Behind small words a
 * star reads as a dot on a letter ("Thi\u1E63 week"), so none sits there.
 */
export function clearStars(markup: string, from: number, to: number): string {
  return markup.replace(STAR, (star, cy: string) =>
    Number(cy) >= from && Number(cy) <= to ? "" : star,
  );
}
