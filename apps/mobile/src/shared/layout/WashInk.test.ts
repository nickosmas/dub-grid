import { describe, expect, it } from "vitest";
import { mobileHomeGlass } from "../theme/tokens";
import { HOLIDAY_WASH, homeWash } from "../theme/home-wash";
import { MESSAGE_INK_MAX_LUMINANCE, washTurn } from "./WashInk";

describe("washTurn", () => {
  it("never turns on a gradient that stays dark", () => {
    expect(washTurn(["#000000", "#1E3A9E"], [0, 1])).toBe(1);
  });

  it("turns at once on a gradient that starts light", () => {
    expect(washTurn(["#FFFFFF", "#000000"], [0, 1])).toBe(0);
  });

  it("turns on Home's light wash only once it is pale", () => {
    const locations = mobileHomeGlass.light.gradientLocations;
    const turn = washTurn(mobileHomeGlass.light.gradient, locations);
    // Past the light blue stop and before the near-white one.
    expect(turn).toBeGreaterThan(locations[2]);
    expect(turn).toBeLessThan(locations[3]);
  });

  it("turns an empty state's words dark while white still reads at 3:1, on every look", () => {
    expect(1.05 / (MESSAGE_INK_MAX_LUMINANCE + 0.05)).toBeGreaterThanOrEqual(3);
    for (const look of [null, ...(Object.keys(HOLIDAY_WASH) as (keyof typeof HOLIDAY_WASH)[])]) {
      const { colors, locations } = homeWash(look, false);
      expect(washTurn(colors, locations, MESSAGE_INK_MAX_LUMINANCE)).toBeLessThan(
        washTurn(colors, locations),
      );
    }
  });
});
