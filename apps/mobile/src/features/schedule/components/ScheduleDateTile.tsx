import { useMemo } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useIsInsideSheet } from "../../../shared/layout/insideSheet";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileElevation,
  mobileOnAccent,
  mobileRadius,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { getScheduleDateTileParts } from "../lib/schedule";

/**
 * The width and height Home's Your Week rows reserve for their day label, and
 * the skeleton that stands in for it.
 */
export const SCHEDULE_DATE_TILE_MIN_WIDTH = 60;
export const SCHEDULE_DATE_TILE_MIN_HEIGHT = 68;

/** The tile's corner; Home's and the detail's shift cards curve around it. */
export const SCHEDULE_DATE_TILE_RADIUS = mobileRadius.md;

/** The tile's box, for skeletons that stand in for it. */
export const SCHEDULE_DATE_TILE_FRAME = {
  alignSelf: "flex-start",
  flexShrink: 0,
  minWidth: 52,
  borderWidth: 1,
  borderRadius: SCHEDULE_DATE_TILE_RADIUS,
  borderCurve: "continuous",
  alignItems: "center",
  justifyContent: "center",
  paddingHorizontal: mobileSpace.sm,
  paddingVertical: mobileSpace.xs,
} as const satisfies ViewStyle;

/**
 * The one date tile in the app (owner, 2026-12-22), the web's `DateTile` too:
 * a white box with a fine edge and a soft shadow (dark gray in dark), the
 * weekday or month small over the day. Today is marked only by its day number
 * in red. Outside this week
 * it reads month over day, with the year under it more than 6 months away
 * (owner, 2026-12-08). Home's shift card, Shift detail, request tickets and
 * What changed all draw it, so a date reads the same everywhere. Fixed text:
 * the tile is chrome and holds its shape at any OS text size.
 */
export function ScheduleDateTile({
  date,
  todayDate,
  todayTestID,
  monthShown = false,
  tone = "card",
}: {
  date: string;
  /** Today in the organization; null keeps weekday over day. */
  todayDate: string | null;
  todayTestID?: string;
  /** The surface already names the month, so the tile keeps the weekday. */
  monthShown?: boolean;
  /**
   * "onPanel": on a gray panel, where a dark box takes the card's own fill.
   * "onAccent": on Home's blue shift card, where red can't mark today.
   */
  tone?: "card" | "onPanel" | "onAccent";
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const insideSheet = useIsInsideSheet();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const parts = getScheduleDateTileParts(date, todayDate, { monthShown });
  const onAccent = tone === "onAccent";
  const isToday = !onAccent && date === todayDate;

  return (
    <View
      accessibilityLabel={parts.accessibilityLabel}
      style={[
        styles.tile,
        insideSheet && styles.tileInSheet,
        tone === "onPanel" && styles.tileOnPanel,
        onAccent && styles.tileOnAccent,
      ]}
      testID={isToday ? todayTestID : undefined}
    >
      <Text fit="fixed" style={[styles.top, onAccent && styles.topOnAccent]}>
        {parts.topLabel}
      </Text>
      <Text
        fit="fixed"
        style={[styles.day, onAccent && styles.dayOnAccent, isToday && styles.dayToday]}
      >
        {parts.dayLabel}
      </Text>
      {parts.yearLabel ? (
        <Text fit="fixed" style={[styles.year, onAccent && styles.topOnAccent]}>
          {parts.yearLabel}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    tile: {
      ...SCHEDULE_DATE_TILE_FRAME,
      ...mobileElevation("raised", isDark),
      borderColor: mobileColors.border,
      backgroundColor: isDark ? mobileColors.surfaceSecondary : mobileColors.surface,
    },
    // Nothing in a sheet casts a shadow; the fine edge draws the box.
    tileInSheet: {
      ...mobileElevation("flat", isDark),
      boxShadow: [],
    },
    tileOnPanel: {
      backgroundColor: mobileColors.surface,
    },
    tileOnAccent: {
      ...mobileElevation("flat", isDark),
      boxShadow: [],
      borderColor: mobileOnAccent.hairline,
      backgroundColor: mobileOnAccent.fill,
    },
    top: {
      ...mobileText.micro,
      color: mobileColors.textSubtle,
    },
    topOnAccent: {
      color: mobileOnAccent.tertiary,
    },
    day: {
      ...mobileText.screenTitle,
      color: mobileColors.textPrimary,
    },
    dayOnAccent: {
      color: mobileColors.textInverse,
    },
    dayToday: {
      color: mobileColors.todayText,
    },
    year: {
      ...mobileText.micro,
      color: mobileColors.textSubtle,
    },
  });
