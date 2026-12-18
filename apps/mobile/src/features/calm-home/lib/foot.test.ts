import { describe, expect, it } from "vitest";
import { hand, picture } from "../art/scenery";
import {
  OUTDOOR_FLOOR,
  bottomRowOf,
  createCalmMarks,
  liftedFrame,
  pictureBand,
  pictureDrop,
  roomBand,
} from "./foot";
import { SCENE_HEIGHT, SCENE_WIDTH } from "./scene";

describe("liftedFrame", () => {
  it("ends the picture above the foot and runs its ground on to the bottom", () => {
    const frame = liftedFrame({ width: 402, height: 874 }, 700);
    expect(frame.pictureHeight).toBe(700);
    expect(frame.groundHeight).toBe(174);
    // Drawn as wide as the picture slices to, centred.
    expect(frame.width).toBeCloseTo(402);
    expect(frame.left).toBeCloseTo(0);
  });

  it("matches a picture that slices wider than the screen", () => {
    const frame = liftedFrame({ width: 300, height: 900 }, 844);
    expect(frame.width).toBeCloseTo(SCENE_WIDTH);
    expect(frame.left).toBeCloseTo((300 - SCENE_WIDTH) / 2);
  });
});

describe("bottomRowOf", () => {
  it("keeps only the picture's last row", () => {
    const markup = `<svg viewBox="0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}"><rect/></svg>`;
    expect(bottomRowOf(markup)).toBe(
      `<svg viewBox="0 ${SCENE_HEIGHT - 1} ${SCENE_WIDTH} 1"><rect/></svg>`,
    );
  });

  it("keeps the row a picture moved down is cut at, so its ground runs on", () => {
    const markup = `<svg viewBox="0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}"><rect/></svg>`;
    expect(bottomRowOf(markup, 720.5)).toBe(
      `<svg viewBox="0 720.5 ${SCENE_WIDTH} 1"><rect/></svg>`,
    );
  });
});

describe("pictureDrop", () => {
  const size = { width: 402, height: 874 };
  const window = roomBand("At the window, with a mug and pine")!;

  it("moves a room down so its drawing sits in the middle of the open page", () => {
    const foot = 730;
    const openTop = 330;
    const drop = pictureDrop(size, foot, openTop, window);
    const scale = Math.max(size.width / SCENE_WIDTH, foot / SCENE_HEIGHT);
    const sceneTop = foot - SCENE_HEIGHT * scale + drop;
    const middle = sceneTop + ((window[0] + window[1]) / 2) * scale;
    expect(drop).toBeGreaterThan(0);
    expect(middle).toBeCloseTo((openTop + foot) / 2);
    expect(sceneTop + window[1] * scale).toBeLessThanOrEqual(foot);
  });

  it("rests on the foot where the open page is too short, and never moves up", () => {
    const foot = 600;
    const drop = pictureDrop({ width: 375, height: 667 }, foot, 520, window);
    const scale = Math.max(375 / SCENE_WIDTH, foot / SCENE_HEIGHT);
    expect(foot - SCENE_HEIGHT * scale + drop + window[1] * scale).toBeCloseTo(foot);
    expect(pictureDrop(size, 730, 0, [600, 700])).toBe(0);
  });
});

describe("the calm day page", () => {
  // An iPhone 17 Pro Max: the date, sentence and caption end at 300, and the
  // Who worked pill sits at 805; an iPhone 17e is shorter.
  const pages = [
    { size: { width: 440, height: 956 }, openTop: 300, foot: 805 },
    { size: { width: 390, height: 844 }, openTop: 286, foot: 697 },
  ];

  it("centers a room between the words and the pill, never behind the words", () => {
    const band = roomBand("At the window, with a cat and pine sprigs")!;
    for (const { size, openTop, foot } of pages) {
      const bottom = foot - 8;
      const { scale, sceneTop } = liftedFrame(size, bottom);
      const drop = pictureDrop(size, bottom, openTop, band);
      const top = sceneTop + drop + band[0] * scale;
      const end = sceneTop + drop + band[1] * scale;
      expect(top).toBeGreaterThanOrEqual(openTop);
      expect(end).toBeLessThanOrEqual(bottom + 0.001);
      expect(top - openTop).toBeCloseTo(bottom - end);
    }
  });

  it("brings the sun down under the words outdoors, keeping what stands on the ground", () => {
    const drawn = picture("off", "summer", "day", 1);
    expect(typeof drawn.top).not.toBe("string");
    const band = pictureBand({ ...drawn, focus: drawn.focus ?? null })!;
    expect(band[1]).toBe(OUTDOOR_FLOOR);
    const { size, openTop, foot } = pages[0]!;
    const bottom = foot - 8;
    const { scale, sceneTop } = liftedFrame(size, bottom);
    expect(sceneTop + band[0] * scale).toBeLessThan(openTop);
    const drop = pictureDrop(size, bottom, openTop, band);
    expect(sceneTop + drop + band[0] * scale).toBeGreaterThanOrEqual(openTop);
    expect(sceneTop + drop + OUTDOOR_FLOOR * scale).toBeLessThanOrEqual(bottom + 0.001);
  });
});

describe("pictureBand", () => {
  it("knows where the sun, the moon or what flies begins in every outdoor picture", () => {
    const kinds = ["vacation", "off", "sick", "other"] as const;
    for (const kind of kinds)
      for (const season of ["summer", "winter"] as const)
        for (const time of ["day", "night"] as const)
          for (let deal = 0; deal < hand(kind, season, time).length; deal++) {
            const drawn = picture(kind, season, time, deal);
            if (typeof drawn.top === "string") continue;
            const band = pictureBand({ ...drawn, focus: drawn.focus ?? null })!;
            expect(band[0], drawn.name).toBeGreaterThan(200);
            expect(band[0], drawn.name).toBeLessThan(OUTDOOR_FLOOR);
          }
  });
});

describe("roomBand", () => {
  it("knows where every room's drawing lies", () => {
    const kinds = [
      "vacation",
      "off",
      "holiday",
      "pto",
      "sick",
      "leave",
      "bereave",
      "other",
    ] as const;
    const seasons = ["spring", "summer", "fall", "winter"] as const;
    const times = ["dawn", "day", "evening", "night"] as const;
    for (const kind of kinds)
      for (const season of seasons)
        for (const time of times)
          for (let deal = 0; deal < hand(kind, season, time).length; deal++) {
            const drawn = picture(kind, season, time, deal);
            if (typeof drawn.top === "string")
              expect(roomBand(drawn.name), drawn.name).not.toBeNull();
          }
  });
});

describe("createCalmMarks", () => {
  it("keeps a pushed day page's measurements apart from Home's", () => {
    const home = createCalmMarks();
    const day = createCalmMarks();
    home.foot.set(720);
    day.foot.set(640);
    day.foot.set(null);
    expect(home.foot.get()).toBe(720);
    expect(day.foot.get()).toBeNull();
  });
});
