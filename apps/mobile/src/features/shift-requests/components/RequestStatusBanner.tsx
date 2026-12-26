import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { REQUEST_GLYPH_PATHS } from "@dubgrid/design-tokens";
import type { ShiftRequestBanner } from "@dubgrid/domain";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileRadius,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { requestToneFill, requestToneTint } from "../lib/request-tones";

/** What an opened request did, or who it waits on and what answering does. */
export function RequestStatusBanner({ banner }: { banner: ShiftRequestBanner }) {
  const colors = useMobileColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View
      accessible
      accessibilityLabel={`${banner.title}. ${banner.line}`}
      style={[styles.banner, { backgroundColor: requestToneTint(banner.tone, colors) }]}
      testID="request-status-banner"
    >
      <Svg width={20} height={20} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={11} fill={requestToneFill(banner.tone)} />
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
