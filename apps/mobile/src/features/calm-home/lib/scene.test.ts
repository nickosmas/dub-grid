import { describe, expect, it } from "vitest";
import {
  mixHex,
  sceneFor,
  sceneInk,
  scenePalette,
  sunOpacity,
  sunPosition,
  type CalmScene,
} from "./scene";
import { dayOfYear, placeForTimeZone, sunAt, type TimeOfDay } from "./sun";

const TIMES: TimeOfDay[] = ["dawn", "day", "evening", "night"];
const SCENES: CalmScene[] = ["hills", "sun", "sea", "balloons", "clouds", "mist", "lake", "peaks"];

describe("sceneFor", () => {
  it("keeps the sun, the sea and balloons for headlines that say Enjoy", () => {
    expect(sceneFor({ headline: "Enjoy your vacation!", reading: "vacation" })).toBe("sea");
    expect(sceneFor({ headline: "Enjoy your holiday!", reading: "holiday" })).toBe("balloons");
    expect(sceneFor({ headline: "Enjoy your day off!", reading: "off" })).toBe("sun");
    expect(sceneFor({ headline: "You're off today", reading: "vacation" })).toBe("hills");
    expect(sceneFor({ headline: "Take the time you need", reading: "bereavement" })).toBe("lake");
    expect(sceneFor({ headline: "No shift today", reading: "unknown" })).toBe("hills");
  });
});

describe("sunPosition", () => {
  const place = placeForTimeZone("America/Los_Angeles", -8);
  const at = (hour: number, scene: CalmScene = "sun") =>
    sunPosition(scene, sunAt(place, dayOfYear("2026-12-10"), hour, -8));

  it("rises on the right and sets on the left", () => {
    expect(at(7.5).x).toBeGreaterThan(300);
    expect(at(16.4).x).toBeLessThan(90);
    expect(at(12).x).toBeGreaterThan(150);
    expect(at(12).x).toBeLessThan(240);
  });

  it("is mirrored over the sea, which is drawn mirrored", () => {
    expect(at(7.5, "sea").x).toBeLessThan(90);
  });

  it("keeps low early, then climbs to the top at noon", () => {
    expect(at(8).y).toBeGreaterThan(500);
    expect(at(10).y).toBeLessThan(at(9).y);
    expect(at(11.9).y).toBeLessThan(150);
    expect(at(15.5).y).toBeGreaterThan(at(13).y);
  });
});

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

describe("the words over each sky", () => {
  it.each([false, true])("clear AA over a midday sun behind them, dark %s", (isDark) => {
    const { sky, sun } = scenePalette("sun", "day", isDark);
    const ink = sceneInk("day", isDark);
    const ground = mixHex(sky[0], sun, sunOpacity(120, isDark));
    expect(contrast(ink.primary, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ink.secondary, ground)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(
    SCENES.flatMap((scene) =>
      TIMES.flatMap((time) => [false, true].map((isDark) => ({ scene, time, isDark }))),
    ),
  )("clear AA: $scene, $time, dark $isDark", ({ scene, time, isDark }) => {
    const { sky } = scenePalette(scene, time, isDark);
    const ink = sceneInk(time, isDark);
    // Text ends well above the lowest stop, at about two fifths of the way to it.
    const lowest = mixHex(sky[1], sky[2], 0.3);
    for (const ground of [sky[0], sky[1], lowest]) {
      expect(contrast(ink.primary, ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink.secondary, ground)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
