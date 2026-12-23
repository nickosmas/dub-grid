import { useMemo } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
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
  minWidth: 52,
  borderRadius: SCHEDULE_DATE_TILE_RADIUS,
  borderCurve: "continuous",
  alignItems: "center",
  justifyContent: "center",
  paddingHorizontal: mobileSpace.sm,
  paddingVertical: mobileSpace.xs,
} as const satisfies ViewStyle;

/**
 * The one date tile in the app (owner, 2026-12-22): a gray box with no edge,
 * the weekday or month small over the day in black. Today is marked only by
 * its weekday in red. Outside this week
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
   * "onPanel": on a gray panel, where the box is white to stand out.
   * "onAccent": on Home's blue shift card, where red can't mark today.
   */
  tone?: "card" | "onPanel" | "onAccent";
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const parts = getScheduleDateTileParts(date, todayDate, { monthShown });
  const onAccent = tone === "onAccent";
  const isToday = !onAccent && date === todayDate;

  return (
    <View
      accessibilityLabel={parts.accessibilityLabel}
      style={[
        styles.tile,
        tone === "onPanel" && styles.tileOnPanel,
        onAccent && styles.tileOnAccent,
      ]}
      testID={isToday ? todayTestID : undefined}
    >
      <Text
        fit="fixed"
        style={[styles.top, onAccent && styles.topOnAccent, isToday && styles.topToday]}
      >
        {parts.topLabel}
      </Text>
      <Text fit="fixed" style={[styles.day, onAccent && styles.dayOnAccent]}>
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

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    tile: {
      ...SCHEDULE_DATE_TILE_FRAME,
      backgroundColor: mobileColors.surfaceSecondary,
    },
    tileOnPanel: {
      backgroundColor: mobileColors.surface,
    },
    tileOnAccent: {
      backgroundColor: mobileOnAccent.fill,
    },
    top: {
      ...mobileText.micro,
      color: mobileColors.textSubtle,
    },
    topOnAccent: {
      color: mobileOnAccent.tertiary,
    },
    topToday: {
      color: mobileColors.todayText,
    },
    day: {
      ...mobileText.screenTitle,
      color: mobileColors.textPrimary,
    },
    dayOnAccent: {
      color: mobileColors.textInverse,
    },
    year: {
      ...mobileText.micro,
      color: mobileColors.textSubtle,
    },
  });
