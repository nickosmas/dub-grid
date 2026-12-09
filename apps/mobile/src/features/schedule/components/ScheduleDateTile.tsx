import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { getScheduleDateTileParts } from "../lib/schedule";

/**
 * The tile's box, shared with the columns that reserve room for it and the
 * skeletons that stand in for it, so none of them drifts from the tile.
 */
export const SCHEDULE_DATE_TILE_MIN_WIDTH = 60;
export const SCHEDULE_DATE_TILE_MIN_HEIGHT = 68;

/**
 * The calendar tile that fronts a day: weekday over day number in a tinted
 * box, filled with the brand colour when the day is today (owner, 2026-11-01:
 * no red dot for today). Outside this week it reads month over day, with the
 * year under it more than 6 months away (owner, 2026-12-08). Home's Your Week rows and the
 * Requests feed's date rail draw the same tile, so a date reads the same
 * wherever a list is grouped by day. Fixed text: the tile is chrome and holds
 * its shape at any OS text size.
 */
export function ScheduleDateTile({
  date,
  todayDate,
  todayTestID,
  size = "regular",
  fill = "tinted",
}: {
  date: string;
  /** Today in the organization; null keeps weekday over day. */
  todayDate: string | null;
  todayTestID?: string;
  /** "compact": the smaller tile a request ticket leads with. */
  size?: "regular" | "compact";
  /** "surface": the card's own fill, for a tile inside a gray panel. */
  fill?: "tinted" | "surface";
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const parts = getScheduleDateTileParts(date, todayDate);
  const isToday = date === todayDate;

  return (
    <View
      accessibilityLabel={parts.accessibilityLabel}
      style={[
        styles.tile,
        size === "compact" && styles.tileCompact,
        fill === "surface" && styles.tileSurface,
        isToday && styles.tileToday,
      ]}
      testID={isToday ? todayTestID : undefined}
    >
      <Text fit="fixed" style={[styles.weekday, isToday && styles.textToday]}>
        {parts.topLabel}
      </Text>
      <Text
        fit="fixed"
        style={[styles.day, size === "compact" && styles.dayCompact, isToday && styles.textToday]}
      >
        {parts.dayLabel}
      </Text>
      {parts.yearLabel ? (
        <Text fit="fixed" style={[styles.year, isToday && styles.textToday]}>
          {parts.yearLabel}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    tile: {
      minWidth: SCHEDULE_DATE_TILE_MIN_WIDTH,
      minHeight: SCHEDULE_DATE_TILE_MIN_HEIGHT,
      borderRadius: mobileRadii.control,
      // A tinted fill with no outline, which reads on a white card and on
      // the grouped page alike.
      backgroundColor: mobileColors.controlNeutralBg,
      alignItems: "center",
      justifyContent: "center",
      gap: mobileSpace.xs,
    },
    weekday: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textSecondary,
    },
    day: {
      ...mobileTextWeighted("title", "bold"),
      color: mobileColors.textSecondary,
    },
    year: {
      ...mobileTextWeighted("caption", "semibold"),
      color: mobileColors.textSecondary,
    },
    tileCompact: {
      minWidth: 48,
      minHeight: 56,
      gap: 0,
    },
    tileSurface: {
      backgroundColor: mobileColors.surface,
    },
    dayCompact: {
      ...mobileTextWeighted("title", "semibold"),
      color: mobileColors.textPrimary,
    },
    tileToday: {
      backgroundColor: mobileColors.brand,
    },
    textToday: {
      color: mobileColors.onBrandText,
    },
  });
