import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { getAvatarTone } from "@dubgrid/design-tokens";
import { Text } from "../../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import {
  mobileAvatarText,
  mobileElevation,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../../shared/theme/tokens";
import { getInitials } from "../../../schedule/components/MyScheduleSections";
import {
  addDaysToIsoDate,
  formatCompactScheduleDate,
  formatScheduleTimeRange,
} from "../../../schedule/lib/schedule";
import { getPreviewToday } from "./sample-data";

const AVATAR_SIZE = 40;
const AREA = "Sheltered Care";

const TEAMMATES: ReadonlyArray<{
  id: string;
  name: string;
  shift: string;
  start: string;
  end: string;
}> = [
  { id: "preview-chloe", name: "Chloe Park", shift: "Day Shift", start: "07:00", end: "15:30" },
  { id: "preview-eli", name: "Eli Hart", shift: "Day Shift", start: "07:00", end: "15:30" },
  { id: "preview-quinn", name: "Quinn Moss", shift: "Day Shift", start: "07:00", end: "15:30" },
  { id: "preview-ana", name: "Ana Ruiz", shift: "Evening Shift", start: "15:30", end: "23:00" },
];

/**
 * Who works with you on a day, in the app's card and row styles and its real
 * avatar tones: the team side of the app, which no other slide shows.
 */
export function TeamPreview() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const day = useMemo(() => addDaysToIsoDate(getPreviewToday(), 2), []);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.stage}
    >
      <View style={styles.card}>
        <Text style={styles.title}>Working with you</Text>
        <Text style={styles.subtitle}>{`${formatCompactScheduleDate(day)} · ${AREA}`}</Text>
        {TEAMMATES.map((person, index) => {
          const tone = getAvatarTone(person.id, isDark);
          return (
            <View key={person.id} style={[styles.row, index > 0 && styles.rowDivider]}>
              <View
                style={[
                  styles.avatar,
                  { backgroundColor: tone.backgroundColor, borderColor: tone.borderColor },
                ]}
              >
                <Text fit="fixed" style={[styles.avatarText, { color: tone.textColor }]}>
                  {getInitials(person.name)}
                </Text>
              </View>
              <View style={styles.copy}>
                <Text numberOfLines={1} style={styles.name}>
                  {person.name}
                </Text>
                <Text numberOfLines={1} style={styles.shift}>
                  {`${person.shift} · ${formatScheduleTimeRange(person.start, person.end)}`}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    stage: {
      flex: 1,
      justifyContent: "center",
    },
    card: {
      ...mobileElevation("card", isDark),
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderCurve: "continuous",
      padding: mobileSpace.lg,
    },
    title: {
      ...mobileTextWeighted("cardTitle", "bold"),
      color: mobileColors.textPrimary,
      marginBottom: mobileSpace.xs,
    },
    subtitle: {
      ...mobileText.meta,
      color: mobileColors.textSecondary,
      marginBottom: mobileSpace.sm,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      paddingVertical: mobileSpace.md,
    },
    rowDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.borderSubtle,
    },
    avatar: {
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: AVATAR_SIZE / 2,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarText: mobileAvatarText(AVATAR_SIZE),
    copy: {
      flex: 1,
      minWidth: 0,
    },
    name: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
    shift: {
      ...mobileText.meta,
      color: mobileColors.textSecondary,
    },
  });
