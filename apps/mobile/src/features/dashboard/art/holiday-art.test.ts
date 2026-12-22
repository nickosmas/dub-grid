import { holidaysOn, type HolidayArt, type HolidayId, type HolidayLook } from "@dubgrid/domain";
import { describe, expect, it } from "vitest";
import { picture, type PictureKind, type PictureTime } from "../../calm-home/art/scenery";
import {
  SKY_STOPS,
  calmDark,
  contrast,
  deepenTop,
  mixHex,
  seasonOf,
} from "../../calm-home/lib/scene";
import { homeWash } from "../../../shared/theme/home-wash";
import { SHAPE_BAR as BAR, drawingBounds } from "../../calm-home/art/shape-contrast";
import {
  HOME_ART_BOX,
  HOME_ART_CROPS,
  calmHolidayArt,
  homeArtCropKey,
  homeArtInner,
  homeHolidayArt,
  homeHolidayArtCount,
} from "./holiday-art";

type Paint = { color: string; opacity: number; on: string | null; label: string };
type Shape = { paints: Paint[]; label: string };

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

/** The painted shapes of a drawing, grouping `data-either` sets into one. */
function shapesOf(svg: string): Shape[] {
  const shapes: Shape[] = [];
  const stack: { opacity: number; on: string | null; either: Shape | null }[] = [
    { opacity: 1, on: null, either: null },
  ];
  for (const [tag, close, name, , selfClose] of svg.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>/g)) {
    if (close) {
      if (name === "g") {
        const group = stack.pop();
        if (group?.either && group.either !== stack[stack.length - 1].either) {
          shapes.push(group.either);
        }
      }
      continue;
    }
    const parent = stack[stack.length - 1];
    const opacity = parent.opacity * Number(attr(tag, "opacity") ?? 1);
    if (name === "g") {
      const on = attr(tag, "data-on") ?? parent.on;
      const either = attr(tag, "data-either")
        ? (parent.either ?? { paints: [], label: tag })
        : parent.either;
      stack.push({ opacity, on, either });
      if (selfClose) stack.pop();
      continue;
    }
    if (!["path", "circle", "ellipse", "rect"].includes(name)) continue;
    if (attr(tag, "class") === "glow") continue;
    const paints = ["fill", "stroke"]
      .map((key) => attr(tag, key))
      .filter((color): color is string => !!color && color.startsWith("#"))
      .map((color) => ({ color, opacity, on: parent.on, label: tag }));
    if (paints.length === 0) continue;
    if (parent.either) parent.either.paints.push(...paints);
    else shapes.push({ paints, label: tag });
  }
  return shapes;
}

/** The worst a shape reads over each of its possible grounds. */
function worst(shapes: Shape[], grounds: string[]) {
  let low = { ratio: Infinity, label: "", ground: "" };
  for (const shape of shapes) {
    for (const ground of grounds) {
      const best = Math.max(
        ...shape.paints.map((paint) => {
          const behind = paint.on ?? ground;
          return contrast(mixHex(behind, paint.color, paint.opacity), behind);
        }),
      );
      if (best < low.ratio) low = { ratio: best, label: shape.label, ground };
    }
  }
  return low;
}

/** A gradient's color at a fraction of its height. */
function colorAt(colors: readonly string[], locations: readonly number[], at: number): string {
  for (let i = 1; i < locations.length; i += 1) {
    if (at <= locations[i]) {
      const span = locations[i] - locations[i - 1];
      return mixHex(colors[i - 1], colors[i], span ? (at - locations[i - 1]) / span : 0);
    }
  }
  return colors[colors.length - 1];
}

// Each named day once, with its look and the date it last fell on.
const DAYS = new Map<HolidayId, { look: HolidayLook | null; date: string }>();
for (let day = 0; day < 366 * 2; day += 1) {
  const date = new Date(Date.UTC(2027, 0, 1 + day)).toISOString().slice(0, 10);
  for (const holiday of holidaysOn(date)) DAYS.set(holiday.id, { look: holiday.look, date });
}

const HOME_ARTS: [HolidayArt, HolidayLook][] = [
  ...[...DAYS].flatMap(([id, { look }]): [HolidayArt, HolidayLook][] => (look ? [[id, look]] : [])),
  ["holidays", "holidays"],
];

describe("Home's holiday drawings", () => {
  it("draws every holiday its own picture", () => {
    const drawings = HOME_ARTS.flatMap(([art]) =>
      Array.from({ length: homeHolidayArtCount(art) }, (_, pick) =>
        homeHolidayArt(art, false, pick),
      ),
    );
    expect(new Set(drawings).size).toBe(drawings.length);
    // Every day has two, the New Year's days too (owner, 2026-12-20).
    for (const [art] of HOME_ARTS) expect(homeHolidayArtCount(art), art).toBe(2);
  });

  // The three New Year drawings that read the year: the big numerals, the
  // counter and the clock (the clock tower shows none).
  const YEAR_DRAWINGS = [
    ["new_years_day", 0],
    ["new_years_eve", 0],
    ["new_years_eve", 1],
  ] as const;

  it("reads the year in New Year's drawings, each year as wide as any other", () => {
    for (const [art, drawing] of YEAR_DRAWINGS) {
      const at2027 = homeArtInner(art, drawing, false, undefined, 2027)!;
      expect(homeArtInner(art, drawing, false, undefined, 2028), art).not.toBe(at2027);
      // The frame is cut once for every year, so no year may reach past another.
      const frame = drawingBounds(at2027)!;
      for (const year of [2029, 2031, 2045, 2069, 2088, 2190, 2999]) {
        const b = drawingBounds(homeArtInner(art, drawing, false, undefined, year)!)!;
        const label = `${art}/${drawing} ${year}`;
        expect(b.x, label).toBeGreaterThanOrEqual(frame.x - 2.5);
        expect(b.y, label).toBeGreaterThanOrEqual(frame.y - 2.5);
        expect(b.x + b.width, label).toBeLessThanOrEqual(frame.x + frame.width + 2.5);
        expect(b.y + b.height, label).toBeLessThanOrEqual(frame.y + frame.height + 2.5);
      }
    }
  });

  it("rolls the counter from the year ending to the one beginning, every digit that changes", () => {
    // Each digit is a round-joined stroke; the housing's arrow is the same for any year.
    const digits = (year: number) =>
      homeArtInner("new_years_eve", 0, false, undefined, year)!.split('stroke-linejoin="round"')
        .length;
    // 2026 to 2027 rolls one digit, 2029 to 2030 two, 2999 to 3000 all four.
    expect(digits(2029) - digits(2026)).toBe(1);
    expect(digits(2999) - digits(2026)).toBe(3);
  });

  it("shows fireworks by day only on New Year's, everywhere else after dark", () => {
    // New Year's fireworks go off by day too (owner, 2026-12-20).
    const byDay = new Set<HolidayArt>(["new_years_day", "new_years_eve"]);
    for (const [art] of HOME_ARTS) {
      for (const pick of [0, 1]) {
        const day = homeHolidayArt(art, false, pick) ?? "";
        if (byDay.has(art)) expect(day, art).toContain("data-firework");
        else expect(day, art).not.toContain("data-firework");
      }
    }
    expect(homeHolidayArt("independence_day", true)).toContain("data-firework");
  });

  it("keeps butterflies out of the night", () => {
    // A butterfly's wings: the one shape no other drawing shares.
    const BUTTERFLY = "M0 0C-6-12-20-14-18-2";
    expect(homeHolidayArt("spring", false, 1)).toContain(BUTTERFLY);
    for (const [art] of HOME_ARTS) {
      for (const pick of [0, 1]) {
        expect(homeHolidayArt(art, true, pick) ?? "", art).not.toContain(BUTTERFLY);
      }
    }
    for (const [id] of DAYS) expect(calmHolidayArt(id, true) ?? "", id).not.toContain(BUTTERFLY);
  });

  it("cuts every drawing to its own edges, never through it", () => {
    const box = [
      HOME_ART_BOX.x,
      HOME_ART_BOX.y,
      HOME_ART_BOX.x + HOME_ART_BOX.width,
      HOME_ART_BOX.y + HOME_ART_BOX.height,
    ];
    const keys = new Set<string>();
    for (const [art] of HOME_ARTS) {
      for (const drawing of [0, 1]) {
        for (const night of [false, true]) {
          // Every phase of the moon a drawing can show.
          const reach = Array.from({ length: 60 }, (_, age) =>
            homeArtInner(art, drawing, night, age / 2),
          )
            .map((inner) => (inner ? drawingBounds(inner) : null))
            .filter((b) => b !== null)
            .reduce<number[] | null>(
              (all, b) => [
                Math.min(all?.[0] ?? Infinity, b.x),
                Math.min(all?.[1] ?? Infinity, b.y),
                Math.max(all?.[2] ?? -Infinity, b.x + b.width),
                Math.max(all?.[3] ?? -Infinity, b.y + b.height),
              ],
              null,
            );
          const key = homeArtCropKey(art, drawing, night);
          if (!reach) continue;
          keys.add(key);
          const crop = HOME_ART_CROPS[key];
          expect(crop, key).toBeDefined();
          const [x, y, w, h] = crop!;
          // What the drawing reaches inside Home's box, give or take a point.
          const want = [
            Math.max(box[0]!, reach[0]!),
            Math.max(box[1]!, reach[1]!),
            Math.min(box[2]!, reach[2]!),
            Math.min(box[3]!, reach[3]!),
          ];
          for (const [have, need, side] of [
            [x, want[0]!, "left"],
            [y, want[1]!, "top"],
            [x + w, want[2]!, "right"],
            [y + h, want[3]!, "bottom"],
          ] as const) {
            expect(Math.abs(have - need), `${key} ${side}`).toBeLessThanOrEqual(2.5);
          }
          expect(
            x <= want[0]! && y <= want[1]! && x + w >= want[2]! && y + h >= want[3]!,
            key,
          ).toBe(true);
        }
      }
    }
    expect(Object.keys(HOME_ART_CROPS).sort()).toEqual([...keys].sort());
  });

  it.each(
    HOME_ARTS.flatMap(([art, look]) =>
      [false, true].flatMap((night) => [0, 1].map((pick) => [art, look, night, pick] as const)),
    ),
  )(
    "%s stands out on its colors, light and dark (%s, night %s, drawing %s)",
    (art, look, night, pick) => {
      const shapes = shapesOf(homeHolidayArt(art, night, pick) ?? "");
      expect(shapes.length).toBeGreaterThan(3);
      for (const isDark of [false, true]) {
        const wash = homeWash(look, isDark);
        // The drawing sits beside the week, about 18% to 36% down the wash on
        // a phone, and fades as it rises with the page.
        const grounds = [100, 150, 200, 250, 300].map((y) =>
          colorAt(wash.colors, wash.locations, y / 844),
        );
        const low = worst(shapes, grounds);
        expect(
          low.ratio,
          `${isDark ? "dark" : "light"}: ${low.label} on ${low.ground}`,
        ).toBeGreaterThanOrEqual(BAR);
      }
    },
  );
});

const KINDS: PictureKind[] = ["holiday", "vacation", "off"];
const TIMES: PictureTime[] = ["dawn", "day", "evening", "night"];

/** Every sky a happy day off can show on a date, light and deepened for dark. */
function skiesOn(date: string, times: readonly PictureTime[] = TIMES): string[] {
  const season = seasonOf(date);
  const skies = new Set<string>();
  for (const kind of KINDS) {
    for (const time of times) {
      const { of } = picture(kind, season, time, 0);
      for (let deal = 0; deal < of; deal += 1) {
        const { top } = picture(kind, season, time, deal);
        if (typeof top === "string") continue;
        for (const isDark of [false, true]) {
          const sky = deepenTop(top, calmDark(isDark, time, top));
          // The drawings keep to y 340 to 470: just under the sentence, above the land.
          for (const y of [340, 380, 420, 470]) skies.add(colorAt(sky, SKY_STOPS, y / 844));
        }
      }
    }
  }
  return [...skies];
}

const CALM_DAYS = [...DAYS].filter(([id]) => calmHolidayArt(id));

describe("the calm page's holiday touches", () => {
  it("gives every holiday its own touch", () => {
    const drawings = CALM_DAYS.map(([id]) => calmHolidayArt(id));
    expect(new Set(drawings).size).toBe(drawings.length);
    expect(CALM_DAYS.map(([id]) => id)).not.toContain("leap_day");
  });

  it.each(CALM_DAYS)("%s stands out on every sky, at every hour", (id, { date }) => {
    const shapes = shapesOf(calmHolidayArt(id) ?? "");
    const low = worst(shapes, skiesOn(date));
    expect(low.ratio, `${low.label} on ${low.ground}`).toBeGreaterThanOrEqual(BAR);
  });

  it.each(CALM_DAYS)("%s at night stands out on every night sky", (id, { date }) => {
    const shapes = shapesOf(calmHolidayArt(id, true) ?? "");
    const low = worst(shapes, skiesOn(date, ["night"]));
    expect(low.ratio, `${low.label} on ${low.ground}`).toBeGreaterThanOrEqual(BAR);
  });

  it("keeps fireworks, the sleigh and the witch for night", () => {
    for (const [id] of CALM_DAYS) {
      expect(calmHolidayArt(id) ?? "", id).not.toContain("data-firework");
    }
    for (const id of ["independence_day", "new_years_eve"] as const) {
      expect(calmHolidayArt(id, true), id).toContain("data-firework");
    }
  });

  it("keeps things that fly by day out of the night sky", () => {
    // Kites, hot-air and party balloons, and butterflies are by day only.
    for (const id of ["st_patricks_day", "easter", "summer", "labor_day"] as const) {
      expect(calmHolidayArt(id), id).not.toBeNull();
      expect(calmHolidayArt(id, true), id).toBeNull();
    }
    // Cardinals roost at night; the snow keeps falling.
    expect(calmHolidayArt("christmas")).toContain("#C8202E");
    expect(calmHolidayArt("christmas", true)).not.toContain("#C8202E");
    expect(calmHolidayArt("christmas", true)).toContain("#4A6A8A");
  });

  it("lets no snow fall over a warm place", () => {
    for (const id of ["winter", "christmas", "christmas_eve"] as const) {
      expect(calmHolidayArt(id), id).toContain("#4A6A8A");
      expect(calmHolidayArt(id, false, true) ?? "", id).not.toContain("#4A6A8A");
    }
    expect(calmHolidayArt("christmas", false, true)).toContain("#C8202E");
  });

  it("leaves out a flake that would land on the sun or moon, and only that one", () => {
    const flakes = (art: string | null) => art?.match(/translate\(/g)?.length ?? 0;
    for (const id of ["christmas", "winter", "christmas_eve"] as const) {
      const all = calmHolidayArt(id, false)!;
      const spots = [...all.matchAll(/translate\((\d+) (\d+)\)[^>]*>(?=[^]*?#4A6A8A)/g)];
      const [, x, y] = spots.at(-1)!.map(Number);
      expect(flakes(calmHolidayArt(id, false, false, [x, y, 23])), id).toBe(flakes(all) - 1);
      expect(calmHolidayArt(id, false, false, [200, 100, 23]), id).toBe(all);
    }
  });
});
