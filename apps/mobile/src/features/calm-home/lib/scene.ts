import type { PictureKind, PictureSeason, PictureTime } from "../art/scenery";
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

export type CalmDim = { color: string; top: number; bottom: number };

/**
 * Laid over the picture in the dark theme, heaviest at the top where the
 * words sit. By day it only takes the brightness down, in a deep blue, so
 * the sky still reads as day; dawn and dusk keep their warmth; night was
 * dark already and goes deeper. Null in the light theme.
 */
export function calmDim(isDark: boolean, time: PictureTime): CalmDim | null {
  if (!isDark) return null;
  if (time === "day") return { color: "#0B2348", top: 0.35, bottom: 0.25 };
  if (time === "night") return { color: "#0A0F1E", top: 0.7, bottom: 0.44 };
  return { color: "#2A1E3A", top: 0.3, bottom: 0.2 };
}

export const dimAt = (dim: CalmDim, at: number) => dim.top + (dim.bottom - dim.top) * at;

/** Where a sky's colors change, from the top down; the words never go past two fifths. */
const SKY_STOPS = [0, 0.45, 0.72] as const;
export const WORDS_END = 0.4;

/** What the words sit on: a wall, or the sky from the top to where the words end. */
export function groundUnderWords(top: readonly string[] | string, dim: CalmDim | null): string[] {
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
    return dim ? mixHex(color, dim.color, dimAt(dim, at)) : color;
  });
}

const DARK_INK = { primary: "#18213A", secondary: ["#4A5674", "#3D4966", "#2C3752"] } as const;
const LIGHT_INK = { primary: "#EEF2FC", secondary: ["#C3CEE8", "#D3DCEF", "#E2E8F6"] } as const;

export type CalmInk = { isLight: boolean; primary: string; secondary: string };

/**
 * The words over a picture: whichever ink stands out more from everything
 * behind them, and the softest second line that still clears AA there.
 */
export function pictureInk(top: readonly string[] | string, dim: CalmDim | null): CalmInk {
  const ground = groundUnderWords(top, dim);
  const weakest = (ink: string) => Math.min(...ground.map((color) => contrast(ink, color)));
  const isLight = weakest(LIGHT_INK.primary) > weakest(DARK_INK.primary);
  const ink = isLight ? LIGHT_INK : DARK_INK;
  return {
    isLight,
    primary: ink.primary,
    secondary: ink.secondary.find((color) => weakest(color) >= 4.5) ?? ink.primary,
  };
}

/** Text and glyphs on the white pills, whatever the sky. */
export const CALM_PILL = {
  fill: "rgba(255, 255, 255, 0.94)",
  primary: "#18213A",
  secondary: "#4A5674",
} as const;

export const SCENE_WIDTH = 390;
export const SCENE_HEIGHT = 844;
