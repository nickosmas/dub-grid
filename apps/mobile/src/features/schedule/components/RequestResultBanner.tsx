import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { REQUEST_GLYPH_PATHS, type RequestGlyph } from "@dubgrid/design-tokens";
import {
  shiftRequestResultTone,
  type ShiftRequestResultKind,
  type ShiftRequestResultLines,
} from "@dubgrid/domain";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileRadius,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";

const GLYPHS: Record<ShiftRequestResultKind, RequestGlyph> = {
  open_shift: "arrow_in",
  taken: "arrow_in",
  swapped: "arrows",
  given: "arrow_out",
  called_off: "minus",
};

// The same in both themes, deep enough to carry the white glyph, as on web.
const FILL = {
  gained: "#16A34A",
  changed: "#D97706",
  handed_on: "#737373",
  lost: "#DC2626",
} as const;
const TINT = {
  gained: "successSoft",
  changed: "warningSoft",
  handed_on: "surfaceSecondary",
  lost: "dangerSoft",
} as const;

function ResultIcon({ kind }: { kind: ShiftRequestResultKind }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={11} fill={FILL[shiftRequestResultTone(kind)]} />
      <G fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        {REQUEST_GLYPH_PATHS[GLYPHS[kind]].map((d) => (
          <Path key={d} d={d} />
        ))}
      </G>
    </Svg>
  );
}

/** What an approved request did to a shift, tinted by whether it gained, changed or lost it. */
export function RequestResultBanner({
  result,
  testID = "shift-detail-request-result",
}: {
  result: ShiftRequestResultLines;
  testID?: string;
}) {
  const colors = useMobileColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View
      accessible
      accessibilityLabel={`${result.title}. ${result.approvedLine}`}
      style={[
        styles.banner,
        { backgroundColor: colors[TINT[shiftRequestResultTone(result.kind)]] },
      ]}
      testID={testID}
    >
      <ResultIcon kind={result.kind} />
      <View style={styles.copy}>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>
          {result.title}
        </Text>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.approved}>
          {result.approvedLine}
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
    approved: { ...mobileText.caption, color: colors.textSecondary },
  });
}
