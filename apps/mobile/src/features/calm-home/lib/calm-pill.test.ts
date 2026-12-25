import { describe, expect, it } from "vitest";
import { SCENE_HOLIDAYS } from "../art/holiday-skies";
import { picture, type PictureKind, type PictureSeason, type PictureTime } from "../art/scenery";
import { footGround } from "./foot";
import { calmHolidayPicture, calmPicture } from "./picture";
import { CALM_BUTTON, calmDark, calmPillTone, contrast, deepenMarkup, overHex } from "./scene";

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

/** The ground at the foot of each picture a day can deal, in each theme. */
function everyFoot() {
  const feet = new Map<string, { ground: string[]; isDark: boolean }>();
  for (const season of SEASONS) {
    for (const time of TIMES) {
      for (const kind of KINDS) {
        const { of } = picture(kind, season, time, 0);
        for (let deal = 0; deal < of; deal += 1) {
          const drawn = calmPicture(kind, season, time, deal);
          for (const isDark of [false, true]) {
            const key = `${drawn.name}, ${time}${isDark ? ", dark" : ""}`;
            if (feet.has(key)) continue;
            const dark = calmDark(isDark, time, drawn.top);
            const ground = footGround(deepenMarkup(drawn.markup, drawn.top, dark), dark);
            feet.set(key, { ground, isDark });
          }
        }
      }
    }
  }
  for (const holiday of SCENE_HOLIDAYS) {
    for (const time of TIMES) {
      const drawn = calmHolidayPicture(holiday, time);
      for (const isDark of [false, true]) {
        const dark = calmDark(isDark, time, drawn.top, holiday);
        const ground = footGround(deepenMarkup(drawn.markup, drawn.top, dark), dark);
        feet.set(`${holiday}, ${time}${isDark ? ", dark" : ""}`, { ground, isDark });
      }
    }
  }
  return feet;
}

const alpha = (rgba: string) => Number(rgba.match(/[\d.]+/g)![3]);

describe("the calm pill reads on every picture's foot", () => {
  it(
    "keeps its words AA over its frost, see-through, at every scene, hour and theme",
    {
      timeout: 300_000,
    },
    () => {
      const low: string[] = [];
      for (const [name, { ground, isDark }] of everyFoot()) {
        const tone = calmPillTone(ground, isDark);
        if (isDark && !tone.isLight) low.push(`${name}: dark words in the dark theme`);
        expect(alpha(tone.fill)).toBeLessThan(0.7);
        for (const color of ground) {
          const under = overHex(tone.fill, color);
          for (const ink of [tone.primary, tone.secondary]) {
            const ratio = contrast(ink, under);
            if (ratio < 4.5) low.push(`${name}: ${ink} on ${under} reads ${ratio.toFixed(2)}`);
          }
        }
      }
      expect(low).toEqual([]);
    },
  );

  it("wears the round buttons' own frost where it reads", () => {
    expect(calmPillTone(["#172142"], false)).toMatchObject({
      isLight: true,
      fill: CALM_BUTTON.onDeep.fill,
      edge: CALM_BUTTON.onDeep.edge,
    });
    expect(calmPillTone(["#F4F6FB"], false)).toMatchObject({
      isLight: false,
      glassTint: undefined,
      fill: CALM_BUTTON.onPale.fill,
      edge: CALM_BUTTON.onPale.edge,
    });
  });

  it("holds its words up with a stronger veil over a ground the frost can't", () => {
    const tone = calmPillTone(["#D1C3AA"], true);
    expect(tone.isLight).toBe(true);
    expect(tone.fill).not.toBe(CALM_BUTTON.onDeep.fill);
    // Liquid Glass wears it too, or its words fall to 2.8:1 there.
    expect(tone.glassTint).toBe(tone.fill);
    expect(contrast(tone.primary, overHex(tone.fill, "#D1C3AA"))).toBeGreaterThanOrEqual(4.5);
  });
});
