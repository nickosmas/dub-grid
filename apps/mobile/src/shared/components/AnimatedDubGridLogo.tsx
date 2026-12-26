import { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import {
  BRAND_ANIMATED_LOGO_SIZE,
  BRAND_MOTION_DURATION,
  brandMotionFrames,
  brandRestFrame,
  type BrandAnimation,
} from "@dubgrid/design-tokens";
import { layoutBrandLoop, type BrandFrameImage, type BrandTrack } from "../lib/brand-frame-layout";
import { useMotionPreference } from "../motion/useMotionPreference";
import { useMobileColors } from "../providers/ThemeModeProvider";
import { useBrandMarkColors } from "./BrandMark";

const IMAGES: Record<BrandFrameImage, number> = {
  card: require("../../../assets/images/brand-mark-card.png"),
  halo: require("../../../assets/images/brand-mark-halo.png"),
  "halo-side": require("../../../assets/images/brand-mark-halo-side.png"),
};
const REST = brandRestFrame();
/** Two samples a frame at 60 frames a second, so ProMotion screens get their own. */
const SAMPLES_PER_SECOND = 120;

function LogoPiece({ track, sample }: { track: BrandTrack; sample: SharedValue<number> }) {
  const { x, y, scale, opacity, tint } = track;
  const style = useAnimatedStyle(() => {
    const at = Math.min(opacity.length - 1, Math.floor(sample.value));
    return {
      opacity: opacity[at],
      tintColor: tint[at],
      transform: [{ translateX: x[at]! }, { translateY: y[at]! }, { scale: scale[at]! }],
    };
  });
  return (
    <Animated.Image
      source={IMAGES[track.image]}
      style={[styles.piece, { width: track.width, height: track.height }, style]}
    />
  );
}

/** Loops `tracks` on the UI thread from the rest frame. */
function MovingLogo({ tracks, duration }: { tracks: BrandTrack[]; duration: number }) {
  const sample = useSharedValue(0);
  const samples = tracks[0]?.opacity.length ?? 0;
  useEffect(() => {
    sample.value = 0;
    sample.value = withRepeat(
      withTiming(samples, { duration: duration * 1000, easing: Easing.linear }),
      -1,
    );
    return () => cancelAnimation(sample);
  }, [duration, sample, samples]);
  return (
    <>
      {tracks.map((track) => (
        <LogoPiece key={track.key} sample={sample} track={track} />
      ))}
    </>
  );
}

/**
 * The full-screen loading mark, looping `animation` in a `size` square. Its
 * rest frame is the native launch image (`npm run icons`), so the splash
 * hands off without a seam. The gaps are painted in `surfaceColor`, which
 * must be the plain color behind the mark (the screen background by default).
 * Spec: `blueprint/reference/stack-logo-animations.md`.
 */
export function AnimatedDubGridLogo({
  animation = "breathe",
  size = BRAND_ANIMATED_LOGO_SIZE,
  surfaceColor,
}: {
  animation?: BrandAnimation;
  size?: number;
  surfaceColor?: string;
}) {
  const { enabled } = useMotionPreference();
  const colors = useBrandMarkColors();
  const mobileColors = useMobileColors();
  const surface = surfaceColor ?? mobileColors.background;
  const duration = BRAND_MOTION_DURATION[animation];
  const tracks = useMemo(
    () =>
      layoutBrandLoop(
        enabled ? brandMotionFrames[animation] : () => REST,
        duration,
        enabled ? Math.round(duration * SAMPLES_PER_SECOND) : 1,
        size,
        colors,
        surface,
      ),
    [animation, colors, duration, enabled, size, surface],
  );

  return (
    <View
      accessibilityIgnoresInvertColors
      accessibilityLabel="DubGrid logo"
      accessibilityRole="image"
      style={{ width: size, height: size }}
    >
      <MovingLogo duration={duration} tracks={tracks} />
    </View>
  );
}

const styles = StyleSheet.create({
  piece: {
    position: "absolute",
    left: 0,
    top: 0,
  },
});
