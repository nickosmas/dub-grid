import { useMemo, type ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { StyleSheet, View } from "react-native";
import { FitText } from "../../../shared/components/FitText";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import type { HeroTiming } from "../lib/scheduleScreenHelpers";
import { HeroCountdown } from "./HeroCountdown";

const FACT_ICON_SIZE = 20;

type ShiftFactIcon = "area" | "time" | "notes" | "absence";

const FACT_GLYPHS = {
  area: "location-outline",
  time: "time-outline",
  absence: "calendar-clear-outline",
} as const satisfies Record<Exclude<ShiftFactIcon, "notes">, keyof typeof Ionicons.glyphMap>;

/** One fact about a shift on its page: its label over its value, beside its glyph. */
export function ShiftFactRow({
  icon,
  label,
  children,
  testID,
}: {
  icon: ShiftFactIcon;
  label: string;
  /** The value: text, or nodes that lay themselves out. */
  children: ReactNode;
  testID?: string;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const isText = typeof children === "string";

  return (
    <View
      accessibilityLabel={isText ? `${label} ${children}` : undefined}
      style={styles.row}
      testID={testID}
    >
      {icon === "notes" ? (
        // Ionicons has no sticky note.
        <MaterialCommunityIcons
          color={mobileColors.textSecondary}
          name="note-outline"
          size={FACT_ICON_SIZE}
        />
      ) : (
        <Ionicons
          color={mobileColors.textSecondary}
          name={FACT_GLYPHS[icon]}
          size={FACT_ICON_SIZE}
        />
      )}
      <View style={styles.copy}>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.label}>
          {label}
        </Text>
        {isText ? (
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.value}>
            {children}
          </Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

/** When a shift is: its length in the label, its countdown at the end of the time. */
export function ShiftTimeFact({
  hours,
  progressBar,
  timeRange,
  timing,
}: {
  hours: string | null;
  /** The bar of a shift under way, under the time. */
  progressBar?: ReactNode;
  timeRange: string;
  timing: HeroTiming | null;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View accessibilityLabel={`Shift time ${timeRange}`} style={styles.timeFact}>
      <ShiftFactRow icon="time" label={hours ? `Time · ${hours}` : "Time"}>
        <View style={styles.timeRow}>
          <View style={styles.timeSlot}>
            {/* One line always: a long range shrinks to fit beside its countdown. */}
            <FitText align="start" fill style={styles.value}>
              {timeRange}
            </FitText>
          </View>
          {timing ? <HeroCountdown timing={timing} /> : null}
        </View>
      </ShiftFactRow>
      {progressBar ? <View style={styles.underCopy}>{progressBar}</View> : null}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
    },
    copy: {
      flex: 1,
      minWidth: 0,
    },
    label: {
      ...mobileTextWeighted("meta", "regular"),
      color: mobileColors.textSubtle,
    },
    value: {
      ...mobileTextWeighted("rowTitle", "medium"),
      color: mobileColors.textPrimary,
    },
    timeFact: {
      gap: mobileSpace.sm,
    },
    timeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
    },
    timeSlot: {
      flex: 1,
      minWidth: 0,
    },
    underCopy: {
      marginLeft: FACT_ICON_SIZE + mobileSpace.md,
    },
  });
