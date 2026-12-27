import { darkMobileColors, raisedDarkMobileColors, type MobileColors } from "./tokens";

const raised = new WeakMap<MobileColors, MobileColors>([
  [darkMobileColors, raisedDarkMobileColors],
]);

/** Names the colors a set takes beneath a sheet in the dark theme. */
export function setRaised(colors: MobileColors, beneathSheet: MobileColors): void {
  raised.set(colors, beneathSheet);
}

/** A set's colors beneath a sheet; a scope that names none (the calm week's glass) keeps its own. */
export function raisedOf(colors: MobileColors): MobileColors {
  return raised.get(colors) ?? colors;
}
