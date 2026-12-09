import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { getScheduleWeekRowParts } from "@dubgrid/schedule-core";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileSpace, mobileTextWeighted, type MobileColors } from "../../../shared/theme/tokens";

const DAY_CIRCLE = 36;

/**
 * A day of Home's week as Calendar labels it: the weekday small above the
 * date, today's date in the brand circle the calendars use, days gone by
 * quieter. Outside this week the month sits under the date, with the year
 * past 6 months. Fixed text: it is chrome and holds its shape at any text size.
 */
export function WeekDayLabel({
  date,
  todayDate,
  isToday = false,
  isPast = false,
  muted = false,
  todayTestID,
}: {
  date: string;
  todayDate: string | null;
  isToday?: boolean;
  isPast?: boolean;
  /** A day with nothing on it, lighter than one with shifts. */
  muted?: boolean;
  todayTestID?: string;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const parts = getScheduleWeekRowParts(date, todayDate);

  return (
    <View style={styles.label} testID={isToday ? todayTestID : undefined}>
      <Text
        fit="fixed"
        style={[styles.weekday, muted && styles.weekdayMuted, isToday && styles.weekdayToday]}
      >
        {parts.weekdayLabel}
      </Text>
      <View style={[styles.circle, isToday && styles.circleToday]}>
        <Text
          fit="fixed"
          style={[
            styles.day,
            isPast && styles.dayPast,
            muted && styles.dayMuted,
            isToday && styles.dayToday,
          ]}
        >
          {parts.dayLabel}
        </Text>
      </View>
      {parts.monthLabel ? (
        <Text fit="fixed" style={[styles.weekday, muted && styles.weekdayMuted]}>
          {parts.monthLabel}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    label: {
      minWidth: 44,
      alignItems: "center",
      gap: mobileSpace.xs,
    },
    weekday: {
      ...mobileTextWeighted("meta", "semibold"),
      letterSpacing: 0.3,
      color: mobileColors.textSecondary,
    },
    weekdayMuted: {
      color: mobileColors.textSubtle,
    },
    weekdayToday: {
      color: mobileColors.brand,
    },
    circle: {
      width: DAY_CIRCLE,
      height: DAY_CIRCLE,
      borderRadius: DAY_CIRCLE / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    circleToday: {
      backgroundColor: mobileColors.brand,
    },
    day: {
      ...mobileTextWeighted("title", "semibold"),
      color: mobileColors.textPrimary,
    },
    dayPast: {
      color: mobileColors.textSecondary,
    },
    dayMuted: {
      color: mobileColors.textSubtle,
    },
    dayToday: {
      color: mobileColors.onBrandText,
    },
  });
