import { describe, expect, it } from "vitest";
import { hand, picture } from "../art/scenery";
import { drawingBounds } from "../art/shape-contrast";
import {
  OUTDOOR_FLOOR,
  SKY_TOP,
  groundFrom,
  groundStart,
  createCalmMarks,
  headerSlack,
  liftedFrame,
  pictureBand,
  pictureDrop,
  roomBand,
  skyFloor,
  touchDrop,
  wideFrame,
} from "./foot";
import { calmHolidayArt } from "../../dashboard/art/holiday-art";
import { calmPicture } from "./picture";
import { SCENE_HEIGHT, SCENE_WIDTH, WIDE_VIEW } from "./scene";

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

describe("wideFrame", () => {
  // The iPhone Duo open: its side column takes 85 points on the right.
  const size = { width: 951, height: 669 };
  const inset = 85;
  const frame = wideFrame(size, 597, inset);

  it("stands the whole picture in the half past the fold, before the side column", () => {
    expect(frame.left + frame.width / 2).toBeCloseTo((size.width / 2 + size.width - inset) / 2, 0);
    // What goes on in it stands clear of the picture's sides, so it clears the fold too.
    expect(frame.left).toBeGreaterThan(size.width / 2 - 40);
    expect(frame.pictureHeight).toBe(597);
    expect(frame.sceneTop + frame.sceneHeight).toBeCloseTo(597);
  });

  it("reaches both sides of the screen with the land beyond the picture", () => {
    for (const width of [800, 951, 1200, 1500]) {
      const wide = wideFrame({ width, height: 669 }, 597, inset);
      expect(wide.left - wide.width).toBeLessThanOrEqual(0);
      expect(wide.left + 2 * wide.width).toBeGreaterThanOrEqual(width);
    }
  });

  it("puts its edges on whole points, so no line shows where the land runs on", () => {
    expect(Number.isInteger(frame.left)).toBe(true);
    expect(Number.isInteger(frame.width)).toBe(true);
  });
});

describe("the wide picture", () => {
  const draw = (deal: number, wide: boolean) =>
    calmPicture("other", "winter", "day", deal, false, 0.25, undefined, wide);
  const outdoors = Array.from({ length: 40 }, (_, deal) => deal).filter(
    (deal) => typeof draw(deal, true).top !== "string",
  );

  it("is the phone's own picture for the same deal, drawn past both its sides", () => {
    expect(outdoors.length).toBeGreaterThan(5);
    for (const deal of outdoors) {
      const wide = draw(deal, true);
      expect(wide.name).toBe(draw(deal, false).name);
      expect(wide.focus).toBe(draw(deal, false).focus);
      expect(wide.markup).toContain(`viewBox="${WIDE_VIEW}"`);
    }
  });

  it("shines the sun and moon on the water only under themselves", () => {
    const shine = (markup: string) => markup.match(/ry="1.9"/g)?.length ?? 0;
    let shining = 0;
    for (const time of ["day", "night"] as const)
      for (let deal = 0; deal < hand("vacation", "summer", time).length; deal++) {
        const [phone, wide] = [false, true].map((isWide) =>
          shine(
            calmPicture("vacation", "summer", time, deal, false, 0.5, undefined, isWide).markup,
          ),
        );
        expect(wide).toBe(phone);
        shining += phone;
      }
    expect(shining).toBeGreaterThan(0);
  });

  it("runs its ground on across the whole width", () => {
    expect(groundFrom(draw(outdoors[0]!, true).markup, OUTDOOR_FLOOR)).toContain(
      `viewBox="-390 ${OUTDOOR_FLOOR} 1170 ${SCENE_HEIGHT - OUTDOOR_FLOOR}"`,
    );
  });
});

describe("groundFrom", () => {
  const markup = `<svg viewBox="0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}"><rect/></svg>`;

  it("keeps only the picture's last row by default", () => {
    expect(groundFrom(markup)).toBe(
      `<svg viewBox="0 ${SCENE_HEIGHT - 1} ${SCENE_WIDTH} 1"><rect/></svg>`,
    );
  });

  it("keeps the near ground from a row down to the picture's foot", () => {
    expect(groundFrom(markup, OUTDOOR_FLOOR)).toBe(
      `<svg viewBox="0 ${OUTDOOR_FLOOR} ${SCENE_WIDTH} ${SCENE_HEIGHT - OUTDOOR_FLOOR}"><rect/></svg>`,
    );
  });

  it("widens the ground by its bleed on each side, keeping it in line with the picture", () => {
    expect(groundFrom(markup, OUTDOOR_FLOOR, 2)).toBe(
      `<svg viewBox="-2 ${OUTDOOR_FLOOR} ${SCENE_WIDTH + 4} ${SCENE_HEIGHT - OUTDOOR_FLOOR}"><rect/></svg>`,
    );
  });
});

describe("groundStart", () => {
  const size = { width: 402, height: 874 };
  const bottom = 724;

  it("starts the ground where what goes on ends, wherever the picture moved", () => {
    const frame = liftedFrame(size, bottom);
    const band = [SKY_TOP.night, OUTDOOR_FLOOR] as const;
    const drop = pictureDrop(size, bottom, 250, band);
    const ground = groundStart(frame, drop, band);
    expect(ground.row).toBe(OUTDOOR_FLOOR);
    expect(ground.y).toBeCloseTo(frame.sceneTop + drop + OUTDOOR_FLOOR * frame.scale);
    expect(ground.y).toBeLessThanOrEqual(bottom + 0.001);
  });

  it("starts it behind the pill where the page is too short for what goes on", () => {
    const frame = liftedFrame(size, bottom);
    const band = [SKY_TOP.night, OUTDOOR_FLOOR] as const;
    const ground = groundStart(frame, pictureDrop(size, bottom, 360, band), band);
    expect(ground.y).toBeGreaterThan(bottom);
    expect(ground.y).toBeLessThan(size.height);
  });

  it("starts it where the picture is cut when nothing is centered", () => {
    const frame = liftedFrame(size, bottom);
    expect(groundStart(frame, 0, null)).toEqual({
      y: frame.pictureHeight,
      row: SCENE_HEIGHT - 1,
    });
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

  it("keeps its top under the switch where the open page is too short, and never moves up", () => {
    const foot = 600;
    const openTop = 400;
    const drop = pictureDrop({ width: 375, height: 667 }, foot, openTop, window);
    const scale = Math.max(375 / SCENE_WIDTH, foot / SCENE_HEIGHT);
    expect(foot - SCENE_HEIGHT * scale + drop + window[0] * scale).toBeCloseTo(openTop);
    expect(pictureDrop(size, 730, 0, [600, 700])).toBe(0);
  });
});

describe("skyFloor", () => {
  const size = { width: 402, height: 874 };
  // Home with a two-line sentence and the switch: open from 353 to the pill.
  const bottom = 712;
  const openTop = 353;

  it("brings the night's moon down under the switch where the page is short", () => {
    const nights = Array.from({ length: 6 }, (_, deal) =>
      picture("off", "winter", "night", deal),
    ).filter((drawn) => drawn.focus != null);
    expect(nights.length).toBeGreaterThan(0);
    const floor = skyFloor(size, bottom, openTop, SKY_TOP.night);
    expect(floor).not.toBeNull();
    for (const deal of nights.keys()) {
      const lowered = picture("off", "winter", "night", deal, false, undefined, floor!);
      if (lowered.focus == null) continue;
      expect(lowered.focus).toBeGreaterThanOrEqual(floor!);
      const band = pictureBand(
        { top: lowered.top, name: lowered.name, focus: lowered.focus },
        floor!,
      );
      const { scale, sceneTop } = liftedFrame(size, bottom);
      const drop = pictureDrop(size, bottom, openTop, band!);
      expect(sceneTop + drop + band![0] * scale).toBeGreaterThanOrEqual(openTop);
    }
  });

  it("leaves the sky alone where everything already fits", () => {
    expect(skyFloor(size, bottom, 200, 300)).toBeNull();
    expect(skyFloor(size, bottom, openTop, null)).toBeNull();
  });
});

describe("touchDrop", () => {
  const cardinals = calmHolidayArt("christmas")!;

  it("starts a holiday's birds under the words on a closed iPhone Duo", () => {
    const size = { width: 466, height: 678 };
    const [bottom, openTop] = [576, 300];
    const floor = skyFloor(size, bottom, openTop, SKY_TOP.day);
    const top = drawingBounds(cardinals)!.y + touchDrop(floor, cardinals);
    const { scale, sceneTop } = liftedFrame(size, bottom);
    const drop = pictureDrop(size, bottom, openTop, [floor!, OUTDOOR_FLOOR]);
    expect(sceneTop + drop + top * scale).toBeGreaterThanOrEqual(openTop - 1);
  });

  it("leaves them where they're drawn when the sky already fits, or none fly", () => {
    expect(touchDrop(null, cardinals)).toBe(0);
    expect(touchDrop(300, cardinals)).toBe(0);
    expect(touchDrop(420, null)).toBe(0);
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
    const { size, openTop, foot } = pages[0]!;
    const bottom = foot - 8;
    const floor = skyFloor(size, bottom, openTop, SKY_TOP.day) ?? undefined;
    const drawn = picture("off", "summer", "day", 1, false, undefined, floor);
    expect(typeof drawn.top).not.toBe("string");
    const band = pictureBand({ ...drawn, focus: drawn.focus ?? null }, floor ?? SKY_TOP.day)!;
    expect(band[1]).toBe(OUTDOOR_FLOOR);
    const { scale, sceneTop } = liftedFrame(size, bottom);
    expect(sceneTop + band[0] * scale).toBeLessThan(openTop);
    const drop = pictureDrop(size, bottom, openTop, band);
    expect(sceneTop + drop + band[0] * scale).toBeGreaterThanOrEqual(openTop);
    expect(sceneTop + drop + OUTDOOR_FLOOR * scale).toBeLessThanOrEqual(bottom + 0.001);
  });
});

describe("pictureBand", () => {
  it("starts every outdoor picture at its hour's sky top, whatever its sky holds", () => {
    const kinds = ["vacation", "off", "sick", "other"] as const;
    for (const kind of kinds)
      for (const season of ["summer", "winter"] as const)
        for (const time of ["day", "night"] as const)
          for (let deal = 0; deal < hand(kind, season, time).length; deal++) {
            const drawn = picture(kind, season, time, deal);
            if (typeof drawn.top === "string") continue;
            const band = pictureBand({ ...drawn, focus: drawn.focus ?? null }, SKY_TOP[time])!;
            expect(band, drawn.name).toEqual([SKY_TOP[time], OUTDOOR_FLOOR]);
          }
  });
});

describe("SKY_TOP", () => {
  it("is as high as the sun, the moon or what flies reaches in any picture, by any moon", () => {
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
          for (let deal = 0; deal < hand(kind, season, time).length; deal++)
            for (const moonAge of time === "night" ? [0, 4, 8, 12, 15, 18, 22, 26] : [undefined]) {
              const drawn = picture(kind, season, time, deal, false, moonAge);
              if (typeof drawn.top === "string" || drawn.focus == null) continue;
              expect(drawn.focus, `${drawn.name}, ${season} ${time}`).toBeGreaterThanOrEqual(
                SKY_TOP[time],
              );
            }
    // Every picture by every moon: the default 15s runs out under the whole suite's load.
  }, 120_000);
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

describe("headerSlack", () => {
  it("adds what a shorter sentence leaves of the tallest top", () => {
    expect(headerSlack({ copy: 120, tallestCopy: 190, hiddenSwitch: 0 })).toBe(70);
  });

  it("adds nothing once the top is as tall as it gets, or taller", () => {
    expect(headerSlack({ copy: 190, tallestCopy: 190, hiddenSwitch: 0 })).toBe(0);
    expect(headerSlack({ copy: 214, tallestCopy: 190, hiddenSwitch: 0 })).toBe(0);
  });

  it("keeps the switch's room on a week that hides it", () => {
    expect(headerSlack({ copy: 190, tallestCopy: 190, hiddenSwitch: 60 })).toBe(60);
  });

  it("waits for both measures before counting the words", () => {
    expect(headerSlack({ copy: null, tallestCopy: 190, hiddenSwitch: 0 })).toBe(0);
  });
});
