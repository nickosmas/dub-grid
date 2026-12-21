import { Easing, FadeIn, FadeInDown, FadeOut } from "react-native-reanimated";
import { mobileEasingCurve, mobileMotion } from "../theme/tokens";

/**
 * How far content rises as it arrives. A few points reads as arriving;
 * Reanimated's default of 25, on its slow-fast-slow curve, read as content
 * dropping into place and jittered as several sections came in at once.
 */
export const ENTRANCE_RISE = 8;

const ARRIVE = Easing.bezier(...mobileEasingCurve("standard"));
const LEAVE = Easing.bezier(...mobileEasingCurve("standardAccelerate"));

/**
 * Content arriving for the first time: a short rise and fade that decelerates
 * into place. `durationMs` and `delayMs` come through `useMotionPreference().d`
 * so reduce-motion zeroes them.
 */
export function riseIn(durationMs: number, delayMs = 0) {
  return FadeInDown.withInitialValues({ opacity: 0, transform: [{ translateY: ENTRANCE_RISE }] })
    .duration(durationMs)
    .delay(delayMs)
    .easing(ARRIVE);
}

/** Content replacing what was there, such as another week: a quick fade in place. */
export function fadeIn(durationMs: number = mobileMotion.duration.fast) {
  return FadeIn.duration(durationMs).easing(ARRIVE);
}

/** Content going away: a fade that accelerates out, as arriving decelerates in. */
export function fadeOut(durationMs: number = mobileMotion.duration.fast) {
  return FadeOut.duration(durationMs).easing(LEAVE);
}
