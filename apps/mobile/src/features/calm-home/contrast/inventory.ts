import { AVATAR_PALETTE_SIZE, getAvatarTone } from "@dubgrid/design-tokens";
import { isFaceDark } from "../../../shared/theme/scene-pill";
import { luminance, type SceneTone } from "../lib/scene-tone";
import { CALM_BUTTON, type CalmInk, type CalmPillTone } from "../lib/scene";
import {
  calmFrostColors,
  calmFrostSolidColors,
  calmGlassColors,
  calmGlassSolidColors,
  mobileHomeGlass,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { CALM_DISABLED } from "../lib/calm-disabled";

/** What each kind of element must reach at the worst pixel behind it (owner, 2026-12-17). */
export const TARGET = { main: 7, small: 4.5, mark: 3, disabled: 2.5 } as const;
/** A fill, an edge or a divider shows: the app's own floor for each tone. */
export const VISIBLE = { deep: 1.2, pale: 1.1 } as const;

type Rgb = readonly [number, number, number];
/** "#RRGGBB" or "rgba(...)", painted in order over the picture. */
type Layers = readonly string[];

export type Element = {
  name: string;
  target: number;
  ratio: (ground: Rgb) => number;
};

const parsed = new Map<string, readonly [number, number, number, number]>();
function parse(color: string) {
  let value = parsed.get(color);
  if (value) return value;
  const rgba = color
    .match(/^rgba\(([^)]*)\)$/)?.[1]
    ?.split(",")
    .map(Number);
  value = rgba
    ? (rgba as unknown as [number, number, number, number])
    : ([...[1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)), 1] as [
        number,
        number,
        number,
        number,
      ]);
  parsed.set(color, value);
  return value;
}

function paint(ground: Rgb, layers: Layers): Rgb {
  let [r, g, b] = ground;
  for (const layer of layers) {
    const [lr, lg, lb, a] = parse(layer);
    r += (lr - r) * a;
    g += (lg - g) * a;
    b += (lb - b) * a;
  }
  return [r, g, b];
}

function ratioOf(a: Rgb, b: Rgb): number {
  const x = luminance(...(a as [number, number, number]));
  const y = luminance(...(b as [number, number, number]));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Words or a mark in `ink` on `under`. */
const ink = (color: string, under: Layers) => (ground: Rgb) => {
  const below = paint(ground, under);
  return ratioOf(paint(below, [color]), below);
};

/** A shape that shows by its fill or its edge, whichever stands out more. */
const shape = (under: Layers, fill: string | null, edge?: string) => (ground: Rgb) => {
  const below = paint(ground, under);
  const filled = fill ? paint(below, [fill]) : below;
  const byFill = ratioOf(filled, below);
  return edge ? Math.max(byFill, ratioOf(paint(filled, [edge]), below)) : byFill;
};

/** Dimmed to `opacity`, words and all, as a pressed or disabled control is. */
const faded = (under: Layers, fill: string, color: string, opacity: number) => (ground: Rgb) => {
  const below = paint(ground, under);
  const filled = paint(below, [fill]);
  const mix = (top: Rgb): Rgb =>
    top.map((v, i) => v * opacity + below[i]! * (1 - opacity)) as unknown as Rgb;
  return ratioOf(mix(paint(filled, [color])), mix(filled));
};

export const SCENE_COLORS: Record<SceneTone, MobileColors> = {
  deep: calmGlassColors,
  pale: calmFrostColors,
};

/** With Reduce Transparency on. */
export const SOLID_COLORS: Record<SceneTone, MobileColors> = {
  deep: calmGlassSolidColors,
  pale: calmFrostSolidColors,
};

/** The round buttons' fill under each tone. */
const button = (tone: SceneTone) => CALM_BUTTON[tone === "deep" ? "onDeep" : "onPale"];

/** Everything the page draws straight on the picture, in the words' own ink. */
export function pageElements(
  tone: SceneTone,
  words: Pick<CalmInk, "primary" | "secondary">,
): Element[] {
  const round = button(tone);
  const visible = VISIBLE[tone];
  const at = (name: string, target: number, ratio: Element["ratio"]): Element => ({
    name,
    target,
    ratio,
  });
  return [
    at("Sentence", TARGET.main, ink(words.primary, [])),
    at("Date", TARGET.small, ink(words.secondary, [])),
    at("Line under the sentence", TARGET.small, ink(words.secondary, [])),
    at("Week name", TARGET.small, ink(words.secondary, [])),
    at("Hours figure, and the dates in its place", TARGET.main, ink(words.primary, [])),
    at('The figure\'s "h"', TARGET.small, ink(words.secondary, [])),
    at("Shift count and dates", TARGET.small, ink(words.secondary, [])),
    at("Loading spinner", TARGET.mark, ink(words.secondary, [])),
    at("Arrows, bell and chevron", TARGET.mark, ink(words.primary, [round.fill])),
    at("Round buttons", visible, shape([], round.fill, round.edge)),
    at("Bell's count, its number", TARGET.small, ink("#FFFFFF", [BADGE])),
    at("Bell's count, its edge", TARGET.mark, shape([], BADGE, words.primary)),
    at("Status bar", TARGET.small, ink(tone === "deep" ? "#FFFFFF" : "#000000", [])),
  ];
}

/** My schedule | Team, which the picture may reach behind where the cover fades. */
export function switchElements(tone: SceneTone, isSolid = false): Element[] {
  const { thumb, chosen } = mobileHomeGlass.scene;
  const { frost, edge, idle } = mobileHomeGlass[isSolid ? "sceneSolid" : "scene"][tone];
  const at = (name: string, target: number, ratio: Element["ratio"]): Element => ({
    name,
    target,
    ratio,
  });
  return [
    at("Switch, chosen label", TARGET.main, ink(chosen, [frost, thumb])),
    at("Switch, other label", TARGET.small, ink(idle, [frost])),
    at(
      "Switch, other label while pressed",
      TARGET.mark,
      faded([frost], "rgba(0, 0, 0, 0)", idle, SWITCH_PRESSED),
    ),
    // White on a see-through track over a pale picture is never 3:1, so there the
    // thumb is held to a fill's target, in the working Home's style (owner, 2026-12-17).
    at(
      "Switch, thumb on its track",
      tone === "deep" ? TARGET.mark : VISIBLE.pale,
      shape([frost], thumb),
    ),
    at("Switch, track", VISIBLE[tone], shape([], frost, edge)),
  ];
}

/** A tapped label before the thumb reaches it, as `SegmentedControl` dims it. */
const SWITCH_PRESSED = 0.7;
const BADGE = "#DC2626";

/** Everything on the week's and Team's cards, and the headings between them. */
export function cardElements(
  tone: SceneTone,
  words: Pick<CalmInk, "primary" | "secondary">,
  c: MobileColors = SCENE_COLORS[tone],
): Element[] {
  const card = [c.surface];
  const visible = VISIBLE[tone];
  const track = tone === "deep" ? c.controlNeutralBorder : c.controlNeutralBg;
  const list: Element[] = [];
  const add = (name: string, target: number, ratio: Element["ratio"]) =>
    list.push({ name, target, ratio });
  add("Card", visible, shape([], c.surface));
  add("Dividers", visible, shape(card, c.border));
  add("Dividers, thin", visible, shape(card, c.borderSubtle));
  add("Shift, absence and person names", TARGET.main, ink(c.textPrimary, card));
  add("Times, areas and other small words", TARGET.small, ink(c.textSecondary, card));
  add("Quietest words", TARGET.small, ink(c.textSubtle, card));
  add("Row icons and arrows", TARGET.mark, ink(c.textMuted, card));
  add("Upcoming, its word and dot", TARGET.small, ink(c.brandLight, card));
  add("On duty, its word", TARGET.small, ink(c.successText, card));
  add("On duty, its dot", TARGET.mark, ink(c.onDutyDot, card));
  add("Date tile", visible, shape(card, c.tileFill));
  add("Date tile, day", TARGET.main, ink(c.textPrimary, [...card, c.tileFill]));
  add("Date tile, weekday", TARGET.small, ink(c.brandLight, [...card, c.tileFill]));
  add("Today's circle", TARGET.mark, shape(card, c.brand));
  add("Today's number", TARGET.main, ink(c.onBrandText, [...card, c.brand]));
  add("Today's weekday", TARGET.small, ink(c.brand, card));
  add("Row pressed, its words", TARGET.main, ink(c.textPrimary, [...card, c.selectedRowBg]));
  add("Row pressed, its small words", TARGET.small, ink(c.textSubtle, [...card, c.selectedRowBg]));
  add("Row pressed, its fill", visible, shape(card, c.selectedRowBg));
  add("Working with box", visible, shape(card, c.matesFill));
  add("Words in a gray box", TARGET.small, ink(c.textMuted, [...card, c.surfaceSecondary]));
  add("Names in a gray box", TARGET.main, ink(c.textPrimary, [...card, c.surfaceSecondary]));
  for (const [name, text, fill] of [
    ["Call-off and not enough staff", c.dangerText, c.dangerSoft],
    ["Swap and waiting request", c.warningText, c.warningSoft],
    ["Pickup and fully staffed", c.successText, c.successSoft],
    ["Blue count", c.brand, c.brandSoft],
  ] as const) {
    add(`${name}, words and icon`, TARGET.small, ink(text, [...card, fill]));
    add(`${name}, on the card itself`, TARGET.small, ink(text, card));
    add(`${name}, fill`, visible, shape(card, fill));
  }
  for (let hue = 0; hue < AVATAR_PALETTE_SIZE; hue += 1) {
    const face = getAvatarTone("", isFaceDark(c, tone === "deep"), hue);
    add("Faces, initials", TARGET.small, ink(face.textColor, [...card, face.backgroundColor]));
    add("Faces", visible, shape(card, face.backgroundColor));
  }
  add("How far through a shift", TARGET.mark, ink(c.meterFill, [...card, track]));
  add("Main button, label", TARGET.small, ink(c.textInverse, [...card, c.buttonPrimaryBg]));
  add("Main button", visible, shape(card, c.buttonPrimaryBg));
  add("Other button, label", TARGET.small, ink(c.textPrimary, [...card, c.controlNeutralBg]));
  add("Other button", visible, shape(card, c.controlNeutralBg));
  add(
    "Blue button, label",
    TARGET.small,
    ink(c.controlSecondaryFg, [...card, c.controlSecondaryBg]),
  );
  add("Blue button", visible, shape(card, c.controlSecondaryBg));
  add("Loading shapes", visible, shape(card, c.skeletonBase));
  for (const shade of [1, 2, 3, 4] as const) {
    const fill = c[`hoursShade${shade}`];
    const text = shade === 4 ? c.hoursShadeStrongText : c.hoursShadeText;
    add(`Hours square ${shade}, number`, TARGET.small, ink(text, [...card, fill]));
    add(`Hours square ${shade}`, visible, shape(card, fill));
  }
  add("Headings between cards", TARGET.main, ink(words.primary, []));
  add("Last published line", TARGET.small, ink(words.secondary, []));
  add("Empty week, its title", TARGET.main, ink(words.primary, []));
  return list;
}

/** The pill at the foot, over the ground that runs on under it. */
export function pillElements(tone: CalmPillTone): Element[] {
  const at = (name: string, target: number, ratio: Element["ratio"]): Element => ({
    name,
    target,
    ratio,
  });
  return [
    at("Pill, label", TARGET.main, ink(tone.primary, [tone.fill])),
    at("Pill, day and time", TARGET.small, ink(tone.secondary, [tone.fill])),
    at("Pill, arrow", TARGET.mark, ink(tone.secondary, [tone.fill])),
    at("Pill", VISIBLE[tone.isLight ? "deep" : "pale"], shape([], tone.fill, tone.edge)),
  ];
}

/** Controls that can't be used right now: reported, and legible, without a target of their own. */
export function disabledElements(tone: SceneTone): Element[] {
  const c = SCENE_COLORS[tone];
  const card = [c.surface];
  const at = (name: string, ratio: Element["ratio"]): Element => ({
    name,
    target: TARGET.disabled,
    ratio,
  });
  return [
    at("Main button, disabled", faded(card, c.buttonPrimaryBg, c.textInverse, CALM_DISABLED)),
    at("Other button, disabled", faded(card, c.controlNeutralBg, c.textPrimary, CALM_DISABLED)),
  ];
}
