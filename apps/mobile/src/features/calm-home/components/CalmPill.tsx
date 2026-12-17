import Ionicons from "@expo/vector-icons/Ionicons";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Pressable } from "../../../shared/components/Pressable";
import { Text } from "../../../shared/components/Text";
import { fadeIn } from "../../../shared/motion/entrance";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import {
  mobileMotion,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
} from "../../../shared/theme/tokens";
import type { CalmPillTone } from "../lib/scene";

// Fixed for the app's run: the glass APIs are a property of the OS version.
const HAS_LIQUID_GLASS = isLiquidGlassAvailable();

export const CALM_PILL_HEIGHT = 48;

/**
 * The one thing at a calm page's foot, just above the tab bar: see-through
 * like the round buttons, Liquid Glass over their frost where the OS has it,
 * in the ink the ground under it reads with (owner, 2026-12-13). Home's names
 * the next shift; a day page's names who worked or is working (owner,
 * 2026-12-15).
 *
 * It fades in by its parts, the glass by its own effect: Liquid Glass first
 * drawn inside a fading view can stay a flat gray for good.
 */
export function CalmPill({
  label,
  detail,
  accessory,
  accessibilityLabel,
  tone,
  onPress,
}: {
  label: string;
  detail?: string | null;
  /** Drawn before the chevron, such as the faces of who's working. */
  accessory?: ReactNode;
  accessibilityLabel?: string;
  tone: CalmPillTone;
  onPress: () => void;
}) {
  const hasGlass = HAS_LIQUID_GLASS && !tone.isSolid;
  const { d } = useMotionPreference();
  const fade = d(mobileMotion.duration.base);
  const [isGlassIn, setGlassIn] = useState(fade === 0);
  useEffect(() => setGlassIn(true), []);
  const content = (
    <Animated.View entering={fadeIn(fade)} style={styles.row}>
      <Text fit="compact" style={[styles.label, { color: tone.primary }]}>
        {label}
      </Text>
      {detail ? (
        <Text fit="compact" style={[styles.detail, { color: tone.secondary }]}>
          {detail}
        </Text>
      ) : null}
      <View style={styles.space} />
      {accessory}
      <Ionicons color={tone.secondary} name="chevron-forward" size={18} />
    </Animated.View>
  );
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? (detail ? `${label}, ${detail}` : label)}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.pill, pressed && styles.pillPressed]}
    >
      <Animated.View
        entering={fadeIn(fade)}
        pointerEvents="none"
        style={[
          styles.fill,
          { backgroundColor: tone.fill },
          // Liquid Glass draws its own rim; ours beside it read as two (owner, 2026-12-17).
          !hasGlass && { borderWidth: StyleSheet.hairlineWidth, borderColor: tone.edge },
        ]}
      />
      {hasGlass ? (
        <GlassView
          // A new scheme is a new glass: the view doesn't redraw for a changed one.
          key={tone.isLight ? "dark" : "light"}
          colorScheme={tone.isLight ? "dark" : "light"}
          glassEffectStyle={
            isGlassIn
              ? { style: "regular", animate: fade > 0, animationDuration: fade / 1000 }
              : "none"
          }
          isInteractive
          style={styles.glass}
        >
          {content}
        </GlassView>
      ) : (
        <View style={styles.plain}>{content}</View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: CALM_PILL_HEIGHT,
    borderRadius: mobileRadii.pill,
    overflow: "hidden",
  },
  fill: {
    ...StyleSheet.absoluteFill,
    borderRadius: mobileRadii.pill,
  },
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.sm,
    paddingLeft: mobileSpace.xl,
    paddingRight: mobileSpace.lg,
  },
  plain: {
    minHeight: CALM_PILL_HEIGHT,
  },
  glass: {
    minHeight: CALM_PILL_HEIGHT,
    borderRadius: mobileRadii.pill,
  },
  pillPressed: {
    opacity: 0.8,
  },
  label: {
    ...mobileTextWeighted("body", "semibold"),
  },
  detail: {
    ...mobileText.body,
    flexShrink: 1,
  },
  space: {
    flex: 1,
  },
});
