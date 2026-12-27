import { describe, expect, it } from "vitest";
import { contrast } from "../../features/calm-home/lib/scene";
import { homeDayColors } from "./home-colors";
import { HOLIDAY_WASH } from "./home-wash";
import { raisedOf } from "./raised-colors";
import { darkMobileColors, mobileColors, raisedDarkMobileColors } from "./tokens";

const LOOKS = Object.keys(HOLIDAY_WASH) as (keyof typeof HOLIDAY_WASH)[];

describe("homeDayColors", () => {
  it("is the app's own theme on an ordinary day", () => {
    expect(homeDayColors(null, false)).toBe(mobileColors);
    expect(homeDayColors(null, true)).toBe(darkMobileColors);
    expect(raisedOf(homeDayColors(null, true))).toBe(raisedDarkMobileColors);
  });

  it("reads to AA on every holiday, on the page and in a sheet", () => {
    for (const look of LOOKS) {
      for (const isDark of [false, true]) {
        const colors = homeDayColors(look, isDark);
        for (const set of [colors, raisedOf(colors)]) {
          const day = `${look} ${isDark}`;
          expect(contrast(set.textInverse, set.buttonPrimaryBg), day).toBeGreaterThanOrEqual(4.5);
          expect(
            contrast(set.switchLabel, isDark ? set.brand : "#FFFFFF"),
            day,
          ).toBeGreaterThanOrEqual(4.5);
          expect(contrast(set.brandLight, set.surface), day).toBeGreaterThanOrEqual(3);
          expect(contrast(set.brandText, set.surface), day).toBeGreaterThanOrEqual(4.5);
          expect(contrast(set.brandText, set.brandSoft), day).toBeGreaterThanOrEqual(4.5);
          expect(contrast(set.brandSoft, set.surface), day).toBeGreaterThanOrEqual(
            isDark ? 1.2 : 1.1,
          );
        }
      }
    }
  });

  it("changes nothing that carries a meaning", () => {
    const { dangerText, successText, warningText, todayText } = homeDayColors("christmas", false);
    expect({ dangerText, successText, warningText, todayText }).toEqual({
      dangerText: mobileColors.dangerText,
      successText: mobileColors.successText,
      warningText: mobileColors.warningText,
      todayText: mobileColors.todayText,
    });
  });
});
