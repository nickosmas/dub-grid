import Ionicons from "@expo/vector-icons/Ionicons";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Pressable } from "../../../shared/components/Pressable";
import { Text } from "../../../shared/components/Text";
import {
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
} from "../../../shared/theme/tokens";
import type { CalmPillTone } from "../lib/scene";

// Fixed for the app's run: the glass APIs are a property of the OS version.
const HAS_LIQUID_GLASS = isLiquidGlassAvailable();

export const CALM_PILL_HEIGHT = 48;
export const CALM_PILL_ICON_SIZE = 20;
/** Faces in the pill: the shift card's, sized to leave the pill room around them. */
export const CALM_PILL_FACE_SIZE = 28;

/**
 * The one thing at a calm page's foot, just above the tab bar: see-through
 * like the round buttons, Liquid Glass over their frost where the OS has it,
 * in the ink the ground under it reads with (owner, 2026-12-13). Home's names
 * the next shift; a day page's names who worked or is working (owner,
 * 2026-12-15); Requests' opens Past requests (owner, 2026-12-20).
 */
export function CalmPill({
  icon,
  label,
  detail,
  accessory,
  accessibilityLabel,
  tone,
  onPress,
}: {
  /** Drawn before the label, in the pill's ink (owner, 2026-12-20). */
  icon?: (color: string) => ReactNode;
  label: string;
  detail?: string | null;
  /** Drawn before the chevron, such as the faces of who's working. */
  accessory?: ReactNode;
  accessibilityLabel?: string;
  tone: CalmPillTone;
  onPress: () => void;
}) {
  const content = (
    <>
      {icon?.(tone.primary)}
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
    </>
  );
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? (detail ? `${label}, ${detail}` : label)}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        // Liquid Glass draws its own rim; an outline around it showed as a
        // second edge at the rounded ends (owner, 2026-12-17).
        !HAS_LIQUID_GLASS && [
          styles.pillEdge,
          { backgroundColor: tone.fill, borderColor: tone.edge },
        ],
        pressed && styles.pillPressed,
      ]}
    >
      {HAS_LIQUID_GLASS ? (
        <GlassView
          // A new scheme is a new glass: the view doesn't redraw for a changed one.
          key={tone.isLight ? "dark" : "light"}
          colorScheme={tone.isLight ? "dark" : "light"}
          glassEffectStyle="regular"
          isInteractive
          style={[styles.row, styles.glass]}
        >
          {content}
        </GlassView>
      ) : (
        <View style={[styles.row, styles.plain]}>{content}</View>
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
  pillEdge: {
    borderWidth: StyleSheet.hairlineWidth,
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
