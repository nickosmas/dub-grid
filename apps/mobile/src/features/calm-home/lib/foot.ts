import { createContext, useContext, useState, useSyncExternalStore } from "react";
import type { PictureTime } from "../art/scenery";
import { bottomRow } from "../art/shape-contrast";
import { SCENE_HEIGHT, SCENE_WIDTH, mixHex, type CalmDark } from "./scene";

/** One window coordinate the calm page measures and its picture reads. Null until measured. */
function windowMark() {
  let value: number | null = null;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    get: () => value,
    set(next: number | null) {
      if (next === value) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
    use(): number | null {
      return useSyncExternalStore(
        subscribe,
        () => value,
        () => value,
      );
    },
  };
}

/**
 * The window coordinates one calm page measures and its picture reads: where
 * its foot begins (the picture ends above it, so the pill never covers what is
 * going on in it), where the page opens up under the words and the switch,
 * where Team's cards begin, and where the pill last was, which the opened week
 * grows out of and folds back into. `words` is how tall the open iPhone Duo's
 * sentence is, which moves the page under it. `moved` counts the times the
 * page came to rest somewhere new. `settled` is set once the foot and the open
 * space have held still, when the picture may show. `frame` is where the last
 * picture lay, so the next one is whole in its first frame rather than blank
 * until it has measured itself.
 */
export function createCalmMarks() {
  return {
    foot: windowMark(),
    open: windowMark(),
    pill: windowMark(),
    words: windowMark(),
    moved: windowMark(),
    settled: windowMark(),
    frame: { current: null as { width: number; height: number; y: number } | null },
  };
}

export type CalmMarks = ReturnType<typeof createCalmMarks>;

const PAGE_REST_MS = 120;

/**
 * For Home's `Screen` `onScroll`. The page can come to rest somewhere new
 * without laying out again: scrolled down a long week, a calm week replaces it
 * and the page springs back, which left the marks where the page had been and
 * the picture many times too big. Each move counts in `moved` once the page
 * has held still, and the calm page reads its marks again.
 */
export function useCalmPageMoved(): () => void {
  const marks = useContext(CalmMarksContext);
  const [onMove] = useState(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    return () => {
      if (timer != null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        marks.moved.set((marks.moved.get() ?? 0) + 1);
      }, PAGE_REST_MS);
    };
  });
  return onMove;
}

/**
 * Home's marks. A day page pushed over Home keeps its own (`CalmMarksContext`),
 * so its picture never moves Home's still mounted under it.
 */
const homeMarks = createCalmMarks();
export const CalmMarksContext = createContext<CalmMarks>(homeMarks);
export const useCalmMarks = () => useContext(CalmMarksContext);

/**
 * How much taller the calm page's top can grow than it is now: its sentence
 * at two lines with one quiet line under it, and the switch where the page
 * hides it for a week. The picture is centered under that tallest top, so
 * stepping between weeks whose sentences differ never moves it (owner,
 * 2026-12-19).
 */
export function headerSlack(top: {
  copy: number | null;
  tallestCopy: number | null;
  hiddenSwitch: number;
}): number {
  const words =
    top.copy == null || top.tallestCopy == null ? 0 : Math.max(0, top.tallestCopy - top.copy);
  return Math.round(words + top.hiddenSwitch);
}

/** Clear space between the picture's foot and the pill. */
export const FOOT_CLEARANCE = 8;

/** Less than this past a whole point is rounding, not width. */
const WIDTH_ROUNDING = 1e-3;

/**
 * The picture drawn down to `bottom`, and under it its last row stretched to
 * the foot of the screen, as wide as the picture is drawn, so the ground runs
 * on without a seam.
 */
export function liftedFrame(size: { width: number; height: number }, bottom: number) {
  const pictureHeight = Math.max(bottom, 0);
  // The SVG renderer drops a width's part of a point, and the picture and the
  // ground under it, a different width, each lost a different share: a post
  // that crossed from one to the other broke. Whole points draw as asked.
  const width = Math.ceil(
    Math.max(size.width, (pictureHeight / SCENE_HEIGHT) * SCENE_WIDTH) - WIDTH_ROUNDING,
  );
  const scale = width / SCENE_WIDTH;
  return {
    pictureHeight,
    groundHeight: size.height - pictureHeight,
    width,
    left: (size.width - width) / 2,
    /** Where the whole picture would start, above the screen when it slices. */
    sceneTop: pictureHeight - SCENE_HEIGHT * scale,
    sceneHeight: SCENE_HEIGHT * scale,
    scale,
  };
}

export type PictureFrame = ReturnType<typeof liftedFrame>;

/**
 * The same on the open iPhone Duo: the words take the half before the fold
 * and the picture stands in the other, up to the side column (`inset`), so
 * nothing going on in it is cut or sits in the fold. Its land runs on under
 * the words and the column, so it is drawn large enough to reach both sides.
 */
export function wideFrame(
  size: { width: number; height: number },
  bottom: number,
  inset: number,
): PictureFrame {
  const pictureHeight = Math.max(bottom, 0);
  const from = size.width / 2;
  const middle = (from + size.width - inset) / 2;
  // Whole points, so the picture's edges fall between pixels and no line shows
  // where its land runs on.
  const width = Math.ceil(
    Math.max(
      size.width - inset - from,
      (SCENE_WIDTH * pictureHeight) / SCENE_HEIGHT,
      Math.max(middle, size.width - middle) / 1.5 + 1,
    ),
  );
  const scale = width / SCENE_WIDTH;
  return {
    pictureHeight,
    groundHeight: size.height - pictureHeight,
    width,
    left: Math.round(middle - width / 2),
    sceneTop: pictureHeight - SCENE_HEIGHT * scale,
    sceneHeight: SCENE_HEIGHT * scale,
    scale,
  };
}

/**
 * The picture from `row` down to its last row alone, to stretch under it to
 * the foot of the screen; from its last row, just that row drawn out. `bleed`
 * widens it by that many of the picture's units on each side, to match a
 * layer drawn past the frame's edges.
 */
export function groundFrom(markup: string, row = SCENE_HEIGHT - 1, bleed = 0): string {
  const from = Math.min(Math.max(row, 0), SCENE_HEIGHT - 1);
  return markup.replace(/viewBox="(-?\d+) 0 (\d+) \d+"/, (_whole, left: string, width: string) => {
    const x = bleed === 0 ? left : String(Number(left) - bleed);
    const w = bleed === 0 ? width : String(Number(width) + bleed * 2);
    return `viewBox="${x} ${from} ${w} ${SCENE_HEIGHT - from}"`;
  });
}

/**
 * How far the ground is drawn past each side of the frame and its foot, in
 * points. A picture scaled to a phone's width lands a hair short of a whole
 * point (401.99999 on a 402-point screen), and the SVG renderer draws that a
 * point narrow; a frame's measured height can fall a fraction short of the
 * screen's. Either leaves the page showing at the edge under the foot.
 */
export const GROUND_BLEED = 1;

/**
 * Where the picture gives way to its ground, on screen (`y`) and as the
 * picture's row. Under what goes on in it (`band`'s foot) lies only near
 * ground, which runs on from there to the foot of the screen, stretched, so a
 * path or a shore carries on as it was drawn rather than one row of it drawn
 * out flat (owner, 2026-12-19). Without a band, where the picture is cut.
 */
export function groundStart(
  frame: PictureFrame,
  drop: number,
  band: readonly [number, number] | null,
): { y: number; row: number } {
  if (band == null) {
    return { y: frame.pictureHeight, row: SCENE_HEIGHT - 1 - drop / frame.scale };
  }
  return { y: frame.sceneTop + drop + band[1] * frame.scale, row: band[1] };
}

type Box = { top: number; left: number; width: number; height: number };

/**
 * Where each layer of a lifted picture lies in its frame: the wall or sky it
 * leaves above it as it moves down, the picture itself, cut where its ground
 * starts, and that ground stretched from there to the foot of the frame. One
 * point of overlap at each meeting, so no seam shows. `pictureCovers` holds
 * every picture to reaching the foot (`cover.test.ts`).
 */
export function pictureLayers(
  size: { width: number; height: number },
  frame: PictureFrame,
  drop: number,
  ground: { y: number; row: number },
  wide: boolean,
): { wall: Box | null; scene: Box & { clip: number }; ground: Box | null } {
  const top = frame.sceneTop + drop;
  // Open on the iPhone Duo the picture is drawn three widths wide, its land running on past both sides.
  const left = wide ? frame.left - frame.width : frame.left;
  const width = wide ? frame.width * 3 : frame.width;
  return {
    wall: top > 0 ? { top: 0, left: 0, width: size.width, height: top + 1 } : null,
    scene: { top, left, width, height: frame.sceneHeight, clip: ground.y + 1 },
    ground:
      ground.y < size.height
        ? {
            top: ground.y,
            left: left - GROUND_BLEED,
            width: width + GROUND_BLEED * 2,
            height: size.height - ground.y + GROUND_BLEED,
          }
        : null,
  };
}

/**
 * Whether the layers leave no part of the frame uncovered: from its top to
 * its foot, each row lies under a layer as wide as the frame.
 */
export function pictureCovers(
  size: { width: number; height: number },
  layers: ReturnType<typeof pictureLayers>,
): boolean {
  const spans: [number, number][] = [];
  // Within half a point: what rounds to the same pixel.
  const across = (box: Box) => box.left <= 0.5 && box.left + box.width >= size.width - 0.5;
  // The ground runs to the foot, where a point short shows the page: it must
  // pass each side and the foot by its whole bleed, however the renderer rounds.
  const pastEdges = (box: Box) =>
    box.left <= -GROUND_BLEED + 1e-6 &&
    box.left + box.width >= size.width + GROUND_BLEED - 1e-6 &&
    box.top + box.height >= size.height + GROUND_BLEED - 1e-6;
  if (layers.wall) spans.push([0, layers.wall.height]);
  const { scene } = layers;
  if (across(scene))
    spans.push([Math.max(scene.top, 0), Math.min(scene.clip, scene.top + scene.height)]);
  if (layers.ground && pastEdges(layers.ground)) {
    spans.push([layers.ground.top, layers.ground.top + layers.ground.height]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let reached = 0;
  for (const [from, to] of spans) {
    if (from > reached + 0.5) return false;
    reached = Math.max(reached, to);
  }
  return reached >= size.height - 0.5;
}

/**
 * What the pill sits on: the picture's last row, stretched under the foot,
 * dimmed as the dark theme dims the whole picture.
 */
export function footGround(markup: string, dark: CalmDark | null): string[] {
  const row = [...new Set(bottomRow(markup))];
  return dark ? row.map((color) => mixHex(color, dark.dim.color, dark.dim.opacity)) : row;
}

/**
 * Where a room's drawing lies in the 390 by 844 picture, top to bottom: the
 * window from its curtain rod to the sill's shadow, a room from the highest
 * thing on its wall to the rug or bed on its floor. Measured from the drawings;
 * what lies above and below is plain wall and floor. Keyed by how each
 * picture's name begins.
 */
export const ROOM_BANDS: Readonly<Record<string, readonly [number, number]>> = {
  "At the window": [316, 648],
  "A reading corner": [340, 688],
  "A warm bed": [318, 694],
  "By the fire": [376, 691],
  // The table's legs run on past the foot, as a near table's do.
  "The kitchen table": [340, 700],
};

export function roomBand(name: string): readonly [number, number] | null {
  const key = Object.keys(ROOM_BANDS).find((start) => name.startsWith(start));
  return key ? ROOM_BANDS[key]! : null;
}

/**
 * Outdoors, how far down what goes on reaches: everything that stands on the
 * ground stands above it, with its shadow, and under it lies only the near
 * ground, which may pass behind the foot.
 */
export const OUTDOOR_FLOOR = 700;

/**
 * Outdoors, the highest the sun, the moon or what flies reaches in any
 * picture at each hour (`foot.test.ts` holds every picture to it). The page
 * centers the land under this rather than under the sky drawn for the week on
 * screen, whose moon rises and sets with its phase, so stepping between weeks
 * never moves the picture (owner, 2026-12-19).
 */
export const SKY_TOP: Readonly<Record<PictureTime, number>> = {
  dawn: 350,
  day: 252,
  evening: 350,
  night: 287,
};

/**
 * Where what goes on in a picture lies, top to bottom: a room's drawing, or
 * outdoors from `skyTop`, the highest its sky may reach, to the floor
 * everything stands on.
 */
export function pictureBand(
  art: {
    top: readonly string[] | string;
    name: string;
    focus: number | null;
  },
  skyTop: number,
): readonly [number, number] | null {
  if (typeof art.top === "string") return roomBand(art.name);
  return [Math.min(art.focus ?? Infinity, skyTop, OUTDOOR_FLOOR), OUTDOOR_FLOOR];
}

/**
 * Outdoors, the highest the sun or moon may sit so that everything from it
 * down to the ground fits the open page, or null when it already does. Rounded
 * so small changes in the measure don't redraw the picture.
 */
export function skyFloor(
  size: { width: number; height: number },
  bottom: number,
  openTop: number,
  focus: number | null,
  frame: PictureFrame = liftedFrame(size, bottom),
): number | null {
  const { scale } = frame;
  const room = (bottom - openTop) / scale - SKY_MARGIN;
  const floor = Math.ceil((OUTDOOR_FLOOR - room) / 4) * 4;
  return focus != null && focus < floor && floor < OUTDOOR_FLOOR ? floor : null;
}

/** Clear sky kept between the words and the sun or moon, in the picture's units. */
const SKY_MARGIN = 12;

/**
 * How far down a picture moves so what goes on in it sits in the middle of
 * the open page, between the words and the foot, rather than behind the words
 * (owner, 2026-12-16). Never up, and never so far that the drawing reaches
 * past the foot. Where the open page is too short for it, its top still clears
 * the words and the switch, and its floor passes behind the foot (owner,
 * 2026-12-18, replacing resting on the foot, which put a window behind the
 * switch).
 */
export function pictureDrop(
  size: { width: number; height: number },
  bottom: number,
  openTop: number,
  band: readonly [number, number],
  frame: PictureFrame = liftedFrame(size, bottom),
): number {
  const { pictureHeight, scale, sceneTop } = frame;
  const bandTop = sceneTop + band[0] * scale;
  const bandBottom = sceneTop + band[1] * scale;
  if (bandBottom - bandTop > pictureHeight - openTop) return Math.max(0, openTop - bandTop);
  const centered = (openTop + pictureHeight) / 2 - (bandTop + bandBottom) / 2;
  return Math.max(0, Math.min(centered, pictureHeight - bandBottom));
}
