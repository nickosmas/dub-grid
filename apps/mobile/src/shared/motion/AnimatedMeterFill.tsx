import { useLayoutEffect, useMemo, useRef } from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { DATA_REVEAL_MS } from "./useAnimatedCount";
import { useMotionPreference } from "./useMotionPreference";

export function clampMeterPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/**
 * The horizontal scale a fill drawn at `to` percent starts from so that it
 * shows `from` percent: it then eases to 1. An empty fill has nothing to scale.
 */
export function meterStartScale(from: number, to: number): number {
  return to > 0 ? from / to : 1;
}

/**
 * A meter's fill, `percent` wide. It grows in from empty when it first shows
 * and glides between values after that, decelerating into place; under
 * reduce-motion it is drawn at its value.
 *
 * The fill is laid out at its value and scaled from its left edge, so the
 * movement is a transform on the UI thread. Animating `width` relaid the page
 * on every frame and stalled whenever React was rendering, which is exactly
 * when a meter first shows. The track clips a fill shrinking from a larger
 * value.
 */
export function AnimatedMeterFill({
  percent,
  style,
}: {
  percent: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { enabled, timing } = useMotionPreference();
  const target = clampMeterPercent(percent);
  const shown = useRef(enabled ? 0 : target);
  const scale = useSharedValue(meterStartScale(shown.current, target));
  const config = useMemo(() => timing("emphasizedDecelerate", DATA_REVEAL_MS), [timing]);

  // Before paint, so the new width never shows a frame at full scale.
  useLayoutEffect(() => {
    scale.value = meterStartScale(shown.current, target);
    scale.value = withTiming(1, config);
    shown.current = target;
  }, [config, target, scale]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: scale.value }] }));

  return (
    <Animated.View
      style={[style, { width: `${target}%`, transformOrigin: "left" }, animatedStyle]}
    />
  );
}
