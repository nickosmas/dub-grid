import { describe, expect, it } from "vitest";
import { HOLIDAY_WASH, homeWash } from "../theme/home-wash";
import { dayPageColorAt } from "../theme/day-page";
import { mobileHomeGlass } from "../theme/tokens";
import { TURN_LUMINANCE, washTurn } from "./WashInk";

const looks = [null, ...(Object.keys(HOLIDAY_WASH) as (keyof typeof HOLIDAY_WASH)[])];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const over = (ink: string, alpha: number, ground: string) =>
  `#${rgb(ink)
    .map((v, i) => Math.round((v * alpha + rgb(ground)[i]! * (1 - alpha)) * 255))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;

describe("washTurn", () => {
  it("never turns on a gradient that stays dark", () => {
    expect(washTurn(["#000000", "#1E3A9E"], [0, 1])).toBe(1);
  });

  it("turns at once on a gradient that starts light", () => {
    expect(washTurn(["#FFFFFF", "#000000"], [0, 1])).toBe(0);
  });

  it("reads every heading wherever it stands, on every look", () => {
    for (const look of looks) {
      const wash = homeWash(look, false);
      const turn = washTurn(wash.colors, wash.locations);
      expect(turn, `${look}`).toBeGreaterThan(0.35);
      for (let at = 0; at <= 1; at += 0.01) {
        const ground = dayPageColorAt(wash, at);
        // Bold type clears 3:1 in white, and near-black waits for a ground light enough.
        const [ink, needs] =
          at > turn ? [mobileHomeGlass.inkOnPale, 6.5] : [mobileHomeGlass.text, 2.95];
        expect(ratio(ink, ground), `${look} at ${at.toFixed(2)}`).toBeGreaterThanOrEqual(needs);
      }
    }
  });

  it("keeps the open iPhone Duo's Working with you white where it rests, on every look", () => {
    for (const look of looks) {
      const wash = homeWash(look, false);
      expect(washTurn(wash.colors, wash.locations), `${look}`).toBeGreaterThan(0.48);
      expect(ratio("#FFFFFF", dayPageColorAt(wash, 0.43)), `${look}`).toBeGreaterThanOrEqual(3.7);
    }
  });

  it("reads a switch's white labels at AA on its own track until it turns", () => {
    for (const look of looks) {
      const wash = homeWash(look, false);
      const turn = washTurn(wash.colors, wash.locations, TURN_LUMINANCE.control);
      const ground = over("#000000", 0.28, dayPageColorAt(wash, turn));
      expect(ratio("#FFFFFF", ground), `${look}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
