import { useMemo } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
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
  minWidth: 40,
  borderRadius: SCHEDULE_DATE_TILE_RADIUS,
  borderCurve: "continuous",
  borderWidth: 1,
  alignItems: "center",
  justifyContent: "center",
  paddingHorizontal: mobileSpace.sm,
  paddingVertical: mobileSpace.xs,
} as const satisfies ViewStyle;

/**
 * The one date tile in the app (owner, 2026-12-19): a calendar leaf, the card's
 * own fill with a hairline edge, the weekday or month in brand blue over the
 * day. Today fills with the brand color (owner, 2026-11-01). Outside this week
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
  /** "onAccent": on Home's blue shift card, where the brand fill can't mark today. */
  tone?: "card" | "onAccent";
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const parts = getScheduleDateTileParts(date, todayDate, { monthShown });
  const onAccent = tone === "onAccent";
  const isToday = !onAccent && date === todayDate;

  return (
    <View
      accessibilityLabel={parts.accessibilityLabel}
      style={[styles.tile, onAccent && styles.tileOnAccent, isToday && styles.tileToday]}
      testID={isToday ? todayTestID : undefined}
    >
      <Text
        fit="fixed"
        style={[styles.top, onAccent && styles.topOnAccent, isToday && styles.textToday]}
      >
        {parts.topLabel}
      </Text>
      <Text
        fit="fixed"
        style={[styles.day, onAccent && styles.dayOnAccent, isToday && styles.textToday]}
      >
        {parts.dayLabel}
      </Text>
      {parts.yearLabel ? (
        <Text
          fit="fixed"
          style={[styles.year, onAccent && styles.topOnAccent, isToday && styles.textToday]}
        >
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
      borderColor: mobileColors.border,
      backgroundColor: mobileColors.surface,
    },
    tileOnAccent: {
      borderColor: mobileOnAccent.hairline,
      backgroundColor: mobileOnAccent.fill,
    },
    tileToday: {
      borderColor: mobileColors.brand,
      backgroundColor: mobileColors.brand,
    },
    top: {
      ...mobileText.micro,
      color: isDark ? mobileColors.brandLight : mobileColors.brand,
    },
    topOnAccent: {
      color: mobileOnAccent.tertiary,
    },
    day: {
      ...mobileText.sectionTitle,
      color: mobileColors.textPrimary,
    },
    dayOnAccent: {
      color: mobileColors.textInverse,
    },
    year: {
      ...mobileText.micro,
      color: mobileColors.textSecondary,
    },
    textToday: {
      color: mobileColors.onBrandText,
    },
  });
