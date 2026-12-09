import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { REQUEST_GLYPH_PATHS } from "@dubgrid/design-tokens";
import type { ShiftRequestBanner, ShiftRequestBannerTone } from "@dubgrid/domain";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileRadius,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";

// The same in both themes, deep enough to carry the white glyph, as the
// schedule's request results are.
const FILL: Record<ShiftRequestBannerTone, string> = {
  gained: "#16A34A",
  changed: "#D97706",
  handed_on: "#737373",
  lost: "#DC2626",
  none: "#737373",
  teammate: "#475569",
  manager: "#D97706",
};
/** A request's status color: the banner's disc and the swap disc share it. */
export function requestToneFill(tone: ShiftRequestBannerTone): string {
  return FILL[tone];
}

const TINT = {
  gained: "successSoft",
  changed: "warningSoft",
  handed_on: "surfaceSecondary",
  lost: "dangerSoft",
  none: "surfaceSecondary",
  teammate: "surfaceSecondary",
  manager: "warningSoft",
} as const satisfies Record<ShiftRequestBannerTone, keyof MobileColors>;

/** What an opened request did, or who it waits on and what answering does. */
export function RequestStatusBanner({ banner }: { banner: ShiftRequestBanner }) {
  const colors = useMobileColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View
      accessible
      accessibilityLabel={`${banner.title}. ${banner.line}`}
      style={[styles.banner, { backgroundColor: colors[TINT[banner.tone]] }]}
      testID="request-status-banner"
    >
      <Svg width={20} height={20} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={11} fill={FILL[banner.tone]} />
        <G
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {REQUEST_GLYPH_PATHS[banner.glyph].map((d) => (
            <Path key={d} d={d} />
          ))}
        </G>
      </Svg>
      <View style={styles.copy}>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>
          {banner.title}
        </Text>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.line}>
          {banner.line}
        </Text>
      </View>
    </View>
  );
}

function createStyles(colors: MobileColors) {
  return StyleSheet.create({
    banner: {
      alignItems: "flex-start",
      borderRadius: mobileRadius.lg,
      flexDirection: "row",
      gap: mobileSpace.sm,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.md,
    },
    copy: { flex: 1, gap: mobileSpace.xs, minWidth: 0 },
    title: { ...mobileText.bodyStrong, color: colors.textPrimary },
    line: { ...mobileText.caption, color: colors.textSecondary },
  });
}
