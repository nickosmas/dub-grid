import { useMemo } from "react";
import { ActivityIndicator, View } from "react-native";
import { router } from "expo-router";
import type { MobileScheduleRange } from "@dubgrid/contracts";
import { NumericBadge } from "../../../shared/components/NumericBadge";
import {
  ChromeButtonGroup,
  type ChromeGroupButton,
} from "../../../shared/components/ChromeButtonGroup";
import { ChromeIconButton } from "../../../shared/components/ChromeIconButton";
import { FitText } from "../../../shared/components/FitText";
import { Text } from "../../../shared/components/Text";
import { getWeekHeading, TODAY_ICON, todayLies } from "../lib/week-range-label";
import { useHasSideColumn } from "../../../shared/navigation/useHasSideColumn";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { createStyles } from "../screens/scheduleScreenStyles";
import { AppIcon } from "../../../shared/components/AppIcon";
import type { AppIconName } from "../../../shared/components/app-icons";

export function IconControlButton({
  accessibilityLabel,
  iconName,
  iconSize = 20,
  onPress,
}: {
  accessibilityLabel: string;
  iconName: AppIconName;
  iconSize?: number;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();

  return (
    <ChromeIconButton accessibilityLabel={accessibilityLabel} onPress={onPress}>
      <AppIcon color={mobileColors.textPrimary} name={iconName} size={iconSize} />
    </ChromeIconButton>
  );
}

/** One glyph in a header's `ChromeButtonGroup`, drawn as `IconControlButton` draws its own. */
export function headerGlyphButton(
  key: string,
  accessibilityLabel: string,
  iconName: AppIconName,
  onPress: () => void,
): ChromeGroupButton {
  return {
    key,
    accessibilityLabel,
    onPress,
    icon: <ChromeGlyph iconName={iconName} />,
  };
}

function ChromeGlyph({ iconName }: { iconName: AppIconName }) {
  const mobileColors = useMobileColors();
  return <AppIcon color={mobileColors.textPrimary} name={iconName} size={20} />;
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
          label={`${unreadCount} new alerts`}
          max={9}
          size="sm"
          style={styles.alertBadge}
          tone="danger"
        />
      }
      onPress={() => router.push("/alerts")}
    >
      <AppIcon color={mobileColors.textPrimary} name="alerts" size={20} />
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
  const heading = getWeekHeading(range, todayDate);
  const meta = [heading.dates, hoursLabel].filter(Boolean).join(" · ");

  // The title and its line sit together in one column, so the buttons'
  // height beside them never pushes the line away from the title.
  return (
    <View style={styles.meWeekHeader}>
      <View style={styles.meWeekHeading}>
        {/* Titles are short ("In 3 weeks"), but one that outgrows the room
            beside the controls shrinks rather than being cut off. Its line
            keeps the full height. */}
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
            <ChromeButtonGroup
              buttons={[
                headerGlyphButton("previous", "Previous week", "back", onPreviousWeek),
                ...(heading.isThisWeek
                  ? []
                  : [
                      headerGlyphButton(
                        "today",
                        "Today",
                        TODAY_ICON[todayLies(range.startDate, todayDate)],
                        onToday,
                      ),
                    ]),
                headerGlyphButton("next", "Next week", "forward", onNextWeek),
              ]}
            />
            <AlertsChromeButton unreadCount={unreadCount} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
