import { createContext, useContext } from "react";
import { homeWash } from "../theme/home-wash";
import { skyThumb } from "../theme/sky-thumb";
import type { HolidayLook } from "@dubgrid/domain";

const GlassSkyContext = createContext<string | null>(null);

/**
 * The tint of Liquid Glass inside, from `glassTint`. Left to itself the glass
 * turned gray, white or green over one and the same sky, by whatever iOS made
 * of what lay behind it (owner, 2026-12-26).
 */
export const GlassSkyProvider = GlassSkyContext.Provider;

export function useGlassTint(): string | null {
  return useContext(GlassSkyContext);
}

/**
 * The color a glass control takes from Home's top, under white symbols: the hue
 * of My schedule | Team's thumb, and in the light theme the top's own strength,
 * since a weaker blue looked gray on the everyday one.
 */
export function washGlassTint(look: HolidayLook | null | undefined, isDark: boolean): string {
  const top = homeWash(look, isDark).colors[0]!;
  return isDark ? skyThumb(top) : skyThumb(top, Infinity);
}

/**
 * The same over a calm page's picture. A pale one has dark symbols, and clear
 * glass already shows it.
 */
export function calmGlassTint(sky: {
  switchGround: string;
  ink: { isLight: boolean };
}): string | null {
  return sky.ink.isLight ? skyThumb(sky.switchGround) : null;
}
