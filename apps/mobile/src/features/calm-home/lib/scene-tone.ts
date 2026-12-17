import { liftedFrame } from "./foot";
import {
  DARK_DIM,
  DARK_SHADE,
  SCENE_HEIGHT,
  SHADE_END,
  SKY_STOPS,
  mixHex,
  type CalmDark,
  type CalmInk,
} from "./scene";
import type { SoftCopy, SoftPlace } from "./soft-copy";

/**
 * One scene: the picture alone decides whether the page is deep (light words)
 * or pale (dark words), and the words, cards, switch, buttons and bars all
 * follow it (owner, 2026-12-17).
 */
export type SceneTone = "deep" | "pale";

export const sceneTone = (ink: Pick<CalmInk, "isLight">): SceneTone =>
  ink.isLight ? "deep" : "pale";

/**
 * What settles the picture: navy over a deep one, a soft off-white over a pale
 * one, never pure white, which would leave a white card nothing to show on. The lightest step that leaves every word its contrast.
 */
export const VEIL = {
  deep: { color: "#0A0F1E", steps: [0.4, 0.5, 0.6, 0.7, 0.8] },
  pale: { color: "#D8E0F0", steps: [0.3, 0.4, 0.5, 0.6, 0.7, 0.8] },
} as const;

/**
 * The luminance a ground may have. Under cards, the page's own words clear 7:1
 * and a card shows by its fill alone, with no outline (owner, 2026-12-17);
 * under the closed page's bare words only the first matters.
 */
const GROUND_LIMIT = {
  cards: { deep: [0, 0.045], pale: [0.414, 0.88] },
  words: { deep: [0, 0.098], pale: [0.414, 1] },
} as const;

export type GroundFor = keyof typeof GROUND_LIMIT;

const isOver = (tone: SceneTone, value: number, under: GroundFor) =>
  value < GROUND_LIMIT[under][tone][0] || value > GROUND_LIMIT[under][tone][1];

const LINEAR = Float64Array.from({ length: 256 }, (_, value) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const linear = (value: number) => LINEAR[Math.min(255, Math.max(0, Math.round(value)))]!;
export const luminance = (r: number, g: number, b: number) =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** The soft copy under its veil. */
export function veiled(soft: SoftCopy, tone: SceneTone): SoftCopy {
  const { color, steps } = VEIL[tone];
  const veil = channels(color);
  const under = (step: number) => soft.color.map((v, i) => v * (1 - step) + veil[i % 3]! * step);
  const step = steps.find((by) => holds(under(by), tone)) ?? steps[steps.length - 1]!;
  return { ...soft, color: under(step) };
}

function holds(color: Float32Array, tone: SceneTone): boolean {
  for (let i = 0; i < color.length; i += 3) {
    if (isOver(tone, luminance(color[i]!, color[i + 1]!, color[i + 2]!), "cards")) return false;
  }
  return true;
}

export type CoverStop = { y: number; color: string; opacity: number };

/** How many steps the sky behind the words is drawn in, then the fade under them. */
const SKY_STEPS = 12;
const FADE_STEPS = 6;
/** The shortest the cover fades over, so nothing in the picture is cut by a line. */
const MIN_FADE = 56;
const SETTLE = Array.from({ length: 17 }, (_, i) => i * 0.05);

/**
 * What the closed page lays over its picture behind the words: the picture's
 * own sky or wall where it stands, with whatever drifts across it left out,
 * settled just enough for the words. Solid behind the header, its switch
 * included (`words`), it fades out under it, so a sun or moon that reaches that
 * far goes hazy rather than being cut. `under` is "cards" when notices stand on
 * it too.
 */
export function wordsCover(
  top: readonly string[] | string,
  dark: CalmDark | null,
  tone: SceneTone,
  { size, bottom, drop }: SoftPlace,
  { words, open, under = "words" }: { words: number; open: number; under?: GroundFor },
): CoverStop[] {
  const { sceneTop, sceneHeight } = liftedFrame(size, bottom);
  const sky = typeof top === "string" ? [top, top, top] : top;
  const at = (y: number) => {
    const color = skyAt(sky, Math.max(0, (y - sceneTop - drop) / sceneHeight));
    if (!dark) return color;
    const shade = DARK_SHADE * Math.max(0, 1 - y / size.height / SHADE_END);
    return mixHex(mixHex(color, "#000000", DARK_DIM), dark.deep, shade);
  };
  const behind = Array.from({ length: SKY_STEPS + 1 }, (_, step) => (words * step) / SKY_STEPS);
  const end = Math.max(open, words + MIN_FADE);
  const step = SETTLE.find((by) =>
    behind.every((y) => {
      const [r, g, b] = channels(mixHex(at(y), VEIL[tone].color, by)) as Rgb;
      return !isOver(tone, luminance(r, g, b), under);
    }),
  );
  const settled = (y: number) =>
    mixHex(at(y), VEIL[tone].color, step ?? SETTLE[SETTLE.length - 1]!);
  const fade = Array.from({ length: FADE_STEPS }, (_, i) => {
    const by = (i + 1) / FADE_STEPS;
    const y = words + (end - words) * by;
    return { y, color: settled(y), opacity: 1 - by * by * (3 - 2 * by) };
  });
  return [...behind.map((y) => ({ y, color: settled(y), opacity: 1 })), ...fade];
}

/** The cover at one height, between its stops. */
export function coverAt(stops: readonly CoverStop[], y: number): CoverStop {
  const next = stops.findIndex((stop) => stop.y >= y);
  if (next < 0) return { ...stops[stops.length - 1]!, y, opacity: 0 };
  if (next === 0) return { ...stops[0]!, y };
  const from = stops[next - 1]!;
  const to = stops[next]!;
  const by = (y - from.y) / (to.y - from.y);
  return {
    y,
    color: mixHex(from.color, to.color, by),
    opacity: from.opacity + (to.opacity - from.opacity) * by,
  };
}

type Rgb = [number, number, number];

function skyAt(stops: readonly string[], at: number): string {
  const next = SKY_STOPS.findIndex((stop) => stop >= at);
  if (next === 0) return stops[0]!;
  if (next < 0) return stops[stops.length - 1]!;
  const from = SKY_STOPS[next - 1]!;
  return mixHex(stops[next - 1]!, stops[next]!, (at - from) / (SKY_STOPS[next]! - from));
}
