/** How far a finger pulls the opened week down for it to be fully folded, in points. */
export const PULL_TRAVEL = 380;
/** Past a little over a fifth of the way, letting go folds it; short of that it springs back. */
const FOLD_AT = 0.22;
/** A flick this fast (points a second) folds it however short. */
const FOLD_VELOCITY = 800;
/** Travel before the pull takes over: under the 10 points at which iOS starts to scroll. */
const TAKE_AT = 8;
const SLIP = 12;

export type PullChoice = "wait" | "take" | "leave";

/**
 * Whose drag this is as it begins: the week's own only when it starts at the
 * top of the page and goes down; anything else is the page scrolling, or a
 * sideways slip.
 */
export function choosePull(dx: number, dy: number, scrolled: number): PullChoice {
  "worklet";
  if (scrolled > 1 || dy < -4 || Math.abs(dx) > SLIP) return "leave";
  return dy >= TAKE_AT && dy > Math.abs(dx) ? "take" : "wait";
}

/** How folded the week is, 0 to 1, once pulled `dy` points. */
export function pulledBy(dy: number): number {
  "worklet";
  return Math.min(1, Math.max(0, dy / PULL_TRAVEL));
}

/** Whether letting go folds the week back into the pill. */
export function foldsOnRelease(pulled: number, velocity: number): boolean {
  "worklet";
  if (velocity < -FOLD_VELOCITY) return false;
  return pulled > FOLD_AT || (pulled > 0 && velocity > FOLD_VELOCITY);
}
