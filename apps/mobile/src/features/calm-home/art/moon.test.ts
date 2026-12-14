import { describe, expect, it } from "vitest";
import { homeHolidayArt } from "../../dashboard/art/holiday-art";
import { FULL, SYNODIC, moonAge, moonLit, moonPath, moonShows } from "./moon";
import { picture } from "./scenery";

const at = (iso: string) => moonAge(new Date(iso));
// How far an age is from new (0) or full, wrapping round the month.
const off = (age: number, target: number) => {
  const d = Math.abs(age - target) % SYNODIC;
  return Math.min(d, SYNODIC - d);
};
// The side the outer edge of the lit part runs round: its first arc's sweep.
const litSide = (path: string) => (/^M0 -\d+A\d+ \d+ 0 0 1/.test(path) ? "right" : "left");
const MOON = /M0 -23A23 23 0 0 [01] 0 23A/;

describe("the moon", () => {
  it("is new on the days of solar eclipses", () => {
    for (const iso of ["2024-04-08T18:21:00Z", "2026-08-12T17:46:00Z", "2027-08-02T10:07:00Z"]) {
      expect(off(at(iso), 0)).toBeLessThan(1);
      expect(moonShows(at(iso))).toBe(false);
    }
  });

  it("is full on the nights of lunar eclipses and Christmas Eve 2026", () => {
    for (const iso of ["2025-03-14T06:58:00Z", "2026-03-03T11:33:00Z", "2026-12-24T01:28:00Z"]) {
      expect(off(at(iso), FULL)).toBeLessThan(1);
      expect(moonLit(at(iso))).toBeGreaterThan(0.97);
    }
  });

  it("shows from about a day after new to a day before the next", () => {
    expect(moonShows(0.5)).toBe(false);
    expect(moonShows(1.5)).toBe(true);
    expect(moonShows(SYNODIC - 0.5)).toBe(false);
  });

  it("is lit on the right while it waxes and on the left as it wanes", () => {
    for (const age of [3, 7.4, 11]) expect(litSide(moonPath(age, 23))).toBe("right");
    for (const age of [18, 22.1, 26]) expect(litSide(moonPath(age, 23))).toBe("left");
  });

  it("bulges its terminator toward the lit side as a crescent and away past a half", () => {
    // A waxing crescent's terminator runs back up through the right, a gibbous one's through the left.
    expect(moonPath(3, 23)).toMatch(/A[\d.]+ 23 0 0 0 0 -23Z$/);
    expect(moonPath(11, 23)).toMatch(/A[\d.]+ 23 0 0 1 0 -23Z$/);
    // Full, both halves are whole arcs: one disc.
    expect(moonPath(FULL, 23)).toMatch(/^M0 -23A23 23 0 0 [01] 0 23A23 23 0 0 [01] 0 -23Z$/);
  });

  it("draws the night's moon in the calm pictures, and none near new", () => {
    for (let deal = 0; deal < 12; deal++) {
      expect(picture("off", "summer", "night", deal, false, 0.3).svg).not.toMatch(MOON);
      const full = picture("off", "summer", "night", deal, false, FULL).svg;
      const waxing = picture("off", "summer", "night", deal, false, 4).svg;
      if (MOON.test(full)) expect(waxing).toContain(moonPath(4, 23));
    }
  });

  it("puts the sleigh across a moon nearly full, and the cottage on other Christmas Eves", () => {
    const sleigh = "#1E2A4A";
    expect(homeHolidayArt("christmas_eve", true, 0, FULL)).toContain(sleigh);
    for (const age of [0.2, 4, 22])
      for (const pick of [0, 1])
        expect(homeHolidayArt("christmas_eve", true, pick, age)).not.toContain(sleigh);
  });

  it("leaves the moon out of holiday nights near new", () => {
    for (const art of ["summer", "halloween"] as const)
      for (const pick of [0, 1])
        expect(homeHolidayArt(art, true, pick, 0.4)).not.toMatch(/<path transform="translate/);
  });
});
