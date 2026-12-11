import { describe, expect, it } from "vitest";
import { hand, picture, type PictureSeason, type PictureTime } from "../art/scenery";
import {
  calmDim,
  contrast,
  groundUnderWords,
  pictureInk,
  sceneFor,
  seasonOf,
  type CalmScene,
} from "./scene";

const KINDS: CalmScene[] = [
  "vacation",
  "off",
  "holiday",
  "pto",
  "sick",
  "leave",
  "bereave",
  "other",
];
const SEASONS: PictureSeason[] = ["spring", "summer", "fall", "winter"];
const TIMES: PictureTime[] = ["dawn", "day", "evening", "night"];
const EVERY = KINDS.flatMap((kind) =>
  SEASONS.flatMap((season) => TIMES.map((time) => ({ kind, season, time }))),
);

describe("sceneFor", () => {
  it("deals playful pictures only beside a headline that says Enjoy", () => {
    expect(sceneFor({ headline: "Enjoy your vacation!", reading: "vacation" })).toBe("vacation");
    expect(sceneFor({ headline: "Enjoy your holiday!", reading: "holiday" })).toBe("holiday");
    expect(sceneFor({ headline: "Enjoy your day off!", reading: "off" })).toBe("off");
    expect(sceneFor({ headline: "You're off today", reading: "plain" })).toBe("pto");
    expect(sceneFor({ headline: "You're off today", reading: "vacation" })).toBe("other");
    expect(sceneFor({ headline: "No shift today", reading: "plain" })).toBe("other");
  });

  it("keeps hard days quiet", () => {
    expect(sceneFor({ headline: "Take the time you need", reading: "bereavement" })).toBe(
      "bereave",
    );
    expect(sceneFor({ headline: "Take care today", reading: "sick" })).toBe("sick");
    expect(sceneFor({ headline: "You're on leave", reading: "leave" })).toBe("leave");
    expect(sceneFor({ headline: "No shift today", reading: "unknown" })).toBe("other");
  });
});

describe("seasonOf", () => {
  it.each([
    ["2026-12-10", "winter"],
    ["2027-02-28", "winter"],
    ["2027-03-01", "spring"],
    ["2027-07-04", "summer"],
    ["2027-11-30", "fall"],
  ])("%s is %s", (date, season) => {
    expect(seasonOf(date)).toBe(season);
  });
});

describe("the pictures", () => {
  it("never snows in summer, nor blooms in winter", () => {
    for (const { kind, time } of EVERY) {
      const count = hand(kind, "summer", time).length;
      for (let deal = 0; deal < count; deal += 1) {
        expect(picture(kind, "summer", time, deal).name).not.toMatch(/snow|sled|ski|skater|hare/);
      }
      const winter = hand(kind, "winter", time).length;
      for (let deal = 0; deal < winter; deal += 1) {
        expect(picture(kind, "winter", time, deal).name).not.toMatch(
          /tulip|sunflower|butterfl|surf|parasol|lamb|firefl/,
        );
      }
    }
  });

  it.each(EVERY)("shows every place once before any twice: $kind, $season, $time", (day) => {
    const places = hand(day.kind, day.season, day.time).flatMap((dealt) =>
      dealt.t ? [dealt.t] : [],
    );
    const distinct = new Set(places).size;
    expect(new Set(places.slice(0, distinct)).size).toBe(distinct);
  });
});

describe("the words over each picture", () => {
  const tops = new Map<string, { top: readonly string[] | string; time: PictureTime }>();
  for (const { kind, season, time } of EVERY) {
    const count = hand(kind, season, time).length;
    for (let deal = 0; deal < count * 2; deal += 1) {
      const { top } = picture(kind, season, time, deal);
      tops.set(JSON.stringify([top, time]), { top, time });
    }
  }

  it.each(
    [...tops.values()].flatMap((entry) => [false, true].map((isDark) => ({ ...entry, isDark }))),
  )("clear AA over $top at $time, dark $isDark", ({ top, time, isDark }) => {
    const dim = calmDim(isDark, time);
    const ink = pictureInk(top, dim);
    for (const ground of groundUnderWords(top, dim)) {
      expect(contrast(ink.primary, ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink.secondary, ground)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("turns light over a night sky and dark over a pale one", () => {
    expect(pictureInk(["#131F45", "#28396E", "#4A62A3"], null).isLight).toBe(true);
    expect(pictureInk(["#C9DEFB", "#DDEBFC", "#F3F7FC"], null).isLight).toBe(false);
  });

  it("keeps a day a day in the dark theme: dimmer, still blue, never as dark as night", () => {
    const sky = ["#8EC5F0", "#B5DAF5", "#E3F1FA"];
    const day = groundUnderWords(sky, calmDim(true, "day"))[0];
    const night = groundUnderWords(sky, calmDim(true, "night"))[0];
    const blue = (hex: string) => parseInt(hex.slice(5, 7), 16) - parseInt(hex.slice(1, 3), 16);
    expect(contrast(day, "#000000")).toBeLessThan(contrast(sky[0], "#000000"));
    expect(contrast(day, "#000000")).toBeGreaterThan(contrast(night, "#000000") * 1.8);
    expect(blue(day)).toBeGreaterThan(40);
    expect(calmDim(false, "day")).toBeNull();
  });
});
