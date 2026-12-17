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
export type CalmDark = { deep: string; sky: readonly [number, number, number] };

export function calmDark(
  isDark: boolean,
  time: PictureTime,
  top: readonly string[] | string,
): CalmDark | null {
  if (!isDark) return null;
  if (typeof top === "string") return { deep: "#2A1F1A", sky: [0.72, 0.72, 0.72] };
  if (time === "day") return { deep: "#1A3F9C", sky: [0.86, 0.72, 0.5] };
  if (time === "night") return { deep: "#0A0F1E", sky: [0.6, 0.5, 0.4] };
  return { deep: "#2B2363", sky: [0.82, 0.66, 0.44] };
}

/** Black over the whole picture in the dark theme, so the land sits with the dark pages. */
export const DARK_DIM = 0.15;
/** `deep` over the top, under the words, gone by `SHADE_END`. */
export const DARK_SHADE = 0.25;
export const SHADE_END = 0.45;

/** The sky's colors once the dark theme has deepened them. */
export function deepenTop<Top extends readonly string[] | string>(
  top: Top,
  dark: CalmDark | null,
): Top {
  if (!dark) return top;
  if (typeof top === "string") return mixHex(top, dark.deep, dark.sky[0]) as Top;
  return top.map((color, at) =>
    mixHex(color, dark.deep, dark.sky[at] ?? dark.sky[2]),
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
  if (!dark) return markup;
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
    }, sky);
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
  const stops = typeof top === "string" ? [top, top, top] : top;
  return Array.from({ length: 9 }, (_, step) => {
    const at = (WORDS_END * step) / 8;
    const next = SKY_STOPS.findIndex((stop) => stop >= at);
    const color =
      next <= 0
        ? stops[0]
        : mixHex(
            stops[next - 1],
            stops[next],
            (at - SKY_STOPS[next - 1]) / (SKY_STOPS[next] - SKY_STOPS[next - 1]),
          );
    if (!dark) return color;
    const dimmed = mixHex(color, "#000000", DARK_DIM);
    return mixHex(dimmed, dark.deep, Math.max(0, DARK_SHADE * (1 - at / SHADE_END)));
  });
}

/**
 * Under the open week in the dark theme the sky darkens toward the foot, as
 * every dark page does, but never to black: the day still shows behind the
 * cards (owner, 2026-12-11).
 */
export const OPEN_SHADE = {
  color: "#08090D",
  stops: [
    { at: 0.3, opacity: 0 },
    { at: 0.56, opacity: 0.5 },
    { at: 1, opacity: 0.62 },
  ],
} as const;

/** In the dark theme, what the open week's words sit on below the sentence, at each step of its shade. */
export function groundUnderOpenWeek(top: readonly string[] | string): string[] {
  const held = mixHex(groundUnderWords(top, null)[8], "#000000", DARK_DIM);
  return OPEN_SHADE.stops.map((stop) => mixHex(held, OPEN_SHADE.color, stop.opacity));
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
    edge: CALM_BUTTON[isLight ? "onDeep" : "onPale"].edge,
    primary: ink.primary,
    secondary: ink.secondary.find((color) => weakest(color, fill) >= 4.5) ?? ink.primary,
  };
}

export const SCENE_WIDTH = 390;
export const SCENE_HEIGHT = 844;

export type CalmCardTint = {
  /** The card's fill: the sky behind the week, a few steps lighter. */
  card: string;
  /** White words on a deep card, dark ones on a pale card. */
  lightInk: boolean;
  primary: string;
  secondary: string;
  label: string;
};

const PALE_CARD_INK = { primary: "#0F172A", secondary: "#334155", label: "#1D4ED8" } as const;
const DEEP_CARD_LABEL = "#DCE7FF";
const DEEP_CARD_SECONDARY = 0.88;

/**
 * The open week's cards take the sky's own color a few steps lighter, nearly
 * opaque (owner, 2026-12-16, option D of the "Calm week cards over the night
 * sky" canvas). The lift is the most of D's that keeps every word to AA and
 * the card apart from the sky behind it (1.1:1 light, 1.2:1 dark); where no
 * lift does, the card steps darker instead.
 */
export function calmCardTint(top: readonly string[] | string, dark: CalmDark | null): CalmCardTint {
  const grounds = dark ? groundUnderOpenWeek(top) : groundUnderWords(top, null).slice(4);
  const sky = dark ? grounds[0] : grounds[grounds.length - 1];
  const deep = pictureInk(top, dark).isLight;
  const apart = dark ? 1.2 : 1.1;
  const tint = (lift: number): CalmCardTint => {
    const card = lift >= 0 ? mixHex(sky, "#FFFFFF", lift) : mixHex(sky, "#0A0F1E", -lift);
    if (!deep) return { card, lightInk: false, ...PALE_CARD_INK };
    return {
      card,
      lightInk: true,
      primary: "#FFFFFF",
      secondary: mixHex(card, "#FFFFFF", DEEP_CARD_SECONDARY),
      label: DEEP_CARD_LABEL,
    };
  };
  const holds = (t: CalmCardTint) =>
    [t.primary, t.secondary, t.label].every((ink) => contrast(ink, t.card) >= 4.5) &&
    grounds.every((ground) => contrast(t.card, ground) >= apart);
  const lifts = deep ? [0.12, 0.1, 0.08, 0.06] : [0.62, 0.7, 0.8, 0.9, 1];
  for (const lift of lifts) if (holds(tint(lift))) return tint(lift);
  for (let step = 0.1; step <= 0.6; step += 0.05) if (holds(tint(-step))) return tint(-step);
  return tint(deep ? -0.6 : 1);
}
