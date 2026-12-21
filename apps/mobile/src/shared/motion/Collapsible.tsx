import { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useMotionPreference } from "./useMotionPreference";
import { mobileMotion } from "../theme/tokens";

/**
 * Animated show/hide for a block of content.
 *
 * Replaces `LayoutAnimation.configureNext`, which is a global, fire-and-forget
 * API: it animates *every* layout change in the next frame, anywhere in the
 * tree, and on Android needs an opt-in flag set at startup. This is scoped to
 * one subtree and needs no global setup.
 *
 * Only a toggle, or content changing size while open, animates. The first
 * measurement puts the block straight at its size, so a section that starts
 * open never grows in from nothing as the page appears. Closing fades the
 * content out quickly, ahead of the height, so no half-clipped row is left
 * sliding up under the edge.
 *
 * ## Children stay mounted
 * Closed means height 0 with `overflow: hidden`, not unmounted. That keeps the
 * content queryable while collapsed (matching how the `LayoutAnimation` version
 * behaved) and avoids re-mounting it, with all the state loss that implies, on
 * every toggle.
 */
export function Collapsible({
  open,
  children,
  style,
  testID,
}: {
  open: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { timing } = useMotionPreference();
  const measured = useRef<number | null>(null);
  const height = useSharedValue(0);
  const shown = useSharedValue(open ? 1 : 0);

  // Built on the JS thread, never inside a worklet: Reanimated serializes a
  // captured non-worklet function as a remote-function *object*, so calling
  // `timing()` on the UI thread throws "timing is not a function (it is
  // Object)". Worklets may only close over the resulting plain config.
  const sizeTiming = useMemo(() => timing("emphasized", mobileMotion.duration.base), [timing]);
  const revealTiming = useMemo(() => timing("standard", mobileMotion.duration.base), [timing]);
  const hideTiming = useMemo(
    () => timing("standardAccelerate", mobileMotion.duration.fast),
    [timing],
  );

  useEffect(() => {
    const size = measured.current;
    if (size != null) height.value = withTiming(open ? size : 0, sizeTiming);
    shown.value = withTiming(open ? 1 : 0, open ? revealTiming : hideTiming);
  }, [height, hideTiming, open, revealTiming, shown, sizeTiming]);

  const onContentLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height;
    const first = measured.current == null;
    if (next === measured.current) return;
    measured.current = next;
    if (!open) return;
    height.value = first ? next : withTiming(next, sizeTiming);
  };

  const containerStyle = useAnimatedStyle(() => ({
    height: height.value,
    opacity: shown.value,
  }));

  return (
    <Animated.View
      // Until the content has been measured the height is 0, so nothing can
      // spill out during the first frame.
      style={[styles.container, containerStyle, style]}
      testID={testID}
    >
      <View
        onLayout={onContentLayout}
        // Absolute so its own height is measured independently of the animated
        // container's, which would otherwise feed back into itself.
        style={styles.measure}
      >
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: "hidden",
  },
  measure: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
  },
});
