import { describe, expect, it } from "vitest";
import { calmDark, deepenMarkup } from "../lib/scene";
import { SCENE_TOP, holidayPicture } from "./holiday-scenes";
import { SCENE_HOLIDAYS, sceneHoliday, type SceneHoliday } from "./holiday-skies";
import { SYNODIC } from "./moon";
import type { PictureTime } from "./scenery";
import { SUPPORT_BAR, drawingBounds, lowEdges, ringedShapes } from "./shape-contrast";

const TIMES: PictureTime[] = ["dawn", "day", "evening", "night"];
const EVERY = SCENE_HOLIDAYS.flatMap((holiday) => TIMES.map((time) => ({ holiday, time })));

/** The scene without its sky's gradient, stars and sun. */
const sceneOf = (holiday: SceneHoliday, time: PictureTime, options = {}) => {
  const { svg } = holidayPicture(holiday, time, options);
  return svg.slice(svg.indexOf('<g data-scene=""'));
};
const count = (svg: string, piece: string) => svg.split(piece).length - 1;

describe("sceneHoliday", () => {
  it("gives late December Christmas's scene, and Leap Day none", () => {
    expect(sceneHoliday("holidays")).toBe("christmas");
    expect(sceneHoliday("leap_day")).toBeNull();
    expect(sceneHoliday(null)).toBeNull();
    expect(sceneHoliday("fall")).toBe("fall");
  });
});

describe("a holiday's calm scene", { timeout: 120_000 }, () => {
  it.each(EVERY)("$holiday at $time stands under the words", ({ holiday, time }) => {
    const whole = drawingBounds(`<svg>${sceneOf(holiday, time)}</svg>`)!;
    expect(whole.y).toBeGreaterThanOrEqual(SCENE_TOP);
    const small = drawingBounds(`<svg>${sceneOf(holiday, time, { skyFloor: 500 })}</svg>`)!;
    expect(small.y).toBeGreaterThanOrEqual(500);
  });

  it.each(EVERY)("$holiday at $time: what holds things up stands out", ({ holiday, time }) => {
    const low: string[] = [];
    const { svg, top } = holidayPicture(holiday, time);
    for (const isDark of [false, true]) {
      const dark = calmDark(isDark, time, top, holiday);
      const edges = lowEdges(`<svg>${deepenMarkup(svg, top, dark)}</svg>`, SUPPORT_BAR, {
        scale: 0.25,
        overlays: dark ? [dark.dim] : [],
      }).filter((edge) => edge.support && edge.solid && edge.pixels >= 4);
      for (const edge of edges)
        low.push(`${isDark ? "dark" : "light"}: ${edge.ratio}:1, ${edge.shape} on ${edge.behind}`);
    }
    expect(low).toEqual([]);
  });

  it("rings nothing that stands on the ground", () => {
    for (const { holiday, time } of EVERY) {
      expect(ringedShapes(sceneOf(holiday, time)), `${holiday} ${time}`).toEqual([]);
    }
  });

  it("draws each one-of-a-kind thing once on a wide page, with one sun or moon", () => {
    for (const { holiday, time } of EVERY) {
      const phone = holidayPicture(holiday, time).svg;
      const wide = holidayPicture(holiday, time, { wide: true, skyFloor: 448 }).svg;
      expect(count(wide, "data-stands"), holiday).toBe(count(phone, "data-stands"));
      expect(count(wide, "radialGradient id="), holiday).toBe(count(phone, "radialGradient id="));
    }
  });

  it("lets nothing fall behind the words, on the left of a wide page", () => {
    for (const { holiday, time } of EVERY) {
      const wide = sceneOf(holiday, time, { wide: true });
      const falling = [
        ...wide.matchAll(/<circle cx="(-[\d.]+)" cy="([\d.]+)" r="[123](?:\.\d+)?"/g),
        ...wide.matchAll(/<rect x="(-[\d.]+)" y="([\d.]+)" width="9" height="5"/g),
      ].filter(([, , y]) => Number(y) > 300 && Number(y) < 420);
      expect(
        falling.map(([shape]) => shape),
        `${holiday} ${time}`,
      ).toEqual([]);
    }
  });

  it("shows the night's own moon, and Santa's sleigh only when it is nearly full", () => {
    const eve = (moonAge: number) => holidayPicture("christmas_eve", "night", { moonAge }).svg;
    expect(eve(SYNODIC / 2)).toContain("data-flying");
    expect(eve(4)).not.toContain("data-flying");
    expect(eve(4)).not.toBe(eve(20));
    expect(holidayPicture("halloween", "night", { moonAge: 0 }).disc).toBeUndefined();
  });

  it("keeps ghosts, fireworks and the sleigh for night", () => {
    for (const { holiday, time } of EVERY) {
      if (time === "night") continue;
      const drawn = sceneOf(holiday, time);
      expect(drawn, holiday).not.toContain("data-firework");
      expect(drawn, holiday).not.toContain("#EEF0FF");
    }
    expect(sceneOf("christmas_eve", "day")).not.toContain("data-flying");
  });

  it("shows New Year's the year it is given", () => {
    for (const holiday of ["new_years_eve", "new_years_day"] as const)
      expect(sceneOf(holiday, "day", { year: 2027 })).not.toBe(
        sceneOf(holiday, "day", { year: 2028 }),
      );
  });
});
