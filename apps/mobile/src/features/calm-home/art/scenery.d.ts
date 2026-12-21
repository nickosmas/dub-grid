export type PictureKind =
  "vacation" | "off" | "holiday" | "pto" | "sick" | "leave" | "bereave" | "other";
export type PictureSeason = "spring" | "summer" | "fall" | "winter";
export type PictureTime = "dawn" | "day" | "evening" | "night";

export type DrawnPicture = {
  /** SVG markup for a 390 by 844 picture, without the outer `<svg>`. */
  svg: string;
  /** What lies behind the words at the top: a sky's three stops, or a wall. */
  top: readonly string[] | string;
  name: string;
  /** How many pictures this kind of day deals at this season and hour. */
  of: number;
  /** A warm place (the desert, a beach, palms), where no snow falls. */
  warm?: boolean;
  /** Outdoors, where the highest thing going on in the sky begins: the sun, the moon, what flies. */
  focus?: number;
  /** Outdoors, the sun or moon that shows: its center and radius. */
  disc?: readonly [x: number, y: number, r: number];
};

export type DealtPlace = { t?: string; j?: string; win?: number; a?: string; room?: string };

/**
 * The `deal`-th picture of a kind of day; `bare` leaves out what is going on,
 * keeping the place. `moonAge` (days since new, from `moonAge`) sets the
 * night's moon; full when left out.
 */
export function picture(
  kind: PictureKind,
  season: PictureSeason,
  time: PictureTime,
  deal: number,
  bare?: boolean,
  moonAge?: number,
  /** Outdoors, the highest the sun or moon's top may sit, for a page with little open space. */
  skyFloor?: number,
  /** Runs a picture's width past each edge (x from -390 to 780), for a wide page. */
  wide?: boolean,
): DrawnPicture;

/** The order pictures are dealt in for a kind of day, a season and an hour. */
export function hand(
  kind: PictureKind,
  season: PictureSeason,
  time: PictureTime,
): readonly DealtPlace[];

/** The cloud deck a rainy or snowy sky draws across itself, by the hour: the lower and the higher layer. */
export const WET_DECK: Readonly<Record<PictureTime, readonly [string, string]>>;
