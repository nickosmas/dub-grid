import { useMemo } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { smoothGradient } from "@dubgrid/design-tokens";
import { useIsDarkMode } from "../providers/ThemeModeProvider";
import {
  mobileSoftGradient,
  mobileSoftGradientStops,
  type SoftGradientKind,
} from "../theme/tokens";

/** Height the `aurora` halo runs to when the caller doesn't say. */
const DEFAULT_AURORA_HEIGHT = 320;

export function GradientBackdrop({
  kind = "brandWash",
  colors: ownColors,
  height,
  style,
}: {
  kind?: SoftGradientKind;
  /** In place of the kind's own colors, on its geometry. */
  colors?: readonly [string, string, string];
  /** A pixel height, or `"100%"` to fill the parent. Defaults per kind. */
  height?: number | `${number}%`;
  style?: StyleProp<ViewStyle>;
}) {
  const isDark = useIsDarkMode();
  const kindColors = useMemo(() => mobileSoftGradientStops(kind, isDark), [kind, isDark]);
  const colors = ownColors ?? kindColors;
  const wash = useMemo(() => smoothGradient(colors, mobileSoftGradient.locations), [colors]);
  const resolvedHeight = height ?? (kind === "aurora" ? DEFAULT_AURORA_HEIGHT : "100%");

  return (
    <LinearGradient
      // Purely decorative, and it sits under real content, so it must never
      // intercept a touch or show up in the accessibility tree.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      colors={wash.colors}
      locations={wash.locations}
      start={mobileSoftGradient.start}
      end={mobileSoftGradient.end}
      style={[styles.backdrop, { height: resolvedHeight }, style]}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
});
