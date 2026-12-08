import { EMPTY_SCENES, type EmptySceneKind, type EmptySceneShape } from "./scenes";

/** The day a day scene names on its tile: "TUE" and 3. */
export type EmptySceneDay = {
  weekday: string;
  date: number;
};

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

/** The tile's day for an ISO date (`2026-11-03`), read without a time zone shift. */
export function emptySceneDayFromIso(isoDate: string): EmptySceneDay {
  const [year, month, day] = isoDate.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { weekday: WEEKDAYS[weekday], date: day };
}

/** The scenes whose tile names a day, and where its two lines sit. */
const DAY_TILES = {
  "team-day-empty": { weekday: { y: 48, size: 15 }, date: { y: 100, size: 46 } },
  "day-off-none": { weekday: { y: 56, size: 13 }, date: { y: 96, size: 32 } },
} as const;

export function isDayScene(kind: EmptySceneKind): kind is keyof typeof DAY_TILES {
  return kind in DAY_TILES;
}

/**
 * A day scene with the day it stands for on its tile. The canvas drew a
 * sample date; the shown day must be the one the screen is on, or the
 * picture contradicts the title under it.
 */
export function daySceneShapes(
  day: EmptySceneDay,
  kind: keyof typeof DAY_TILES = "team-day-empty",
): EmptySceneShape[] {
  const tile = DAY_TILES[kind];
  return [
    ...EMPTY_SCENES[kind],
    {
      shape: "text",
      x: 46,
      y: tile.weekday.y,
      fill: "ground",
      size: tile.weekday.size,
      text: day.weekday,
    },
    {
      shape: "text",
      x: 46,
      y: tile.date.y,
      fill: "ground",
      size: tile.date.size,
      text: String(day.date),
    },
  ];
}
