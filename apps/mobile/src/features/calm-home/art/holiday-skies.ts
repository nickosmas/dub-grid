import type { HolidayArt, HolidayId } from "@dubgrid/domain";
import type { PictureTime } from "./scenery";
import { mix } from "./scenery";

/** A holiday the calm page draws a whole scene for; Leap Day keeps an ordinary picture. */
export type SceneHoliday = Exclude<HolidayId, "leap_day">;

type Sky = readonly [top: string, middle: string, low: string];

/** Each holiday's own colors as a sky one could really see, by day and after dark. */
const SKIES: Readonly<Record<SceneHoliday, readonly [day: Sky, night: Sky]>> = {
  christmas_eve: [
    ["#C4DAD6", "#EFDCD4", "#F7C3B4"],
    ["#0C2730", "#174844", "#4B7C69"],
  ],
  christmas: [
    ["#C9E0D6", "#F4E1D6", "#F4B8AC"],
    ["#1B1838", "#4C2142", "#A2464F"],
  ],
  new_years_eve: [
    ["#CFC8EE", "#EDD9EA", "#FBDFA8"],
    ["#1A1442", "#3F2674", "#9A5F92"],
  ],
  new_years_day: [
    ["#BFCDF2", "#F6D5DA", "#FFDB98"],
    ["#151A48", "#34337A", "#A87A86"],
  ],
  valentines_day: [
    ["#F3BFD2", "#FAD5DE", "#FFE6D6"],
    ["#2A1240", "#61245E", "#B8547F"],
  ],
  st_patricks_day: [
    ["#B5E2CC", "#D8F0D4", "#FAF1C0"],
    ["#0B2A30", "#134E45", "#4C9468"],
  ],
  spring: [
    ["#C6DAF8", "#F2D6E8", "#FDE6D4"],
    ["#1F1B4A", "#47357C", "#956CA6"],
  ],
  easter: [
    ["#D2C8F4", "#F2D6EA", "#FFF0BE"],
    ["#221C52", "#4B3D88", "#9A7FC0"],
  ],
  summer: [
    ["#86CCF4", "#C2E8F4", "#FFE5A6"],
    ["#131C4C", "#46306E", "#C86878"],
  ],
  independence_day: [
    ["#94BEF0", "#D3E3F9", "#FAD9D5"],
    ["#0D184A", "#1F2F7E", "#873A62"],
  ],
  labor_day: [
    ["#9FCFF1", "#E4E7E2", "#FFD798"],
    ["#16204E", "#4B3868", "#C67858"],
  ],
  fall: [
    ["#D3D6E6", "#F7D9B6", "#FABF78"],
    ["#251A3C", "#5C2F44", "#B4623C"],
  ],
  halloween: [
    ["#B7A2DA", "#ECB6A2", "#F89F4E"],
    ["#180E36", "#4A1F6C", "#C4562C"],
  ],
  thanksgiving: [
    ["#E4D3C6", "#F8D5A0", "#F4B066"],
    ["#2A1A30", "#623034", "#B2663A"],
  ],
  winter: [
    ["#B2D0F0", "#D8E8F8", "#EFE4F6"],
    ["#0E2250", "#234C8A", "#6A9ACB"],
  ],
};

export const SCENE_HOLIDAYS = Object.keys(SKIES) as SceneHoliday[];

/** Whose scene a day draws: from Dec 20 to 30 Christmas's; none for Leap Day. */
export function sceneHoliday(art: HolidayArt | null | undefined): SceneHoliday | null {
  if (art == null || art === "leap_day") return null;
  return art === "holidays" ? "christmas" : art;
}

/** What the first and last light add to a holiday's day colors. */
const LOW_SUN: Partial<Record<PictureTime, Sky>> = {
  dawn: ["#CBD6F3", "#EFDDE6", "#FDE9D6"],
  evening: ["#B9B4E2", "#EBC3CF", "#FBC08C"],
};
const LOW_SUN_BY = 0.4;

/** A holiday's sky, top to bottom, at an hour. */
export function holidaySky(holiday: SceneHoliday, time: PictureTime): Sky {
  const [day, night] = SKIES[holiday];
  if (time === "night") return night;
  const low = LOW_SUN[time];
  if (!low) return day;
  return [0, 1, 2].map((stop) => mix(day[stop]!, low[stop]!, LOW_SUN_BY)) as unknown as Sky;
}

/**
 * What the dark theme deepens a holiday's sky toward: its own colors after
 * dark, so Valentine's stays rose and Halloween violet and orange rather than
 * every day turning the same blue.
 */
export function holidayDark(holiday: SceneHoliday, time: PictureTime) {
  const night = SKIES[holiday][1];
  return time === "night"
    ? {
        deep: "#06070F",
        toward: ["#06070F", "#06070F", "#06070F"] as const,
        sky: [0.3, 0.3, 0.3] as const,
        dim: { color: night[0], opacity: 0.18 },
      }
    : {
        deep: night[0],
        toward: night,
        sky: [0.86, 0.74, 0.52] as const,
        dim: { color: night[0], opacity: 0.34 },
      };
}
