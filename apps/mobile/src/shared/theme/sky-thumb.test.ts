import { describe, expect, it } from "vitest";
import { SCENE_HOLIDAYS, holidaySky } from "../../features/calm-home/art/holiday-skies";
import {
  hand,
  picture,
  type PictureKind,
  type PictureSeason,
  type PictureTime,
} from "../../features/calm-home/art/scenery";
import {
  calmDark,
  contrast,
  deepenTop,
  groundUnderSwitch,
  mixHex,
  overHex,
} from "../../features/calm-home/lib/scene";
import { HOLIDAY_WASH, homeWash } from "./home-wash";
import { toLab } from "./oklab";
import { skyThumb } from "./sky-thumb";
import { mobileHomeGlass } from "./tokens";

const KINDS: PictureKind[] = [
  "vacation",
  "off",
  "holiday",
  "pto",
  "sick",
  "leave",
  "bereave",
  "other",
];
const SEASONS: PictureSeason[] = ["spring", "summer", "fall", "winter"];
const TIMES: PictureTime[] = ["dawn", "day", "evening", "night"];

/** Every sky and wall the calm page can put behind the switch in the dark theme. */
const calmGrounds = new Set([
  ...KINDS.flatMap((kind) =>
    SEASONS.flatMap((season) =>
      TIMES.flatMap((time) =>
        hand(kind, season, time).map((_, deal) => {
          const { top } = picture(kind, season, time, deal);
          const dark = calmDark(true, time, top);
          return groundUnderSwitch(deepenTop(top, dark), dark);
        }),
      ),
    ),
  ),
  ...SCENE_HOLIDAYS.flatMap((holiday) =>
    TIMES.map((time) => {
      const top = holidaySky(holiday, time);
      const dark = calmDark(true, time, top, holiday);
      return groundUnderSwitch(deepenTop(top, dark), dark);
    }),
  ),
]);

const washes = [null, ...(Object.keys(HOLIDAY_WASH) as (keyof typeof HOLIDAY_WASH)[])].map((look) =>
  homeWash(look, true),
);

const hueApart = (from: string, to: string) => {
  const [a, b] = [from, to].map((hex) => {
    const [, x, y] = toLab(hex);
    return Math.atan2(y, x);
  });
  const apart = Math.abs(a - b);
  return Math.min(apart, 2 * Math.PI - apart);
};
const chroma = (hex: string) => Math.hypot(toLab(hex)[1], toLab(hex)[2]);

// Long lists of pictures, which a loaded pre-push run can take past the default limit.
describe("skyThumb", { timeout: 120_000 }, () => {
  it("is solid and holds its white label to AA on every sky", () => {
    for (const sky of [...washes.map((wash) => wash.colors[0]), ...calmGrounds]) {
      const thumb = skyThumb(sky);
      expect(thumb, sky).toMatch(/^#[0-9A-F]{6}$/);
      expect(contrast("#FFFFFF", thumb), sky).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the sky's own hue", () => {
    for (const sky of [...washes.map((wash) => wash.colors[0]), ...calmGrounds]) {
      // A near-gray wall has no hue to keep.
      if (chroma(sky) < 0.02) continue;
      expect(hueApart(sky, skyThumb(sky)), sky).toBeLessThan(0.12);
    }
  });

  it("stands out from every wash where the switch sits", () => {
    for (const { colors } of washes) {
      for (const ground of [colors[1], mixHex(colors[1], colors[2], 0.4), colors[2]]) {
        expect(contrast(skyThumb(colors[0]), ground), ground).toBeGreaterThanOrEqual(1.4);
      }
    }
  });

  it("stands out from the veiled track over every calm picture and wash top", () => {
    for (const ground of [...washes.map((wash) => wash.colors[0]), ...calmGrounds]) {
      const track = overHex(mobileHomeGlass.dark.veil, ground);
      expect(contrast(skyThumb(ground), track), ground).toBeGreaterThanOrEqual(1.4);
    }
  });
});
