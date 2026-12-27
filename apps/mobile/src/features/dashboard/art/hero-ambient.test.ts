import { holidaysOn, type HolidayArt, type HolidayLook } from "@dubgrid/domain";
import { describe, expect, it } from "vitest";
import { contrast, mixHex } from "../../calm-home/lib/scene";
import { SHAPE_BAR } from "../../calm-home/art/shape-contrast";
import { homeWash } from "../../../shared/theme/home-wash";
import {
  AMBIENT_BEHIND_FORM,
  AMBIENT_FOOT,
  AMBIENT_OVER_TEXT,
  heroAmbient,
  heroAmbientColors,
} from "./hero-ambient";

function colorAt(colors: readonly string[], locations: readonly number[], at: number): string {
  for (let i = 1; i < locations.length; i += 1) {
    if (at <= locations[i]!) {
      const span = locations[i]! - locations[i - 1]!;
      return mixHex(colors[i - 1]!, colors[i]!, span ? (at - locations[i - 1]!) / span : 0);
    }
  }
  return colors[colors.length - 1]!;
}

const LOOKS = new Map<HolidayArt, HolidayLook>([["holidays", "holidays"]]);
for (let day = 0; day < 366 * 2; day += 1) {
  const date = new Date(Date.UTC(2027, 0, 1 + day)).toISOString().slice(0, 10);
  for (const holiday of holidaysOn(date)) if (holiday.look) LOOKS.set(holiday.id, holiday.look);
}

const opacities = (svg: string) =>
  [...svg.matchAll(/translate\(([\d.]+) ([\d.]+)\)" opacity="([\d.]+)"/g)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
    opacity: Number(m[3]),
  }));

describe("what falls across Home's top", () => {
  it.each(
    [...LOOKS].flatMap(([art, look]) => [false, true].map((night) => [art, look, night] as const)),
  )("%s stands out on its own colors, light and dark (%s, night %s)", (art, look, night) => {
    const colors = heroAmbientColors(art, night);
    expect(colors.length).toBeGreaterThan(0);
    for (const isDark of [false, true]) {
      const wash = homeWash(look, isDark);
      // Full strength over the top of the wash, where the greeting and the
      // week sit; lower down the pieces fade with it.
      for (const y of [0, 80, 160, 240, 320]) {
        const ground = colorAt(wash.colors, wash.locations, y / 844);
        for (const color of colors) {
          expect(
            contrast(color, ground),
            `${isDark ? "dark" : "light"}: ${color} on ${ground}`,
          ).toBeGreaterThanOrEqual(SHAPE_BAR);
        }
      }
    }
  });

  it("spreads from edge to edge, not just around the drawing", () => {
    const pieces = opacities(heroAmbient("winter", false, 390, 420, [])!);
    expect(pieces.length).toBeGreaterThan(80);
    for (const [x0, x1, y0, y1] of [
      [0, 195, 0, 210],
      [195, 390, 0, 210],
      [0, 195, 210, 420],
      [195, 390, 210, 420],
    ] as const) {
      const quarter = pieces.filter(({ x, y }) => x >= x0 && x < x1 && y >= y0 && y < y1);
      expect(quarter.length).toBeGreaterThan(15);
    }
  });

  it("turns faint over text and full beside it", () => {
    const text = { x: 20, y: 60, width: 200, height: 120 };
    const pieces = opacities(heroAmbient("christmas", false, 390, 420, [text])!);
    const over = pieces.filter(({ x, y }) => x > 20 && x < 220 && y > 60 && y < 180);
    const clear = pieces.filter(({ x, y }) => x > 240 && y < 200);
    expect(over.length).toBeGreaterThan(5);
    expect(over.every(({ opacity }) => opacity <= AMBIENT_OVER_TEXT)).toBe(true);
    expect(clear.every(({ opacity }) => opacity === 1)).toBe(true);
  });

  it("fades away from the drawing", () => {
    const drawing = { x: 230, y: 150, width: 152, height: 152 };
    const pieces = opacities(heroAmbient("winter", false, 402, 430, [], drawing)!);
    // Within 16 points of the drawing's edge, above where the top fades out.
    const near = pieces.filter(
      ({ x, y }) =>
        y < 260 &&
        Math.hypot(
          Math.max(drawing.x - x, 0, x - drawing.x - drawing.width),
          Math.max(drawing.y - y, 0, y - drawing.y - drawing.height),
        ) <= 16,
    );
    const far = pieces.filter(({ x, y }) => x < 40 && y < 200);
    expect(near.length).toBeGreaterThan(0);
    expect(near.every(({ opacity }) => opacity === 1)).toBe(true);
    expect(far.length).toBeGreaterThan(3);
    expect(far.every(({ opacity }) => opacity <= 0.5)).toBe(true);
  });

  it("keeps every piece clear of the others and of the drawing", () => {
    const drawing = { x: 230, y: 150, width: 152, height: 152 };
    for (const art of [
      "winter",
      "christmas",
      "valentines_day",
      "halloween",
      "new_years_eve",
    ] as const) {
      for (const night of [false, true]) {
        const pieces = opacities(heroAmbient(art, night, 402, 430, [], drawing)!);
        expect(pieces.length, art).toBeGreaterThan(12);
        for (const { x, y } of pieces) {
          const inside =
            x > drawing.x &&
            x < drawing.x + drawing.width &&
            y > drawing.y &&
            y < drawing.y + drawing.height;
          expect(inside, `${art} ${x},${y}`).toBe(false);
        }
        for (const [i, a] of pieces.entries()) {
          for (const b of pieces.slice(i + 1)) {
            expect(Math.hypot(a.x - b.x, a.y - b.y), `${art} ${a.x},${a.y}`).toBeGreaterThan(5);
          }
        }
      }
    }
  });

  it("falls as soft flakes and five kinds of crystal", () => {
    const svg = heroAmbient("winter", false, 402, 430, [])!;
    // Each crystal's markup with its numbers and colors taken out: one shape per kind.
    const kinds = new Set(
      [...svg.matchAll(/<g transform="rotate\(\d+\)">(.*?)<\/g><\/g>/g)].map((m) =>
        m[1]!.replace(/#[0-9A-F]{6}/gi, "").replace(/-?[\d.]+/g, ""),
      ),
    );
    expect(kinds.size).toBe(5);
    expect(svg).toContain("<circle r=");
  });

  it("sets off fireworks across the top after dark on New Year's and the Fourth, never by day", () => {
    const bursts = (svg: string) =>
      [
        ...svg.matchAll(
          /translate\(([\d.]+) [\d.]+\)" opacity="[\d.]+">((?:<path[^>]*\/><circle[^>]*\/>){12})/g,
        ),
      ].map((m) => Number(m[1]));
    for (const art of ["new_years_eve", "new_years_day", "independence_day"] as const) {
      const xs = bursts(heroAmbient(art, true, 402, 430, [])!);
      expect(xs.length, art).toBeGreaterThan(6);
      expect(xs.some((x) => x < 134) && xs.some((x) => x > 268), art).toBe(true);
      expect(bursts(heroAmbient(art, false, 402, 430, [])!), art).toEqual([]);
    }
    expect(bursts(heroAmbient("labor_day", true, 402, 430, [])!)).toEqual([]);
  });

  it("has nothing for Leap Day", () => {
    expect(heroAmbient("leap_day", false, 390, 420, [])).toBeNull();
  });
});

describe("what falls down a whole page with a form on it", () => {
  const colors = ["#112233", "#445566"];
  const page = (pale: boolean) =>
    heroAmbient("christmas", false, 402, 874, [], null, {
      from: 360,
      formFoot: 580,
      colors: pale ? colors : null,
    })!;

  it("is barely there behind the form and clear again down to the foot", () => {
    for (const pale of [false, true]) {
      const pieces = opacities(page(pale));
      const behind = pieces.filter(({ y }) => y > 361 && y < 579);
      const foot = pieces.filter(({ y }) => y > 581);
      expect(behind.length).toBeGreaterThan(15);
      expect(behind.every(({ opacity }) => opacity === AMBIENT_BEHIND_FORM)).toBe(true);
      expect(foot.some(({ y }) => y > 820)).toBe(true);
      expect(
        foot.every(({ opacity }) => opacity === (pale ? AMBIENT_FOOT.pale : AMBIENT_FOOT.dark)),
      ).toBe(true);
    }
  });

  it("starts at the form's own half on a page opened out", () => {
    const opened = heroAmbient("christmas", false, 951, 669, [], null, {
      from: 508,
      formFoot: 669,
      colors,
      across: true,
    })!;
    const [, ...pieces] = opened.split(/(?=<g transform="translate)/);
    expect(pieces.length).toBeGreaterThan(30);
    for (const piece of pieces) {
      const x = Number(/translate\(([\d.]+) /.exec(piece)![1]);
      expect(colors.some((color) => piece.includes(color))).toBe(x > 508);
    }
  });

  it("drops only what would fall behind a mark it must keep clear of", () => {
    const dots = { x: 640, y: 520, width: 80, height: 40 };
    const opened = (clear: (typeof dots)[]) =>
      heroAmbient("christmas", false, 951, 669, [], null, {
        from: 508,
        formFoot: 669,
        colors,
        across: true,
        clear,
      })!.match(/translate\([\d.]+ [\d.]+\)/g)!;
    const [all, kept] = [opened([]), opened([dots])];
    const dropped = all.filter((piece) => !kept.includes(piece));
    expect(dropped.length).toBeGreaterThan(0);
    expect(dropped.length).toBeLessThan(8);
    expect(all.filter((piece) => kept.includes(piece))).toEqual(kept);
    for (const piece of kept) {
      const [x, y] = piece.match(/[\d.]+/g)!.map(Number);
      const inside = x! > dots.x && x! < dots.x + 80 && y! > dots.y && y! < dots.y + 40;
      expect(inside).toBe(false);
    }
  });

  it("reads the pale ground from the page's own shape when the color pools", () => {
    const pale = (x: number, y: number) => Math.hypot((x - 475) / 1000, (y - 120) / 900) > 0.6;
    const pooled = heroAmbient("christmas", false, 951, 669, [], null, {
      from: 0,
      formFoot: 0,
      colors,
      pale,
    })!;
    const [, ...pieces] = pooled.split(/(?=<g transform="translate)/);
    expect(pieces.length).toBeGreaterThan(30);
    for (const piece of pieces) {
      const [x, y] = /translate\(([\d.]+) ([\d.]+)\)/.exec(piece)!.slice(1).map(Number);
      expect(colors.some((color) => piece.includes(color))).toBe(pale(x!, y!));
    }
  });

  it("takes the page's colors only on the pale ground", () => {
    const [top, ...rest] = page(true).split(/(?=<g transform="translate)/);
    expect(top).not.toContain(colors[0]);
    for (const piece of rest) {
      const y = Number(/translate\([\d.]+ ([\d.]+)\)/.exec(piece)![1]);
      expect(colors.some((color) => piece.includes(color))).toBe(y > 360);
    }
    expect(page(false)).not.toContain(colors[0]);
  });
});
