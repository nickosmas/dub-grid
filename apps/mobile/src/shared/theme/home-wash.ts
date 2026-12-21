import type { HolidayLook } from "@dubgrid/domain";
import { mobileHomeGlass, mobileSoftGradientStops } from "./tokens";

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

const HOLIDAY_LIGHT_LOCATIONS = [0, 0.32, 0.52, 0.64, 1];

export type HomeWash = { colors: readonly string[]; locations: readonly number[] };

/**
 * The soft halo behind signing in and the first run: the brand's, or on a day
 * worth a word that day's own hue, as Home's top wears it (owner, 2026-12-20).
 * It keeps the brand halo's shape and fades to nothing, so the page's words
 * read as they always do (`home-wash.test.ts`).
 */
export function auroraStops(
  look: HolidayLook | null | undefined,
  isDark: boolean,
): readonly [string, string, string] {
  if (!look) return mobileSoftGradientStops("aurora", isDark);
  const [first, second] = HOLIDAY_WASH[look].light;
  const [top, middle] = isDark ? [0.56, 0.14] : [0.3, 0.12];
  return [rgba(isDark ? first! : second!, top), rgba(second!, middle), rgba(second!, 0)];
}

/**
 * How much of the halo is laid over itself while a sheet's shade is on the
 * page. The shade is an even black, but it takes a pale halo's color with its
 * light, so the page turned gray rather than dark (owner, 2026-12-21).
 */
export const SHADED_HALO_OPACITY = 0.55;

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
}

/** The colors behind Home's top: the blue, or a holiday's look. */
export function homeWash(look: HolidayLook | null | undefined, isDark: boolean): HomeWash {
  const base = mobileHomeGlass[isDark ? "dark" : "light"];
  const holiday = look ? HOLIDAY_WASH[look] : null;
  if (!holiday) return { colors: base.gradient, locations: base.gradientLocations };
  return isDark
    ? { colors: [...holiday.dark, "#08090D", "#000000"], locations: base.gradientLocations }
    : { colors: [...holiday.light, "#FFFFFF"], locations: HOLIDAY_LIGHT_LOCATIONS };
}
