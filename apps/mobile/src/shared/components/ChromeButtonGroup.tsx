import { Fragment, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import { mobileRadii, mobileSpace } from "../theme/tokens";
import { ICON_CONTROL_SIZE } from "./icon-control-style";
import { Pressable } from "./Pressable";

export type ChromeGroupButton = {
  key: string;
  accessibilityLabel: string;
  onPress: () => void;
  /** The glyph. */
  icon: ReactNode;
};

const HAS_LIQUID_GLASS = isLiquidGlassAvailable();

/**
 * Header icon buttons that belong together, such as the week arrows and
 * Today, as one capsule parted by hairlines: the same Liquid Glass (or tonal
 * fill on Android) as `ChromeIconButton`, in less room than a circle each.
 */
export function ChromeButtonGroup({ buttons }: { buttons: ChromeGroupButton[] }) {
  const mobileColors = useMobileColors();
  const scheme = useIsDarkMode() ? "dark" : "light";
  const segments = buttons.map((button, index) => (
    <Fragment key={button.key}>
      {index > 0 ? (
        <View style={[styles.divider, { backgroundColor: mobileColors.borderSubtle }]} />
      ) : null}
      <Pressable
        accessibilityLabel={button.accessibilityLabel}
        accessibilityRole="button"
        android_ripple={
          HAS_LIQUID_GLASS ? undefined : { color: mobileColors.rippleNeutral, borderless: false }
        }
        hitSlop={{ top: 10, bottom: 10 }}
        onPress={button.onPress}
        style={styles.segment}
      >
        {button.icon}
      </Pressable>
    </Fragment>
  ));

  return HAS_LIQUID_GLASS ? (
    <GlassView
      key={scheme}
      colorScheme={scheme}
      glassEffectStyle="regular"
      isInteractive
      style={styles.capsule}
    >
      {segments}
    </GlassView>
  ) : (
    <View
      style={[styles.capsule, styles.clip, { backgroundColor: mobileColors.controlSecondaryBg }]}
    >
      {segments}
    </View>
  );
}

const styles = StyleSheet.create({
  capsule: {
    height: ICON_CONTROL_SIZE,
    borderRadius: mobileRadii.pill,
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
  },
  // Holds a ripple to the capsule. Never on the glass itself: a clip cuts the
  // rim and shadow it draws to slivers (owner, 2026-12-21).
  clip: {
    overflow: "hidden",
  },
  segment: {
    width: ICON_CONTROL_SIZE,
    height: ICON_CONTROL_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: mobileSpace.xl,
  },
});
