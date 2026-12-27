import type { HolidayLook } from "@dubgrid/domain";
import { toHex, toLab } from "./oklab";
import { colorPath, firstAsLight, steadyWash, type Wash } from "./steady-wash";
import { mobileHomeGlass } from "./tokens";

/**
 * Home's top on a day worth a word: each look's light and dark colors, the
 * page's own ground appended. A holiday's light colors hold a little longer
 * than the blue, so the caption under the hours reads at least as well.
 */
export const HOLIDAY_WASH: Record<HolidayLook, { light: string[]; dark: string[] }> = {
  newyear: {
    light: ["#3A2C8C", "#5644B0", "#B8AEE4", "#ECE8F8"],
    dark: ["#2A1F6E", "#1E1650", "#100C2A"],
  },
  valentine: {
    light: ["#B5214F", "#D04677", "#F3B5CA", "#FBE6EE"],
    dark: ["#7C1C42", "#591431", "#2A0A17"],
  },
  stpatrick: {
    light: ["#13703F", "#278F54", "#A9DDB9", "#E5F4EA"],
    dark: ["#0E5531", "#0A4024", "#052012"],
  },
  spring: {
    light: ["#6E48B8", "#8C68CF", "#D6C6F1", "#F0EAFA"],
    dark: ["#4A2F86", "#382366", "#1B1133"],
  },
  summer: {
    light: ["#B24A0C", "#D06A1C", "#F6C68D", "#FCEBD5"],
    dark: ["#7A330A", "#5A2608", "#2A1206"],
  },
  fourth: {
    light: ["#1C2A6E", "#33408F", "#E6A4AC", "#F8E6E8"],
    dark: ["#16215A", "#101843", "#0A0E26"],
  },
  labor: {
    light: ["#24594B", "#357566", "#B4D9CD", "#E7F3EF"],
    dark: ["#1A4237", "#133229", "#0A1A15"],
  },
  fall: {
    light: ["#9A3E18", "#BB5A26", "#F0C39C", "#FBEADB"],
    dark: ["#6A2A10", "#4E1F0C", "#251006"],
  },
  halloween: {
    light: ["#4A1C76", "#6E2A86", "#F0A35E", "#FCE6D2"],
    dark: ["#35145A", "#280F44", "#150822"],
  },
  thanksgiving: {
    light: ["#873610", "#AA501C", "#EFC08E", "#FBEBDA"],
    dark: ["#5E250B", "#461C08", "#220E05"],
  },
  winter: {
    light: ["#134E5E", "#22687A", "#A9D2DC", "#E6F2F5"],
    dark: ["#0E3A46", "#0A2B34", "#05161B"],
  },
  holidays: {
    light: ["#0E5A57", "#1C7770", "#A8D8CF", "#E6F3F0"],
    dark: ["#0B4442", "#083331", "#041918"],
  },
  christmas: {
    light: ["#14603E", "#1F7C50", "#B5DCC3", "#E8F4EC"],
    dark: ["#0F4A30", "#0B3824", "#051B11"],
  },
};

export type HomeWash = Wash;

/** Where the caption under the week's hours ends, and the lightest color white words read on. */
const CAPTION = 0.35;
export const UNDER_WHITE_WORDS = 0.17;
/** A light top that starts lighter than this starts deeper, for room to change above the caption. */
const DEEPEST = 0.47;

const washes = new Map<string, HomeWash>();

/** The colors behind Home's top, the blue or a holiday's look, at one steady pace down to the page. */
export function homeWash(look: HolidayLook | null | undefined, isDark: boolean): HomeWash {
  const key = `${look ?? ""}-${isDark}`;
  const known = washes.get(key);
  if (known) return known;
  const [top, ...rest] = homeWashKeys(look, isDark).colors;
  const [light, ...hue] = toLab(top!);
  const start = isDark || light <= DEEPEST ? top! : toHex([DEEPEST, ...hue]);
  const colorAt = colorPath([start, ...rest]);
  const caption = Math.min(CAPTION, firstAsLight(colorAt, UNDER_WHITE_WORDS));
  const wash = steadyWash(colorAt, [
    [0, 0],
    [CAPTION, caption],
    [1, 1],
  ]);
  washes.set(key, wash);
  return wash;
}

/** The five colors `homeWash` runs through. */
export function homeWashKeys(
  look: HolidayLook | null | undefined,
  isDark: boolean,
): { colors: readonly string[] } {
  const holiday = look ? HOLIDAY_WASH[look] : null;
  if (!holiday) return { colors: mobileHomeGlass[isDark ? "dark" : "light"].gradient };
  return {
    colors: isDark ? [...holiday.dark, "#08090D", "#000000"] : [...holiday.light, "#FFFFFF"],
  };
}
