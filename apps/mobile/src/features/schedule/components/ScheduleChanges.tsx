import { Fragment, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  describeScheduleChangesLine,
  getIsoDateInTimeZone,
  getScheduleEntryTimeRange,
  getScheduleMonthHeadings,
  getScheduleEntryTitle,
  scheduleChangeKind,
  type ShiftChange,
} from "@dubgrid/schedule-core";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { useLastValue } from "../../../shared/hooks/useLastValue";
import { fadeIn } from "../../../shared/motion/entrance";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileMotion,
  mobileRadii,
  mobileSheetCard,
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { useScheduleChanges } from "../lib/useScheduleChanges";
import { ScheduleDateTile } from "./ScheduleDateTile";
import { ShiftChangeCard } from "./ShiftChangeView";
import { AppIcon } from "../../../shared/components/AppIcon";

/**
 * A list of days in date order, each under its month's heading once the list
 * leaves this week, so the weekday tiles never have to name the month.
 */
export function ChangedDayList<T extends { date: string }>({
  days,
  todayDate,
  renderDay,
}: {
  days: readonly T[];
  todayDate: string;
  renderDay: (day: T, todayDate: string) => ReactNode;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const headings = getScheduleMonthHeadings(
    days.map((day) => day.date),
    todayDate,
  );
  return (
    <View style={styles.days}>
      {days.map((day, index) => {
        const heading = headings[index];
        return (
          <Fragment key={day.date}>
            {heading ? (
              <Text accessibilityRole="header" style={styles.monthHeading}>
                {heading}
              </Text>
            ) : null}
            {renderDay(day, todayDate)}
          </Fragment>
        );
      })}
    </View>
  );
}

/** One changed day's Before and After beside its date, as What changed and a shift change alert show it. */
export function ShiftChangeDay({
  date,
  todayDate,
  change,
}: {
  date: string;
  todayDate: string;
  change: ShiftChange;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  return (
    <View style={styles.day}>
      <ScheduleDateTile date={date} monthShown todayDate={todayDate} />
      <View style={styles.dayBody}>
        <ShiftChangeCard change={change} />
      </View>
    </View>
  );
}

/** One changed day: its Before and After, or only what happened when the organization hides what it was. */
function ChangedDay({ entry, todayDate }: { entry: MobileScheduleEntry; todayDate: string }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const kind = scheduleChangeKind(entry.change);
  const time = getScheduleEntryTimeRange(entry);
  const shiftChange = entry.change?.shiftChange ?? null;
  if (shiftChange && shiftChange.kind !== "none") {
    return <ShiftChangeDay change={shiftChange} date={entry.date} todayDate={todayDate} />;
  }
  const word =
    kind === "added"
      ? { text: "New", color: mobileColors.successText }
      : kind === "removed"
        ? { text: "Removed", color: mobileColors.dangerText }
        : { text: "Changed", color: mobileColors.warningText };

  return (
    <View style={styles.day}>
      <ScheduleDateTile date={entry.date} monthShown todayDate={todayDate} />
      <View style={styles.dayBody}>
        <View style={styles.hidden}>
          <View style={styles.titleRow}>
            <Text style={styles.dayTitle}>{getScheduleEntryTitle(entry)}</Text>
            <Text style={[styles.word, { color: word.color }]}>{word.text}</Text>
          </View>
          {time ? (
            <Text style={[styles.time, kind === "removed" && styles.struck]}>{time}</Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/**
 * "Your schedule changed" on Home after a publish that changed your shifts
 * (item 62). It opens What changed, which marks it seen, and goes.
 */
export function ScheduleChangesLine() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const { entries, markSeen, timeZone } = useScheduleChanges();
  const [shown, setShown] = useState<MobileScheduleEntry[] | null>(null);
  const line = describeScheduleChangesLine(entries, timeZone);
  const { d } = useMotionPreference();
  // Kept while the sheet slides away, so it never empties in view.
  const days = useLastValue(shown);

  const open = () => {
    setShown(entries);
    markSeen(entries);
  };

  return (
    <>
      {line ? (
        <Animated.View entering={fadeIn(d(mobileMotion.duration.base))}>
          <PressableRow
            accessibilityLabel={`Your schedule changed. ${line}`}
            accessibilityRole="button"
            onPress={open}
            style={styles.line}
          >
            <View style={styles.lineIcon}>
              <AppIcon color={mobileColors.textInverse} name="calendar" size={20} />
            </View>
            <View style={styles.lineCopy}>
              <Text style={styles.lineTitle}>Your schedule changed</Text>
              <Text style={styles.lineDetail}>{line}</Text>
            </View>
            <AppIcon color={mobileColors.textSubtle} name="forward" size={18} />
          </PressableRow>
        </Animated.View>
      ) : null}
      <BottomSheetModal
        accessibilityLabel="Dismiss what changed"
        debugName="What changed"
        footer={<Button fullWidth label="Done" onPress={() => setShown(null)} tone="primary" />}
        header={<SheetHeader title="What changed" />}
        scrollable
        visible={shown !== null}
        onDismiss={() => setShown(null)}
      >
        <ChangedDayList
          days={days ?? []}
          renderDay={(entry, today) => <ChangedDay entry={entry} todayDate={today} />}
          todayDate={getIsoDateInTimeZone(new Date(), timeZone)}
        />
      </BottomSheetModal>
    </>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    line: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      borderRadius: mobileRadii.card,
      borderCurve: "continuous",
      backgroundColor: mobileColors.surface,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
      ...mobileElevation("card", isDark),
    },
    lineIcon: {
      width: 40,
      height: 40,
      borderRadius: mobileRadii.control,
      borderCurve: "continuous",
      backgroundColor: mobileColors.brand,
      alignItems: "center",
      justifyContent: "center",
    },
    lineCopy: {
      flex: 1,
      minWidth: 0,
    },
    lineTitle: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.textPrimary,
    },
    lineDetail: {
      ...mobileTextWeighted("meta", "regular"),
      color: mobileColors.textSubtle,
    },
    days: {
      gap: mobileSpace.md,
    },
    monthHeading: {
      ...mobileTextWeighted("sectionTitle", "semibold"),
      color: mobileColors.textPrimary,
      paddingTop: mobileSpace.xs,
    },
    day: {
      flexDirection: "row",
      gap: mobileSpace.md,
    },
    hidden: {
      gap: mobileSpace.xs,
      borderRadius: mobileRadii.card,
      borderCurve: "continuous",
      ...mobileSheetCard(mobileColors),
      padding: mobileSpace.lg,
    },
    dayBody: {
      flex: 1,
      minWidth: 0,
    },
    titleRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      gap: mobileSpace.sm,
    },
    dayTitle: {
      ...mobileTextWeighted("bodyStrong", "bold"),
      color: mobileColors.textPrimary,
    },
    word: {
      ...mobileTextWeighted("meta", "semibold"),
    },
    time: {
      ...mobileTextWeighted("body", "regular"),
      color: mobileColors.textSecondary,
    },
    struck: {
      color: mobileColors.textSubtle,
      textDecorationLine: "line-through",
    },
  });
