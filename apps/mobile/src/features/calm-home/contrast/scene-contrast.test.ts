import { describe, expect, it } from "vitest";
import { HOLIDAY_IDS } from "./holidays";
import { calmHolidayArt } from "../../dashboard/art/holiday-art";
import { picture, type PictureKind, type PictureSeason, type PictureTime } from "../art/scenery";
import { footGround, pictureBand, pictureDrop } from "../lib/foot";
import { calmPicture } from "../lib/picture";
import { calmDark, calmPillTone, deepenMarkup, deepenTop, mixHex, pictureInk } from "../lib/scene";
import { coverAt, sceneTone, veiled, wordsCover, type SceneTone } from "../lib/scene-tone";
import { placedCopy, softCopy } from "../lib/soft-copy";
import {
  SOLID_COLORS,
  cardElements,
  disabledElements,
  pageElements,
  pillElements,
  switchElements,
  type Element,
} from "./inventory";

const KINDS: PictureKind[] = [
  "off",
  "vacation",
  "holiday",
  "pto",
  "sick",
  "bereave",
  "leave",
  "other",
];
const SEASONS: PictureSeason[] = ["spring", "summer", "fall", "winter"];
const TIMES: PictureTime[] = ["dawn", "day", "evening", "night"];
const FULL_MOON = 14.77;
const SCREEN = { width: 390, height: 844 };
/** On that screen: where the header ends, its switch included, and where the page opens up. */
const WORDS = { words: 344, open: 354 };
const SWITCH = [298, 344] as const;
const PICTURE_FOOT = 696;
/** Points through the fold and back, the two ends included. */
const FOLD = [0, 0.25, 0.5, 0.75, 1];

type Rgb = [number, number, number];
type Ground = { color: Rgb; scene: string };
type Grounds = Record<SceneTone, Record<"words" | "switch" | "cards", Map<number, Ground>>>;
type Weakest = { ratio: number; scene: string; target: number };

const hexRgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;

/** Each color once, four levels apart, with a scene that has it. */
function keep(into: Map<number, Ground>, color: Rgb, scene: string) {
  const key = ((color[0] >> 2) << 12) | ((color[1] >> 2) << 6) | (color[2] >> 2);
  if (!into.has(key)) into.set(key, { color, scene });
}

type Found = { grounds: Grounds; low: string[]; weakest: Map<string, Weakest> };

function measure(
  found: Found,
  elements: readonly Element[],
  grounds: readonly Ground[],
  tone: string,
) {
  for (const element of elements) {
    for (const { color, scene } of grounds) {
      const ratio = element.ratio(color);
      const name = `${tone}: ${element.name}`;
      const last = found.weakest.get(name);
      if (!last || ratio < last.ratio) {
        found.weakest.set(name, { ratio, scene, target: element.target });
      }
    }
  }
}

/** Paints one page as the phone does, open and closed, and keeps every color behind it. */
function look(
  found: Found,
  drawn: ReturnType<typeof calmPicture>,
  time: PictureTime,
  isDark: boolean,
  scene: string,
  accent: string | null = null,
) {
  const dark = calmDark(isDark, time, drawn.top);
  const top = deepenTop(drawn.top, dark);
  const markup = deepenMarkup(drawn.markup, drawn.top, dark);
  const band = pictureBand({ ...drawn, top });
  const place = {
    size: SCREEN,
    bottom: PICTURE_FOOT,
    drop: band ? pictureDrop(SCREEN, PICTURE_FOOT, WORDS.open, band) : 0,
  };
  const ink = pictureInk(top, dark);
  const tone = sceneTone(ink);
  if (isDark && tone !== "deep") found.low.push(`${scene}: pale in the dark theme`);
  const soft = veiled(softCopy(markup, accent, dark, place), tone);
  const sharp = placedCopy(markup, accent, dark, place);
  const cover = wordsCover(top, dark, tone, place, WORDS);
  const into = found.grounds[tone];
  const point = SCREEN.height / soft.height;
  for (let row = 0; row < soft.height; row += 1) {
    const y = (row + 0.5) * point;
    const over = coverAt(cover, y);
    const veil = hexRgb(over.color);
    const isSwitch = y > SWITCH[0] && y < SWITCH[1];
    for (let col = 0; col < soft.width; col += 1) {
      const i = (row * soft.width + col) * 3;
      const open: Rgb = [soft.color[i]!, soft.color[i + 1]!, soft.color[i + 2]!];
      keep(into.cards, open, scene);
      if (y > WORDS.words && !isSwitch) continue;
      for (const p of FOLD) {
        const at = veil.map((v, k) => {
          const closed = sharp.color[i + k]! * (1 - over.opacity) + v * over.opacity;
          return closed + (open[k]! - closed) * p;
        }) as Rgb;
        keep(isSwitch ? into.switch : into.words, at, scene);
      }
    }
  }
  for (const stop of wordsCover(top, dark, tone, place, { ...WORDS, under: "cards" })) {
    if (stop.opacity < 1) continue;
    keep(into.cards, hexRgb(stop.color), `${scene}, under a notice`);
  }
  const foot = footGround(markup, dark);
  const pill = calmPillTone(foot, isDark);
  measure(
    found,
    pillElements(pill),
    foot.map((color) => ({ color: hexRgb(color), scene })),
    tone,
  );
}

const newFound = (): Found => ({
  grounds: {
    deep: { words: new Map(), switch: new Map(), cards: new Map() },
    pale: { words: new Map(), switch: new Map(), cards: new Map() },
  },
  low: [],
  weakest: new Map(),
});

function judge(found: Found) {
  for (const tone of ["deep", "pale"] as const) {
    const words = [...found.grounds[tone].words.values()];
    const cards = [...found.grounds[tone].cards.values()];
    const ink = pictureInk(tone === "deep" ? "#000000" : "#FFFFFF", null);
    const everywhere = [...words, ...cards];
    // The page's words scroll up over the soft picture too, so they meet every ground.
    measure(found, pageElements(tone, ink), everywhere, tone);
    const behindSwitch = [...found.grounds[tone].switch.values(), ...cards];
    measure(found, switchElements(tone), behindSwitch, tone);
    measure(found, switchElements(tone, true), behindSwitch, `${tone}, Reduce Transparency`);
    measure(found, cardElements(tone, ink), cards, tone);
    measure(found, disabledElements(tone), cards, tone);
    measure(
      found,
      cardElements(tone, ink, SOLID_COLORS[tone]),
      cards,
      `${tone}, Reduce Transparency`,
    );
  }
  const low = [...found.weakest]
    .filter(([, { ratio, target }]) => ratio < target)
    .map(
      ([name, { ratio, target, scene }]) =>
        `${name} reads ${ratio.toFixed(2)} of ${target} (${scene})`,
    );
  return [...found.low, ...low];
}

/** `CONTRAST_REPORT=<folder>` writes the weakest result of every element there. */
async function report(found: Found, name: string) {
  const folder = process.env.CONTRAST_REPORT;
  if (!folder) return;
  const { writeFileSync } = await import("node:fs");
  writeFileSync(`${folder}/contrast-${name}.json`, JSON.stringify([...found.weakest], null, 1));
}

describe("every element reads over every picture, closed, open and between", () => {
  it.each(TIMES)("at %s", { timeout: 300_000 }, async (time) => {
    const found = newFound();
    const seen = new Set<string>();
    for (const season of SEASONS) {
      for (const kind of KINDS) {
        const { of } = picture(kind, season, time, 0);
        for (let deal = 0; deal < of; deal += 1) {
          const drawn = calmPicture(kind, season, time, deal, false, FULL_MOON);
          if (seen.has(drawn.markup)) continue;
          seen.add(drawn.markup);
          for (const isDark of [false, true]) {
            look(
              found,
              drawn,
              time,
              isDark,
              `${drawn.name}, ${season} ${time}, ${isDark ? "dark" : "light"}`,
            );
          }
        }
      }
    }
    const low = judge(found);
    await report(found, time);
    expect(found.weakest.size).toBeGreaterThan(120);
    expect(low).toEqual([]);
  });

  it("with each holiday's touch in the sky", { timeout: 300_000 }, async () => {
    const found = newFound();
    for (const { id, season } of HOLIDAY_IDS) {
      for (const time of TIMES) {
        for (const kind of ["off", "holiday"] as const) {
          const { of } = picture(kind, season, time, 0);
          for (let deal = 0; deal < of; deal += 3) {
            const drawn = calmPicture(kind, season, time, deal, true, FULL_MOON);
            if (typeof drawn.top === "string") continue;
            const accent = calmHolidayArt(id, time === "night", drawn.warm);
            if (!accent) continue;
            for (const isDark of [false, true]) {
              look(
                found,
                drawn,
                time,
                isDark,
                `${drawn.name} on ${id}, ${time}, ${isDark ? "dark" : "light"}`,
                accent,
              );
            }
          }
        }
      }
    }
    const low = judge(found);
    await report(found, "holidays");
    expect(low).toEqual([]);
  });
});

describe("settling a picture", () => {
  it("takes the lightest step that will do", () => {
    const flat = (hex: string) => ({ width: 1, height: 1, color: Float32Array.from(hexRgb(hex)) });
    const night = veiled(flat("#28396E"), "deep").color;
    expect([...night].map(Math.round)).toEqual(hexRgb(mixHex("#28396E", "#0A0F1E", 0.4)));
    const bright = veiled(flat("#FFFFFF"), "deep").color;
    expect([...bright].map(Math.round)).toEqual(hexRgb(mixHex("#FFFFFF", "#0A0F1E", 0.8)));
  });
});
