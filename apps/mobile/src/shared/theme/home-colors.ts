import type { HolidayLook } from "@dubgrid/domain";
import { homeWash } from "./home-wash";
import { toHex, toLab } from "./oklab";
import { raisedOf, setRaised } from "./raised-colors";
import { skyThumb } from "./sky-thumb";
import { darkMobileColors, mobileColors, type MobileColors } from "./tokens";

const known = new Map<string, MobileColors>();

/** The color's own hue at a lightness of its own, its strength scaled. */
function at(hex: string, lightness: number, strength = 1): string {
  const [, a, b] = toLab(hex);
  return toHex([lightness, a * strength, b * strength]);
}

/**
 * The app's colors on Home on a holiday: its buttons and links in the day's
 * color, like the top above them. Everything that means something keeps its
 * own color, and any other day this is the app's theme untouched.
 */
export function homeDayColors(look: HolidayLook | null | undefined, isDark: boolean): MobileColors {
  const base = isDark ? darkMobileColors : mobileColors;
  if (!look) return base;
  const key = `${look}-${isDark}`;
  const made = known.get(key);
  if (made) return made;
  const top = homeWash(look, isDark).colors[0]!;
  const fill = isDark ? skyThumb(top) : top;
  const text = isDark ? at(fill, 0.8) : at(top, 0.4);
  const accents = {
    brand: fill,
    brandText: text,
    brandSoft: isDark ? at(fill, 0.3, 0.6) : at(top, 0.93, 0.25),
    buttonPrimaryBg: fill,
    brandLight: isDark ? text : at(top, 0.6, 1.2),
    switchLabel: isDark ? base.switchLabel : text,
  };
  const colors = { ...base, ...accents };
  if (isDark) {
    setRaised(colors, {
      ...raisedOf(base),
      ...accents,
      brandSoft: at(fill, 0.38, 0.6),
    });
  }
  known.set(key, colors);
  return colors;
}
