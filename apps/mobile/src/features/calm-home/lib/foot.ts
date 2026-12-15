import { createContext, useContext, useSyncExternalStore } from "react";
import { bottomRow } from "../art/shape-contrast";
import { DARK_DIM, SCENE_HEIGHT, SCENE_WIDTH, mixHex, type CalmDark } from "./scene";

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
 * grows out of and folds back into.
 */
export function createCalmMarks() {
  return { foot: windowMark(), open: windowMark(), team: windowMark(), pill: windowMark() };
}

export type CalmMarks = ReturnType<typeof createCalmMarks>;

/**
 * Home's marks. A day page pushed over Home keeps its own (`CalmMarksContext`),
 * so its picture never moves Home's still mounted under it.
 */
const homeMarks = createCalmMarks();
export const CalmMarksContext = createContext<CalmMarks>(homeMarks);
export const useCalmMarks = () => useContext(CalmMarksContext);

export const setCalmTeamTop = homeMarks.team.set;
export const useCalmTeamTop = homeMarks.team.use;

/** Clear space between the picture's foot and the pill. */
export const FOOT_CLEARANCE = 8;

/**
 * The picture drawn down to `bottom`, and under it its last row stretched to
 * the foot of the screen, as wide as the picture is drawn, so the ground runs
 * on without a seam.
 */
export function liftedFrame(size: { width: number; height: number }, bottom: number) {
  const pictureHeight = Math.max(bottom, 0);
  const scale = Math.max(size.width / SCENE_WIDTH, pictureHeight / SCENE_HEIGHT);
  const width = SCENE_WIDTH * scale;
  return {
    pictureHeight,
    groundHeight: size.height - pictureHeight,
    width,
    left: (size.width - width) / 2,
  };
}

/** The picture's last row alone, to stretch under it. */
export function bottomRowOf(markup: string): string {
  return markup.replace(
    `viewBox="0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}"`,
    `viewBox="0 ${SCENE_HEIGHT - 1} ${SCENE_WIDTH} 1"`,
  );
}

/**
 * What the pill sits on: the picture's last row, stretched under the foot,
 * dimmed as the dark theme dims the whole picture.
 */
export function footGround(markup: string, dark: CalmDark | null): string[] {
  const row = [...new Set(bottomRow(markup))];
  return dark ? row.map((color) => mixHex(color, "#000000", DARK_DIM)) : row;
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
 * How far down a room's picture moves so what goes on in it sits in the middle
 * of the open page, between the switch and the foot, rather than behind the
 * words. Never up, and never so far that the drawing reaches past the foot;
 * where the open page is too short for it, it rests on the foot instead.
 */
export function roomDrop(
  size: { width: number; height: number },
  bottom: number,
  openTop: number,
  band: readonly [number, number],
): number {
  const { pictureHeight } = liftedFrame(size, bottom);
  const scale = Math.max(size.width / SCENE_WIDTH, pictureHeight / SCENE_HEIGHT);
  const sceneTop = pictureHeight - SCENE_HEIGHT * scale;
  const bandTop = sceneTop + band[0] * scale;
  const bandBottom = sceneTop + band[1] * scale;
  const centered = (openTop + pictureHeight) / 2 - (bandTop + bandBottom) / 2;
  return Math.max(0, Math.min(centered, pictureHeight - bandBottom));
}
