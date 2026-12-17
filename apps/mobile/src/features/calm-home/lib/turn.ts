import { Extrapolation, interpolate } from "react-native-reanimated";

/**
 * How far the calm Home has turned from its picture (0) to cards over it (1).
 * One number moves everything between the two: the week's cards, the pill they
 * come out of, and the picture going soft, so they leave and land together
 * however they were set off (a tap, the chevron, a finger).
 */

/** How small the week starts as it leaves the pill, from its top edge. */
export const PILL_GROW_FROM = 0.94;

/**
 * Critically damped, so it starts gently and settles without a bounce, and
 * picks up wherever the last turn, or a finger, left off.
 */
export const TURN_SPRING = { duration: 420, dampingRatio: 1, overshootClamping: true } as const;

/**
 * The pill and the week share one place, so they hand over rather than cross:
 * below this the week is unseen, and the pill comes back only then.
 */
export const PILL_BACK_AT = 0.22;
/** The week is whole by here, well before it lands. */
const WEEK_WHOLE_AT = 0.6;

/**
 * The week on its way between its place and the pill: `travel` points down at
 * 0, and `lift` points up at 1, where a page scrolled before folding had it.
 */
export function weekAt(turn: number, travel: number, lift = 0) {
  "worklet";
  return {
    opacity: interpolate(turn, [PILL_BACK_AT, WEEK_WHOLE_AT], [0, 1], Extrapolation.CLAMP),
    translateY: interpolate(turn, [0, 1], [travel, 0 - lift], Extrapolation.CLAMP),
    scale: interpolate(turn, [0, 1], [PILL_GROW_FROM, 1], Extrapolation.CLAMP),
  };
}
