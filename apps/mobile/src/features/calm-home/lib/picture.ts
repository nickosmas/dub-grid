import { picture, type PictureSeason, type PictureTime } from "../art/scenery";
import { SCENE_HEIGHT, SCENE_WIDTH, type CalmScene } from "./scene";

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
};

// Motion on the canvas comes from CSS classes and transform origins, which a
// phone's SVG renderer doesn't read; the picture holds still here.
const MOTION = / (?:class|style)="[^"]*"/g;

/**
 * The `deal`-th picture for a kind of day, at this season and hour. `bare`
 * leaves out what is going on in it (a plane, a walk), for a holiday's own
 * touch to fill the sky instead. `moonAge` puts that night's moon in the sky.
 */
export function calmPicture(
  scene: CalmScene,
  season: PictureSeason,
  time: PictureTime,
  deal: number,
  bare = false,
  moonAge?: number,
  skyFloor?: number,
): CalmPicture {
  const drawn = picture(
    scene,
    season,
    time,
    Math.max(0, Math.floor(deal)),
    bare,
    moonAge,
    skyFloor,
  );
  return {
    markup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}">${drawn.svg.replace(MOTION, "")}</svg>`,
    top: drawn.top,
    name: drawn.name,
    warm: drawn.warm === true,
    focus: drawn.focus ?? null,
  };
}
