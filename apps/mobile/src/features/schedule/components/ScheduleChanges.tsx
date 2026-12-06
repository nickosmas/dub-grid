import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { capitalizeFirst, DEFAULT_ORGANIZATION_LABELS, singularLabelNoun } from "@dubgrid/domain";
import {
  describeScheduleChangesLine,
  getCompactScheduleDateParts,
  getScheduleEntryTimeRange,
  getScheduleEntryTitle,
  scheduleChangeKind,
  type ShiftChangeFieldKey,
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
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { useScheduleChanges } from "../lib/useScheduleChanges";

function useFieldLabels(): Record<ShiftChangeFieldKey, string> {
  const bootstrap = useBootstrap(useAccessToken()).data;
  const focusArea = capitalizeFirst(
    singularLabelNoun(
      bootstrap?.currentOrg.labels.focusArea ?? DEFAULT_ORGANIZATION_LABELS.focusArea,
    ),
  );
  return { shift: "Shift", job: "Job", time: "Time", focusArea };
}

function ChangedDay({ entry }: { entry: MobileScheduleEntry }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const labels = useFieldLabels();
  const kind = scheduleChangeKind(entry.change);
  const { weekdayLabel, dayLabel } = getCompactScheduleDateParts(entry.date);
  const time = getScheduleEntryTimeRange(entry);
  const fields = entry.change?.fields?.fields ?? [];
  const wasSummary = entry.change?.fields?.wasSummary ?? null;
  const word =
    kind === "added"
      ? { text: "Added", color: mobileColors.successText }
      : kind === "removed"
        ? { text: "Removed", color: mobileColors.dangerText }
        : fields.length === 0 && !wasSummary
          ? { text: "Changed", color: mobileColors.warningText }
          : null;

  return (
    <View style={styles.day}>
      <View style={styles.dateTile}>
        <Text fit="fixed" style={styles.dateWeekday}>
          {weekdayLabel}
        </Text>
        <Text fit="fixed" style={styles.dateDay}>
          {dayLabel}
        </Text>
      </View>
      <View style={styles.dayBody}>
        <View style={styles.titleRow}>
          <Text style={styles.dayTitle}>{getScheduleEntryTitle(entry)}</Text>
          {word ? <Text style={[styles.word, { color: word.color }]}>{word.text}</Text> : null}
        </View>
        {kind === "changed" && fields.length > 0 ? (
          fields.map((field) => (
            <View key={field.key}>
              <Text style={styles.fieldLabel}>{labels[field.key]}</Text>
              <Text style={styles.fieldNow}>{field.now}</Text>
              <Text style={styles.was}>Was {field.was}</Text>
            </View>
          ))
        ) : (
          <>
            {time ? (
              <Text style={[styles.time, kind === "removed" && styles.struck]}>{time}</Text>
            ) : null}
            {kind === "changed" && wasSummary ? (
              <Text style={styles.was}>Was {wasSummary}</Text>
            ) : null}
          </>
        )}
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
        <View style={styles.days}>
          {(shown ?? []).map((entry) => (
            <ChangedDay key={`${entry.employeeId}:${entry.date}`} entry={entry} />
          ))}
        </View>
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
    day: {
      flexDirection: "row",
      gap: mobileSpace.md,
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
      borderColor: mobileColors.border,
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
      gap: mobileSpace.sm,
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
    fieldLabel: {
      ...mobileTextWeighted("caption", "regular"),
      color: mobileColors.textSubtle,
    },
    fieldNow: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.textPrimary,
    },
    was: {
      ...mobileTextWeighted("meta", "regular"),
      color: mobileColors.textSubtle,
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
