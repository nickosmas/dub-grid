import { describe, expect, it } from "vitest";
import { mobileHomeGlass } from "../theme/tokens";
import { washTurn } from "./WashInk";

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

  it("finds the deep blue above where text turns", () => {
    const { gradient, gradientLocations } = mobileHomeGlass.light;
    expect(washTurn(gradient, gradientLocations, 0.25)).toBeLessThan(
      washTurn(gradient, gradientLocations),
    );
  });
});
