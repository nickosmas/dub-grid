import { StyleSheet, View } from "react-native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { useMobileColors } from "../providers/ThemeModeProvider";
import { mobileRadii, mobileSpace, mobileTextWeighted } from "../theme/tokens";
import { Pressable } from "./Pressable";
import { Text } from "./Text";

/** A compact capsule, so it can sit on a header's second line. */
export const CHROME_TEXT_BUTTON_HEIGHT = 30;

const HAS_LIQUID_GLASS = isLiquidGlassAvailable();

/**
 * A short word as a header control, such as Today: the same Liquid Glass (or
 * tonal fill on Android) as `ChromeIconButton`, as a capsule.
 */
export function ChromeTextButton({
  label,
  accessibilityLabel = label,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const text = (
    <Text fit="fixed" numberOfLines={1} style={[styles.label, { color: mobileColors.textPrimary }]}>
      {label}
    </Text>
  );

  return (
    <View style={styles.frame}>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        android_ripple={
          HAS_LIQUID_GLASS ? undefined : { color: mobileColors.rippleNeutral, borderless: false }
        }
        hitSlop={8}
        onPress={onPress}
        style={
          HAS_LIQUID_GLASS
            ? undefined
            : [styles.capsule, { backgroundColor: mobileColors.controlSecondaryBg }]
        }
      >
        {HAS_LIQUID_GLASS ? (
          <GlassView glassEffectStyle="regular" isInteractive style={styles.capsule}>
            {text}
          </GlassView>
        ) : (
          text
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    height: CHROME_TEXT_BUTTON_HEIGHT,
    flexShrink: 0,
  },
  capsule: {
    height: CHROME_TEXT_BUTTON_HEIGHT,
    borderRadius: mobileRadii.pill,
    paddingHorizontal: mobileSpace.md,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  label: {
    ...mobileTextWeighted("meta", "semibold"),
  },
});
