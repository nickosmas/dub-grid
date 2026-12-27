import { useCallback, useEffect, useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { useKeyboardHandler, useReanimatedFocusedInput } from "react-native-keyboard-controller";
import {
  runOnUI,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { formKeyboardLift, liftEasing } from "../lib/form-keyboard-lift";

const SETTLE_MS = 250;

/**
 * Raises a sign-in form with the keyboard and lowers it again on the same path.
 * The page is moved rather than scrolled, in one movement as long as the
 * keyboard's own, so closing is opening in reverse and nothing is left to
 * correct once the keyboard has stopped. When the form grows (an error under
 * the fields) or another field takes the focus, it settles into its new place.
 *
 * It never follows the keyboard frame by frame: with a Done bar attached, iOS
 * reports heights along the way that stall and jump, and may end on the height
 * without the bar.
 */
export function useFormKeyboardLift({
  formBottom,
  pageBottom,
  viewportBottom,
  visibleTop,
  margin,
  scrollY,
}: {
  /** The form's end, in window coordinates with the page at rest. */
  formBottom: number;
  /** The end of the page's content, its foot included. */
  pageBottom: number;
  /** Where the scroll view ends. */
  viewportBottom: number;
  visibleTop: number;
  margin: number;
  scrollY: SharedValue<number>;
}): {
  lift: SharedValue<number>;
  /** Where the lift ends with the keyboard up, known before the page moves. */
  liftTarget: SharedValue<number>;
  footRoom: SharedValue<number>;
} {
  const { height } = useWindowDimensions();
  const { input } = useReanimatedFocusedInput();
  const { timing } = useMotionPreference();
  const settling = useMemo(
    () => ({ ...timing("standard", SETTLE_MS), easing: liftEasing }),
    [timing],
  );
  // 0 closed, 1 open.
  const progress = useSharedValue(0);
  const keyboardHeight = useSharedValue(0);
  // Open, or on its way there.
  const isOpen = useSharedValue(false);
  const fieldTop = useSharedValue<number | null>(null);
  const fullLift = useSharedValue(0);
  const fullRoom = useSharedValue(0);
  const liftTarget = useSharedValue(0);

  const aim = useCallback(
    (settle: boolean) => {
      "worklet";
      if (keyboardHeight.value === 0) return;
      const { lift: next, beyond } = formKeyboardLift({
        // Until the field is measured, let the whole form rise.
        fieldTop: (fieldTop.value ?? height) - scrollY.value,
        formBottom: formBottom - scrollY.value,
        keyboardTop: height - keyboardHeight.value,
        visibleTop,
        margin,
      });
      const room = beyond > 0 ? Math.max(0, beyond + viewportBottom - pageBottom) : 0;
      liftTarget.value = next;
      if (settle) {
        fullLift.value = withTiming(next, settling);
        fullRoom.value = withTiming(room, settling);
      } else {
        fullLift.value = next;
        fullRoom.value = room;
      }
    },
    [
      fieldTop,
      formBottom,
      fullLift,
      fullRoom,
      height,
      keyboardHeight,
      liftTarget,
      margin,
      pageBottom,
      scrollY,
      settling,
      viewportBottom,
      visibleTop,
    ],
  );

  const lift = useDerivedValue(() => progress.value * fullLift.value);
  const footRoom = useDerivedValue(() => progress.value * fullRoom.value);

  useAnimatedReaction(
    () => input.value,
    (current) => {
      if (!current) return;
      fieldTop.value = current.layout.absoluteY + scrollY.value + lift.value;
      if (isOpen.value) aim(true);
    },
    [aim],
  );

  const travel = useCallback(
    (height: number, duration: number) => {
      "worklet";
      if (height > 0) {
        // The tallest it has been since it opened, so the Done bar always counts.
        const next = isOpen.value ? Math.max(keyboardHeight.value, height) : height;
        const isTaller = next !== keyboardHeight.value;
        keyboardHeight.value = next;
        if (isTaller || !isOpen.value) aim(progress.value > 0);
      }
      const opens = height > 0;
      if (opens === isOpen.value) return;
      isOpen.value = opens;
      progress.value = withTiming(opens ? 1 : 0, {
        duration: Math.max(0, duration),
        easing: liftEasing,
      });
    },
    [aim, isOpen, keyboardHeight, progress],
  );

  useKeyboardHandler(
    {
      onStart: (event) => {
        "worklet";
        travel(event.height, event.duration);
      },
      onEnd: (event) => {
        "worklet";
        travel(event.height, event.duration);
      },
    },
    [travel],
  );

  // The form grew or shrank with the keyboard up.
  useEffect(() => {
    runOnUI(() => {
      "worklet";
      if (isOpen.value) aim(true);
    })();
  }, [aim, isOpen]);

  return { lift, liftTarget, footRoom };
}
