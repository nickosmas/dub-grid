import type { SceneHoliday } from "../art/holiday-skies";
import { holidayPicture } from "../art/holiday-scenes";
import { picture, type DrawnPicture, type PictureSeason, type PictureTime } from "../art/scenery";
import { SCENE_HEIGHT, SCENE_WIDTH, WIDE_VIEW, type CalmScene } from "./scene";

export type CalmPicture = {
  /** A whole `<svg>` document, ready for `SvgXml`. */
  markup: string;
  /** What lies behind the words at the top. */
  top: readonly string[] | string;
  name: string;
  /** A warm place, where no snow falls. */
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
 * The `deal`-th picture for a kind of day, at this season and hour. `moonAge` puts that night's moon in the sky.
 * `wide` runs it on past both edges (`WIDE_VIEW`), for the open iPhone Duo.
 */
export function calmPicture(
  scene: CalmScene,
  season: PictureSeason,
  time: PictureTime,
  deal: number,
  moonAge?: number,
  skyFloor?: number,
  wide = false,
): CalmPicture {
  const drawn = picture(
    scene,
    season,
    time,
    Math.max(0, Math.floor(deal)),
    false,
    moonAge,
    skyFloor,
    wide,
  );
  return framed(drawn, wide);
}

/** A holiday's own scene at this hour, in the calm picture's frame (`holidayPicture`). */
export function calmHolidayPicture(
  holiday: SceneHoliday,
  time: PictureTime,
  options: { moonAge?: number; skyFloor?: number; wide?: boolean; year?: number } = {},
): CalmPicture {
  return framed(holidayPicture(holiday, time, options), options.wide === true);
}

function framed(drawn: DrawnPicture, wide: boolean): CalmPicture {
  return {
    markup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${wide ? WIDE_VIEW : `0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}">${drawn.svg.replace(MOTION, "")}</svg>`,
    top: drawn.top,
    name: drawn.name,
    warm: drawn.warm === true,
    focus: drawn.focus ?? null,
    disc: drawn.disc ?? null,
  };
}
