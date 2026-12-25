import { describe, expect, it } from "vitest";
import { SCENE_HOLIDAYS } from "../art/holiday-skies";
import { hand, type PictureSeason, type PictureTime } from "../art/scenery";
import { seeThroughRows } from "../art/shape-contrast";
import {
  FOOT_CLEARANCE,
  OUTDOOR_FLOOR,
  SKY_TOP,
  groundStart,
  liftedFrame,
  pictureBand,
  pictureCovers,
  pictureDrop,
  pictureLayers,
  skyFloor,
  wideFrame,
} from "./foot";
import { calmHolidayPicture, calmPicture, type CalmPicture } from "./picture";
import { SCENE_HEIGHT, type CalmScene } from "./scene";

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

function* everyPicture(seasons: readonly PictureSeason[] = SEASONS) {
  for (const kind of KINDS)
    for (const season of seasons)
      for (const time of TIMES)
        for (let deal = 0; deal < hand(kind, season, time).length; deal += 1)
          yield { kind, season, time, deal };
}

/**
 * Every place a calm picture is drawn: phones from the smallest to the
 * largest, the iPhone Duo closed, partly folded, open, and its day pane
 * beside Home's week. `foot` is where the pill begins, `open` where the page
 * opens up under the words, both measured from the frame's top.
 */
const FRAMES = [
  { name: "iPhone SE", width: 375, height: 667, foot: 560, open: [190, 330] },
  { name: "iPhone 17", width: 402, height: 874, foot: 742, open: [200, 360] },
  { name: "Pro Max", width: 440, height: 956, foot: 820, open: [210, 380] },
  { name: "Duo closed", width: 466, height: 678, foot: 578, open: [190, 320] },
  { name: "Duo partly folded", width: 475, height: 669, foot: 585, open: [180, 300] },
  { name: "Duo day pane", width: 470, height: 520, foot: 440, open: [90, 160] },
  { name: "Duo open", width: 951, height: 669, foot: 585, open: [150, 260], wide: true },
] as const;

type Drawable = {
  time: PictureTime;
  draw: (floor?: number, wide?: boolean) => CalmPicture;
};

/** What `CalmBackdrop` draws for one picture in one frame. */
function layout({ time, draw }: Drawable, frame: (typeof FRAMES)[number], openTop: number) {
  const size = { width: frame.width, height: frame.height };
  const wide = "wide" in frame && frame.wide;
  const bottom = frame.foot - FOOT_CLEARANCE;
  const lifted = wide ? wideFrame(size, bottom, 40) : liftedFrame(size, bottom);
  const drawn = draw(undefined, wide);
  const skyTop = Math.min(SKY_TOP[time], drawn.focus ?? Infinity);
  const floor =
    typeof drawn.top === "string" ? null : skyFloor(size, bottom, openTop, skyTop, lifted);
  const fitted = floor == null ? drawn : draw(floor, wide);
  const band = pictureBand(fitted, floor ?? skyTop);
  const drop = band ? pictureDrop(size, bottom, openTop, band, lifted) : 0;
  const ground = groundStart(lifted, drop, band);
  return {
    size,
    openTop,
    /** Where the highest thing in it lands on screen. */
    top: lifted.sceneTop + drop + (band?.[0] ?? 0) * lifted.scale,
    /** Where what stands lowest does, and where the foot begins. */
    foot: lifted.sceneTop + drop + (band?.[1] ?? 0) * lifted.scale,
    bottom,
    ground,
    layers: pictureLayers(size, lifted, drop, ground, wide),
    markup: fitted.markup,
  };
}

describe("a calm picture covers its whole frame", () => {
  it("reaches the foot of the screen and both its sides, in every frame and pose", () => {
    const short: string[] = [];
    for (const frame of FRAMES)
      for (const openTop of frame.open)
        for (const picture of everyPicture(["summer", "winter"])) {
          const { size, layers } = layout(
            {
              time: picture.time,
              draw: (floor, wide) =>
                calmPicture(
                  picture.kind,
                  picture.season,
                  picture.time,
                  picture.deal,
                  14,
                  floor,
                  wide,
                ),
            },
            frame,
            openTop,
          );
          if (!pictureCovers(size, layers)) {
            short.push(
              `${frame.name} open at ${openTop}: ${picture.kind} ${picture.season} ${picture.time} #${picture.deal}`,
            );
          }
        }
    expect(short).toEqual([]);
  }, 300_000);

  it("shows a holiday's whole scene between the words and the foot, in every frame and pose", () => {
    const wrong: string[] = [];
    for (const frame of FRAMES)
      for (const openTop of frame.open)
        for (const holiday of SCENE_HOLIDAYS)
          for (const time of ["day", "night"] as const) {
            const { size, layers, top, foot, bottom } = layout(
              {
                time,
                draw: (skyFloor, wide) => calmHolidayPicture(holiday, time, { skyFloor, wide }),
              },
              frame,
              openTop,
            );
            const where = `${frame.name} open at ${openTop}: ${holiday} ${time}`;
            if (!pictureCovers(size, layers)) wrong.push(`${where} stops short`);
            if (top < openTop - 1) wrong.push(`${where} runs behind the words`);
            if (foot > bottom + 1) wrong.push(`${where} runs behind the foot`);
          }
    expect(wrong).toEqual([]);
  }, 120_000);

  it("finds a frame the picture stops short of", () => {
    const size = { width: 402, height: 874 };
    const frame = liftedFrame(size, 700);
    const layers = pictureLayers(size, frame, 0, { y: 700, row: SCENE_HEIGHT - 1 }, false);
    expect(pictureCovers(size, layers)).toBe(true);
    expect(pictureCovers(size, { ...layers, ground: null })).toBe(false);
    expect(pictureCovers(size, { ...layers, ground: { ...layers.ground!, left: 20 } })).toBe(false);
    // A phone's own width, a hair short of a whole point, is drawn a point narrow.
    const exact = { ...layers.ground!, left: 0, width: 401.99999999999994 };
    expect(pictureCovers(size, { ...layers, ground: exact })).toBe(false);
    const flush = { ...layers.ground!, height: size.height - layers.ground!.top };
    expect(pictureCovers(size, { ...layers, ground: flush })).toBe(false);
  });
});

describe("a calm picture's ground", () => {
  it("is solid from where it starts to run on down to its last row, never letting the page show", () => {
    const gaps: string[] = [];
    const seen = new Set<string>();
    for (const picture of everyPicture()) {
      const { kind, season, time, deal } = picture;
      const drawn = calmPicture(kind, season, time, deal, 14);
      if (seen.has(drawn.markup)) continue;
      seen.add(drawn.markup);
      const band = pictureBand(drawn, SKY_TOP[time]);
      const from = band ? band[1] : SCENE_HEIGHT - 1;
      const rows = seeThroughRows(drawn.markup, from);
      if (rows.length > 0) {
        gaps.push(
          `${kind} ${season} ${time} #${deal} (${drawn.name}): rows ${rows[0]}-${rows.at(-1)}`,
        );
      }
    }
    expect(gaps).toEqual([]);
  }, 300_000);

  it("runs on under a holiday's scene too, however small it is drawn", () => {
    const gaps: string[] = [];
    for (const holiday of SCENE_HOLIDAYS)
      for (const skyFloor of [undefined, 520]) {
        const { markup } = calmHolidayPicture(holiday, "day", { skyFloor });
        if (seeThroughRows(markup, OUTDOOR_FLOOR).length > 0) gaps.push(`${holiday} ${skyFloor}`);
      }
    expect(gaps).toEqual([]);
  }, 120_000);

  it("finds a drawing that leaves its foot bare", () => {
    const bare = `<svg viewBox="0 0 390 844"><rect x="0" y="0" width="390" height="760" fill="#88aa66"/></svg>`;
    expect(seeThroughRows(bare, 700).length).toBeGreaterThan(0);
    const whole = `<svg viewBox="0 0 390 844"><rect x="0" y="0" width="390" height="844" fill="#88aa66"/></svg>`;
    expect(seeThroughRows(whole, 700)).toEqual([]);
  });
});
