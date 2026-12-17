import { useEffect, useMemo, useRef } from "react";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { mobileMotion } from "../../../shared/theme/tokens";
import { useCalmMarks } from "../lib/foot";
import { PULL_TRAVEL, choosePull, foldsOnRelease, pulledBy } from "../lib/pull-to-fold";

/**
 * Pulling down at the top of the opened week folds it back into the pill: the
 * week follows the finger as the picture sharpens behind it (owner,
 * 2026-12-17). The chevron does the same for anyone who doesn't drag.
 */
export function usePullToFold(onFold: () => void) {
  const { pulled, scrolled } = useCalmMarks();
  const { timing } = useMotionPreference();
  const settle = useMemo(() => timing("standard", mobileMotion.duration.base), [timing]);
  const start = useSharedValue({ x: 0, y: 0 });
  const isPulling = useSharedValue(false);

  // Screens pass a fresh arrow each render, and a new gesture would drop the drag.
  const foldRef = useRef(onFold);
  useEffect(() => {
    foldRef.current = onFold;
  }, [onFold]);

  const gesture = useMemo(() => {
    const fold = () => foldRef.current();
    return Gesture.Pan()
      .maxPointers(1)
      .manualActivation(true)
      .onTouchesDown((event) => {
        "worklet";
        const touch = event.allTouches[0];
        if (touch) start.value = { x: touch.absoluteX, y: touch.absoluteY };
      })
      .onTouchesMove((event, state) => {
        "worklet";
        const touch = event.allTouches[0];
        if (isPulling.value || !touch) return;
        const choice = choosePull(
          touch.absoluteX - start.value.x,
          touch.absoluteY - start.value.y,
          scrolled.value,
        );
        if (choice === "take") state.activate();
        if (choice === "leave") state.fail();
      })
      .onStart(() => {
        "worklet";
        isPulling.value = true;
      })
      .onUpdate((event) => {
        "worklet";
        pulled.value = pulledBy(event.translationY);
      })
      .onFinalize((event, isDone) => {
        "worklet";
        if (!isPulling.value) return;
        isPulling.value = false;
        if (isDone && foldsOnRelease(pulled.value, event.velocityY)) runOnJS(fold)();
        else pulled.value = withTiming(0, settle);
      });
  }, [isPulling, pulled, scrolled, settle, start]);

  const style = useAnimatedStyle(() => ({
    opacity: 1 - pulled.value,
    transform: [{ translateY: pulled.value * PULL_TRAVEL }],
  }));
  return { gesture, style };
}
