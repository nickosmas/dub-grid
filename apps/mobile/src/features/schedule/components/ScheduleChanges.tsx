import Ionicons from "@expo/vector-icons/Ionicons";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  describeScheduleChangesLine,
  getCompactScheduleDateParts,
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
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { useScheduleChanges } from "../lib/useScheduleChanges";
import { ShiftChangeCard } from "./ShiftChangeView";

function DayTile({ date }: { date: string }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { weekdayLabel, dayLabel } = getCompactScheduleDateParts(date);
  return (
    <View style={styles.dateTile}>
      <Text fit="fixed" style={styles.dateWeekday}>
        {weekdayLabel}
      </Text>
      <Text fit="fixed" style={styles.dateDay}>
        {dayLabel}
      </Text>
    </View>
  );
}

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
  renderDay: (day: T) => ReactNode;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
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
            {renderDay(day)}
          </Fragment>
        );
      })}
    </View>
  );
}

/** One changed day's Before and After beside its date, as What changed and a shift change alert show it. */
export function ShiftChangeDay({ date, change }: { date: string; change: ShiftChange }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <View style={styles.day}>
      <DayTile date={date} />
      <View style={styles.dayBody}>
        <ShiftChangeCard change={change} />
      </View>
    </View>
  );
}

/** One changed day: its Before and After, or only what happened when the organization hides what it was. */
function ChangedDay({ entry }: { entry: MobileScheduleEntry }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const kind = scheduleChangeKind(entry.change);
  const time = getScheduleEntryTimeRange(entry);
  const shiftChange = entry.change?.shiftChange ?? null;
  if (shiftChange && shiftChange.kind !== "none") {
    return <ShiftChangeDay change={shiftChange} date={entry.date} />;
  }
  const word =
    kind === "added"
      ? { text: "New", color: mobileColors.successText }
      : kind === "removed"
        ? { text: "Removed", color: mobileColors.dangerText }
        : { text: "Changed", color: mobileColors.warningText };

  return (
    <View style={styles.day}>
      <DayTile date={entry.date} />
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
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { entries, markSeen, timeZone } = useScheduleChanges();
  const [shown, setShown] = useState<MobileScheduleEntry[] | null>(null);
  const line = describeScheduleChangesLine(entries, timeZone);

  const open = () => {
    setShown(entries);
    markSeen(entries);
  };

  return (
    <>
      {line ? (
        <PressableRow
          accessibilityLabel={`Your schedule changed. ${line}`}
          accessibilityRole="button"
          onPress={open}
          style={styles.line}
        >
          <View style={styles.lineIcon}>
            <Ionicons color={mobileColors.textInverse} name="calendar" size={20} />
          </View>
          <View style={styles.lineCopy}>
            <Text style={styles.lineTitle}>Your schedule changed</Text>
            <Text style={styles.lineDetail}>{line}</Text>
          </View>
          <Ionicons color={mobileColors.textSubtle} name="chevron-forward" size={18} />
        </PressableRow>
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
          days={shown ?? []}
          renderDay={(entry) => <ChangedDay entry={entry} />}
          todayDate={getIsoDateInTimeZone(new Date(), timeZone)}
        />
      </BottomSheetModal>
    </>
  );
}

const createStyles = (mobileColors: MobileColors) =>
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
      backgroundColor: mobileColors.surface,
      padding: mobileSpace.lg,
    },
    dateTile: {
      minWidth: 44,
      alignSelf: "flex-start",
      alignItems: "center",
      borderRadius: mobileRadii.control,
      borderCurve: "continuous",
      borderWidth: 1,
      borderColor: mobileColors.tileBorder,
      backgroundColor: mobileColors.surfaceMuted,
      paddingHorizontal: mobileSpace.sm,
      paddingVertical: mobileSpace.xs,
    },
    dateWeekday: {
      ...mobileTextWeighted("caption", "semibold"),
      color: mobileColors.textSecondary,
    },
    dateDay: {
      ...mobileTextWeighted("bodyStrong", "bold"),
      color: mobileColors.textPrimary,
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
