import { picture, type PictureSeason, type PictureTime } from "../art/scenery";
import { SCENE_HEIGHT, SCENE_WIDTH, WIDE_VIEW, type CalmScene } from "./scene";

export type CalmPicture = {
  /** A whole `<svg>` document, ready for `SvgXml`. */
  markup: string;
  /** What lies behind the words at the top. */
  top: readonly string[] | string;
  name: string;
  /** A warm place, where no snow falls, the holiday's own included. */
  warm: boolean;
  /** Outdoors, where the highest thing going on in the sky begins. */
  focus: number | null;
  /** Outdoors, the sun or moon that shows: its center and radius. */
  disc: readonly [x: number, y: number, r: number] | null;
};

// Motion on the canvas comes from CSS classes and transform origins, which a
// phone's SVG renderer doesn't read; the picture holds still here.
const MOTION = / (?:class|style)="[^"]*"/g;

/**
 * The `deal`-th picture for a kind of day, at this season and hour. `bare`
 * leaves out what is going on in it (a plane, a walk), for a holiday's own
 * touch to fill the sky instead. `moonAge` puts that night's moon in the sky.
 * `wide` runs it on past both edges (`WIDE_VIEW`), for the open iPhone Duo.
 */
export function calmPicture(
  scene: CalmScene,
  season: PictureSeason,
  time: PictureTime,
  deal: number,
  bare = false,
  moonAge?: number,
  skyFloor?: number,
  wide = false,
): CalmPicture {
  const drawn = picture(
    scene,
    season,
    time,
    Math.max(0, Math.floor(deal)),
    bare,
    moonAge,
    skyFloor,
    wide,
  );
  return {
    markup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${wide ? WIDE_VIEW : `0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}">${drawn.svg.replace(MOTION, "")}</svg>`,
    top: drawn.top,
    name: drawn.name,
    warm: drawn.warm === true,
    focus: drawn.focus ?? null,
    disc: drawn.disc ?? null,
  };
}

// How many deals on to look for an outdoor picture before keeping the room.
const OUTDOOR_SEARCH = 12;

/**
 * The first deal from `deal` on that is outdoors: a holiday's touch fills the
 * sky, and a room has none, so on a holiday the picture is never a room
 * (owner, 2026-12-20).
 */
export function outdoorDeal(
  scene: CalmScene,
  season: PictureSeason,
  time: PictureTime,
  deal: number,
  moon: number,
): number {
  for (let step = 0; step < OUTDOOR_SEARCH; step += 1) {
    if (typeof calmPicture(scene, season, time, deal + step, false, moon).top !== "string") {
      return deal + step;
    }
  }
  return deal;
}
