import { describe, expect, it } from "vitest";
import { dayOfYear, placeForTimeZone, sunAt, timeOfDay, utcOffsetHours } from "./sun";

const LA = placeForTimeZone("America/Los_Angeles", -8);
const december = (hour: number) => sunAt(LA, dayOfYear("2026-12-10"), hour, -8);

describe("sunAt", () => {
  it("rises, stands highest around noon and sets", () => {
    expect(december(5).elevation).toBeLessThan(0);
    expect(december(8).elevation).toBeGreaterThan(0);
    expect(december(12).elevation).toBeGreaterThan(december(9).elevation);
    expect(december(12).elevation).toBeCloseTo(december(12).noonElevation, 0);
    expect(december(18).elevation).toBeLessThan(0);
  });

  it("crosses from where it rises to where it sets", () => {
    expect(december(7.2).bearing).toBeLessThan(0.1);
    expect(december(12).bearing).toBeCloseTo(0.5, 1);
    expect(december(16.6).bearing).toBeGreaterThan(0.9);
  });

  it("stands higher in June than in December", () => {
    const june = sunAt(LA, dayOfYear("2026-06-21"), 13, -7);
    expect(june.elevation).toBeGreaterThan(december(12).elevation + 30);
  });

  it("stays finite where the sun doesn't set", () => {
    const sun = sunAt({ latitude: 70, longitude: -150 }, dayOfYear("2026-06-21"), 23, -8);
    expect(Object.values(sun).every(Number.isFinite)).toBe(true);
  });
});

describe("timeOfDay", () => {
  it("names the sky by the sun's height and which way it's going", () => {
    expect(timeOfDay(december(3))).toBe("night");
    expect(timeOfDay(december(7))).toBe("dawn");
    expect(timeOfDay(december(12))).toBe("day");
    expect(timeOfDay(december(16.8))).toBe("evening");
    expect(timeOfDay(december(21))).toBe("night");
  });
});

describe("placeForTimeZone", () => {
  it("places an unlisted zone by its offset", () => {
    expect(placeForTimeZone("Europe/Athens", 2).longitude).toBe(30);
    expect(placeForTimeZone(null, -5).longitude).toBe(-75);
  });
});

describe("utcOffsetHours", () => {
  it("reads the offset from the wall clock", () => {
    const now = new Date("2026-12-10T18:30:00Z");
    expect(utcOffsetHours(now, "2026-12-10", 10.5)).toBe(-8);
    expect(utcOffsetHours(new Date("2026-12-11T02:00:00Z"), "2026-12-10", 18)).toBe(-8);
  });
});
