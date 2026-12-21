import { StyleSheet } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileOnAccent, mobileText, mobileTextWeighted } from "../../../shared/theme/tokens";
import type { HeroTiming } from "../lib/scheduleScreenHelpers";

/**
 * A shift's countdown at the end of its time row: the words quiet, the time
 * bold, "Starts in 6h 5m" and "3h 10m left" (owner, 2026-12-16).
 */
export function HeroCountdown({
  timing,
  inverse = false,
}: {
  timing: HeroTiming;
  /** On the blue card rather than a white one. */
  inverse?: boolean;
}) {
  const mobileColors = useMobileColors();
  const words = [
    styles.words,
    { color: inverse ? mobileOnAccent.secondary : mobileColors.textSecondary },
  ];
  const value = (
    <Text
      style={[
        styles.value,
        { color: inverse ? mobileColors.textInverse : mobileColors.textPrimary },
      ]}
    >
      {timing.value}
    </Text>
  );

  return (
    <Text accessibilityLabel={timing.label} numberOfLines={1} style={[words, styles.slot]}>
      {timing.kind === "startsIn" ? (
        <>
          {"Starts in "}
          {value}
        </>
      ) : (
        <>
          {value}
          {" left"}
        </>
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  words: { ...mobileText.body },
  value: { ...mobileTextWeighted("body", "bold") },
  slot: { flexShrink: 0 },
});
