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

/** A picture's setting: its hour, its colors toned to that hour, and where its sun or moon is. */
export type Setting = {
  time: PictureTime;
  season: PictureSeason;
  seed: number;
  night: boolean;
  /** Lamps and windows are lit. */
  lit: boolean;
  ice: boolean;
  /** Colors by name, toned to the hour. */
  c: Record<string, string>;
  /** Any color, toned to the hour. */
  k: (hex: string) => string;
  r: () => number;
  sun: string;
  sunPos: [x: number, y: number, r: number];
  sx: number;
  moonAge?: number;
  cloud: string;
  wide?: boolean;
  beyond?: boolean;
};

type Shape = (x: Setting, color?: string, second?: string) => string;

export const things: Record<
  | "pine"
  | "snowman"
  | "cabin"
  | "smoke"
  | "boat"
  | "palm"
  | "tent"
  | "umbrella"
  | "cart"
  | "tree"
  | "mug"
  | "gift"
  | "barn"
  | "sled"
  | "squirrel",
  Shape
>;
export function world(
  season: PictureSeason,
  time: PictureTime,
  seed: number,
  wet: "clear" | "clouds" | "rain" | "snow" | "mist",
  flipped: boolean,
): Setting;
/** The sky with its stars and its sun or moon; `beyond` its stars alone. */
export function heavens(x: Setting, id: string): string;
/** A filled path, an open line, a circle, an ellipse, a rounded rectangle. */
export function P(d: string, fill: string, opacity?: number): string;
export function L(d: string, stroke: string, width: number, opacity?: number): string;
export function O(x: number, y: number, r: number, fill: string, opacity?: number): string;
export function E(
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill: string,
  opacity?: number,
): string;
export function R(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fill: string,
  opacity?: number,
): string;
/** Marks what holds other shapes up, which `shape-contrast.test.ts` holds to standing out. */
export function SUP(inner: string): string;
export function at(x: number, y: number, scale: number, inner: string): string;
export function flip(inner: string): string;
export function mix(from: string, to: string, by: number): string;
export function rand(seed: number): () => number;
export function smooth(points: readonly (readonly [number, number])[]): string;
export function shade(x: Setting, at: number, foot: number, width: number): string;
export function cloud(
  x: Setting,
  at: number,
  top: number,
  scale: number,
  opacity: number,
  motion: string,
): string;
