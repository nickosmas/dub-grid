import {
  Easing,
  withTiming,
  type EntryAnimationsValues,
  type ExitAnimationsValues,
  type LayoutAnimation,
} from "react-native-reanimated";
import { mobileEasingCurve } from "../../../shared/theme/tokens";

/** How small the week starts as it leaves the pill, from its top edge. */
export const PILL_GROW_FROM = 0.9;

const MAX_SLIDE = 120;
const GROW = Easing.bezier(...mobileEasingCurve("standard"));

/**
 * Where the week starts as it grows out of the pill: moved down to the pill's
 * top, a little smaller, unseen.
 */
export function pillStart(pillTop: number, top: number) {
  "worklet";
  return { translateY: pillTop - top, scale: PILL_GROW_FROM, opacity: 0 };
}

/**
 * The opened week growing up out of the pill (owner, 2026-12-15). `pillTop`
 * is the pill's top in window coordinates; the view takes `transformOrigin:
 * "top"` so it grows from the edge that leaves the pill. With no pill
 * measured, or with motion reduced (`durationMs` 0), it simply appears.
 */
export function growFromPill(pillTop: number | null, durationMs: number) {
  return (values: EntryAnimationsValues): LayoutAnimation => {
    "worklet";
    if (pillTop == null || durationMs === 0) {
      return {
        initialValues: { opacity: 0 },
        animations: { opacity: withTiming(1, { duration: durationMs }) },
      };
    }
    const start = pillStart(pillTop, values.targetGlobalOriginY);
    const timing = { duration: durationMs, easing: GROW };
    return {
      initialValues: {
        opacity: start.opacity,
        transform: [{ translateY: start.translateY }, { scale: start.scale }],
      },
      animations: {
        opacity: withTiming(1, timing),
        transform: [{ translateY: withTiming(0, timing) }, { scale: withTiming(1, timing) }],
      },
    };
  };
}

/**
 * The switch sliding from where it last stood as the header above it grows or
 * shrinks between the calm page and its open week. It stays put on a first
 * look, with motion reduced, or after a move too far to be that.
 */
export function slideFrom(lastTop: number | null, durationMs: number) {
  return (values: EntryAnimationsValues): LayoutAnimation => {
    "worklet";
    const by = lastTop == null || durationMs === 0 ? 0 : lastTop - values.targetGlobalOriginY;
    const from = Math.abs(by) > MAX_SLIDE ? 0 : by;
    return {
      initialValues: { transform: [{ translateY: from }] },
      animations: {
        transform: [{ translateY: withTiming(0, { duration: durationMs, easing: GROW }) }],
      },
    };
  };
}

/** The week folding back down into the pill: `growFromPill` run backwards. */
export function foldIntoPill(pillTop: number | null, durationMs: number) {
  return (values: ExitAnimationsValues): LayoutAnimation => {
    "worklet";
    if (pillTop == null || durationMs === 0) {
      return {
        initialValues: { opacity: 1 },
        animations: { opacity: withTiming(0, { duration: durationMs }) },
      };
    }
    const end = pillStart(pillTop, values.currentGlobalOriginY);
    const timing = { duration: durationMs, easing: GROW };
    return {
      initialValues: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
      animations: {
        opacity: withTiming(end.opacity, timing),
        transform: [
          { translateY: withTiming(end.translateY, timing) },
          { scale: withTiming(end.scale, timing) },
        ],
      },
    };
  };
}
