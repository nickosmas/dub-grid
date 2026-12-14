import { useSyncExternalStore } from "react";
import { bottomRow } from "../art/shape-contrast";
import { DARK_DIM, SCENE_HEIGHT, SCENE_WIDTH, mixHex, type CalmDark } from "./scene";

/**
 * Where the calm page's foot begins, in window coordinates: the picture ends
 * above it so the pill never covers what is going on in it. Only one calm Home
 * shows at a time, so one value serves both Homes. Null until measured.
 */
let footTop: number | null = null;
const listeners = new Set<() => void>();

export function setCalmFootTop(next: number | null) {
  if (next === footTop) return;
  footTop = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCalmFootTop(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => footTop,
    () => footTop,
  );
}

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
