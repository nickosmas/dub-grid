import { memo, useMemo } from "react";
import { View } from "react-native";
import { Pressable } from "../../../shared/components/Pressable";
import { Text } from "../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { createStyles } from "../screens/scheduleScreenStyles";

export type MonthDayCellDay = {
  date: string;
  dayLabel: string;
  isToday: boolean;
  isSelected: boolean;
  isCurrentMonth?: boolean;
};

type MonthDayCellProps = {
  day: MonthDayCellDay;
  /** Human-readable date, e.g. "Today, Apr 16" — see the label below. */
  dateLabel: string;
  /** The person works a shift that day, marked with a dot under the date. */
  isScheduled?: boolean;
  /** Given the cell's date, so one stable handler serves every cell. */
  onPress: (date: string) => void;
  // The week-swipe strip always keeps the previous/next week mounted
  // off-screen (clipped horizontally) so a swipe can start instantly. Those
  // copies duplicate a week that's already accessible in the full month
  // grid, so they're excluded from the accessibility tree.
  accessible?: boolean;
  /** Split, each week's height, so the month fills the list pane as in Calendar. */
  minHeight?: number;
  /** False in a single week, where the red weekday above marks today instead. */
  marksToday?: boolean;
};

// Shared by the week strip's single row and the full month grid so the
// highlight is always the same circle, in the same place, at the same size.
export const MonthDayCell = memo(function MonthDayCell({
  day,
  dateLabel,
  isScheduled = false,
  onPress,
  accessible = true,
  minHeight,
  marksToday = true,
}: MonthDayCellProps) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  const isRedToday = day.isToday && marksToday;

  return (
    <Pressable
      // `day.date` is a raw ISO string; screen readers announce it digit by
      // digit ("Select date 2026-08-03"). Speak it the way the UI reads it.
      accessibilityLabel={
        accessible ? `Select ${dateLabel}${isScheduled ? ", you're scheduled" : ""}` : undefined
      }
      accessibilityRole={accessible ? "button" : undefined}
      accessibilityState={accessible ? { selected: day.isSelected } : undefined}
      android_ripple={{ color: mobileColors.rippleNeutral, borderless: true }}
      onPress={() => onPress(day.date)}
      style={[styles.monthCalendarDaySlot, minHeight != null && { minHeight }]}
    >
      <View
        style={[
          styles.dateHighlightCircle,
          day.isSelected && !isRedToday && styles.dateHighlightSelected,
          day.isSelected && isRedToday && styles.dateHighlightTodaySelected,
          day.isCurrentMonth === false && styles.dateHighlightOutsideMonth,
        ]}
      >
        <Text
          fit="fixed"
          style={[
            styles.dateHighlightText,
            day.isToday && styles.dateHighlightTextToday,
            isRedToday && styles.dateHighlightTextRed,
            day.isSelected && styles.dateHighlightTextSelected,
          ]}
        >
          {day.dayLabel}
        </Text>
      </View>
      {isScheduled ? (
        <View
          style={[
            styles.dateScheduledDot,
            day.isSelected && styles.dateScheduledDotSelected,
            day.isCurrentMonth === false && styles.dateHighlightOutsideMonth,
          ]}
        />
      ) : null}
    </Pressable>
  );
}, isSameCell);

// A month holds up to 140 cells and the screen rebuilds every `day` object, so
// a day is compared by what it draws.
function isSameCell(previous: MonthDayCellProps, next: MonthDayCellProps): boolean {
  return (
    previous.day.date === next.day.date &&
    previous.day.dayLabel === next.day.dayLabel &&
    previous.day.isToday === next.day.isToday &&
    previous.day.isSelected === next.day.isSelected &&
    previous.day.isCurrentMonth === next.day.isCurrentMonth &&
    previous.dateLabel === next.dateLabel &&
    previous.isScheduled === next.isScheduled &&
    previous.onPress === next.onPress &&
    previous.accessible === next.accessible &&
    previous.minHeight === next.minHeight &&
    previous.marksToday === next.marksToday
  );
}
