import { useMemo } from "react";
import { ActivityIndicator, View, type StyleProp, type TextStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import type { MobileScheduleRange } from "@dubgrid/contracts";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import { ChromeIconButton } from "../../../shared/components/ChromeIconButton";
import { FitText } from "../../../shared/components/FitText";
import { Text } from "../../../shared/components/Text";
import { getWeekHeading } from "../lib/week-range-label";
import { useHasSideColumn } from "../../../shared/navigation/useHasSideColumn";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { createStyles } from "../screens/scheduleScreenStyles";

export function IconControlButton({
  accessibilityLabel,
  iconName,
  iconSize = 20,
  iconStyle,
  onPress,
}: {
  accessibilityLabel: string;
  iconName: React.ComponentProps<typeof Ionicons>["name"];
  iconSize?: number;
  iconStyle?: StyleProp<TextStyle>;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();

  return (
    <ChromeIconButton accessibilityLabel={accessibilityLabel} onPress={onPress}>
      <Ionicons
        color={mobileColors.textPrimary}
        name={iconName}
        size={iconSize}
        style={iconStyle}
      />
    </ChromeIconButton>
  );
}

export function AlertsChromeButton({ unreadCount }: { unreadCount: number }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <ChromeIconButton
      accessibilityLabel="Open alerts"
      badge={
        <NumericBadge
          count={unreadCount}
          label={`${unreadCount} unread alerts`}
          max={9}
          size="sm"
          style={styles.alertBadge}
          tone="danger"
        />
      }
      onPress={() => router.push("/alerts")}
    >
      <Ionicons color={mobileColors.textPrimary} name="notifications-outline" size={20} />
    </ChromeIconButton>
  );
}

/**
 * Home's header on both homes: the week's name and the week stepper beside
 * the alerts bell, with Today beside the arrows once the week is not this
 * one, then the week's dates and hours. `loading` puts the system's small spinner beside the dates
 * while another week loads, with the page left as it was underneath.
 */
export function WeekNavigatorHeader({
  loading = false,
  todayDate,
  range,
  timeZone,
  hoursLabel = null,
  unreadCount,
  onPreviousWeek,
  onNextWeek,
  onToday,
  controls = true,
}: {
  /** Off beside a split's month, which steps the weeks, and whose bar holds the bell. */
  controls?: boolean;
  loading?: boolean;
  todayDate: string;
  range: MobileScheduleRange;
  timeZone?: string | null;
  /** The week's scheduled hours, "32h scheduled", when there are any. */
  hoursLabel?: string | null;
  unreadCount: number;
  onPreviousWeek: () => void;
  onNextWeek: () => void;
  onToday: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  // On an iPhone Duo the arrows, Today and the bell stand in the side column.
  const sideColumn = useHasSideColumn();
  const steps = controls && !sideColumn;
  const heading = getWeekHeading(range, todayDate, timeZone);
  const meta = [heading.dates, hoursLabel].filter(Boolean).join(" · ");

  // The title and its line sit together in one column, so the buttons'
  // height beside them never pushes the line away from the title.
  return (
    <View style={styles.meWeekHeader}>
      <View style={styles.meWeekHeading}>
        {/* With Today beside the arrows, a week further out ("Dec 27 - Jan 2")
            has less room than its title needs, so the title shrinks to fit
            rather than being cut off. Its line keeps the full height. */}
        <View style={styles.meWeekNavigatorTitleSlot}>
          <FitText
            accessibilityRole="header"
            align="start"
            fit="fixed"
            style={styles.meWeekNavigatorTitle}
          >
            {heading.title}
          </FitText>
        </View>
        <View style={styles.meWeekNavigatorRangeRow}>
          {meta ? (
            <Text fit="fixed" style={styles.meWeekNavigatorRangeLabel}>
              {meta}
            </Text>
          ) : null}
          {loading ? (
            <ActivityIndicator
              accessibilityLabel="Loading week"
              color={mobileColors.textSecondary}
              size="small"
              testID="period-loading"
            />
          ) : null}
        </View>
      </View>
      <View style={styles.meWeekHeaderActions}>
        {steps ? (
          <View style={styles.meWeekNavigatorActions}>
            <View style={styles.meWeekRangeControlGroup}>
              <IconControlButton
                accessibilityLabel="Previous week"
                iconName="chevron-back"
                onPress={onPreviousWeek}
              />
              <IconControlButton
                accessibilityLabel="Next week"
                iconName="chevron-forward"
                onPress={onNextWeek}
              />
              {/* A circular arrow, "return to today", pointing the way this
                  week lies: back from a later week, forward from an earlier
                  one. Ionicons draws only the clockwise arrow, so the
                  backward one is that glyph mirrored. */}
              {heading.isThisWeek ? null : (
                <IconControlButton
                  accessibilityLabel="Today"
                  iconName="refresh-outline"
                  iconStyle={range.startDate > todayDate ? styles.iconControlMirrored : undefined}
                  onPress={onToday}
                />
              )}
            </View>
            <AlertsChromeButton unreadCount={unreadCount} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
