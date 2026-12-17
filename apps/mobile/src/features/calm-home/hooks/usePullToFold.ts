import { useEffect, useMemo, useRef } from "react";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import { useCalmMarks } from "../lib/foot";
import { choosePull, foldsOnRelease, pulledBy } from "../lib/pull-to-fold";
import { TURN_SPRING } from "../lib/turn";

/**
 * Pulling down at the top of the opened week folds it back into the pill: the
 * week follows the finger as the picture sharpens behind it (owner,
 * 2026-12-17), and let go it carries on at the finger's speed. The chevron does
 * the same for anyone who doesn't drag. `onFold` is null where no week is open.
 */
export function usePullToFold(onFold: (() => void) | null, travel: SharedValue<number>) {
  const { scrolled, turn } = useCalmMarks();
  const start = useSharedValue({ x: 0, y: 0 });
  const pulledAtStart = useSharedValue(0);
  const isPulling = useSharedValue(false);

  // Screens pass a fresh arrow each render, and a new gesture would drop the drag.
  const foldRef = useRef(onFold);
  useEffect(() => {
    foldRef.current = onFold;
  }, [onFold]);

  const isOpen = onFold != null;
  return useMemo(() => {
    const fold = () => foldRef.current?.();
    return Gesture.Pan()
      .enabled(isOpen)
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
        // Taken mid-way, it stays under the finger.
        pulledAtStart.value = 1 - turn.value;
      })
      .onUpdate((event) => {
        "worklet";
        turn.value = 1 - pulledBy(event.translationY, travel.value, pulledAtStart.value);
      })
      .onFinalize((event, isDone) => {
        "worklet";
        if (!isPulling.value) return;
        isPulling.value = false;
        const folds = isDone && foldsOnRelease(1 - turn.value, event.velocityY);
        turn.value = withSpring(folds ? 0 : 1, {
          ...TURN_SPRING,
          velocity: -event.velocityY / Math.max(travel.value, 1),
        });
        if (folds) runOnJS(fold)();
      });
  }, [isOpen, isPulling, pulledAtStart, scrolled, start, travel, turn]);
}
