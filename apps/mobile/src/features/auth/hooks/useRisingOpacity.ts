import { useMemo } from "react";
import {
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { risingOpacity, topEdgeOpacity } from "../lib/form-keyboard-lift";

const SETTLE_MS = 150;

/** How far the page has moved up, and why. */
export type PageRise = {
  lift: SharedValue<number>;
  liftTarget: SharedValue<number>;
  scrollY: SharedValue<number>;
};

/**
 * The opacity of something at the top of a sign-in page: `room` is how far the
 * keyboard may lift the page before it has to be gone, `top` its distance from
 * the edge it scrolls away under.
 */
export function useRisingOpacity(
  { lift, liftTarget, scrollY }: PageRise,
  { room, top, isPinned = false }: { room: number; top: number; isPinned?: boolean },
): SharedValue<number> {
  const { timing } = useMotionPreference();
  const settling = useMemo(() => timing("standard", SETTLE_MS), [timing]);
  const leaving = useSharedValue(0);
  useAnimatedReaction(
    () => liftTarget.value > room,
    (leaves, was) => {
      if (leaves === was) return;
      const next = leaves ? 1 : 0;
      // Decided before the page moves; eased when the form grows while it is up.
      leaving.value = was !== null && lift.value > 1 ? withTiming(next, settling) : next;
    },
    [room, settling],
  );
  return useDerivedValue(() =>
    Math.min(
      risingOpacity(room, lift.value, leaving.value),
      topEdgeOpacity(isPinned ? top : top - lift.value, scrollY.value),
    ),
  );
}
