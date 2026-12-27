import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { buildUpcomingMeScheduleItems, type MeScheduleSegmentItem } from "@dubgrid/schedule-core";
import { getAvatarTone } from "@dubgrid/design-tokens";
import { AvatarFill } from "../../../shared/components/AvatarFill";
import { Text } from "../../../shared/components/Text";
import { WashInk } from "../../../shared/layout/WashInk";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileAvatarText,
  mobileElevation,
  mobileHomeGlass,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { getScheduleItemShiftName, getScheduleItemTypeChip } from "../lib/scheduleScreenChips";
import { JobPill, getInitials } from "./MyScheduleSections";

const AVATAR_SIZE = 40;

/** Who works beside the viewer, each with their job, under a heading. */
export function WorkingWithYou({ people }: { people: MobileScheduleEntry[] }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  return (
    <View style={styles.section}>
      {/* White while it sits over the blue at the top of the wash. */}
      <WashInk initial="light">
        {(tone) => (
          <Text
            accessibilityRole="header"
            style={[
              styles.sectionTitle,
              tone === "blue" && styles.sectionTitleOnBlue,
              tone === "light" && styles.sectionTitleOnPale,
            ]}
          >
            Working with you
          </Text>
        )}
      </WashInk>
      <View style={styles.peopleCard}>
        {people.map((entry, index) => {
          const tone = getAvatarTone(entry.employeeId, isDark, entry.employeeAvatarColor);
          const item = firstItemOf(entry);
          const chip = getScheduleItemTypeChip(mobileColors, isDark, item);
          return (
            <View
              key={entry.employeeId}
              style={[styles.personRow, index > 0 && styles.personRowDivider]}
            >
              <View style={styles.avatar}>
                <AvatarFill size={AVATAR_SIZE} tone={tone} />
                <Text fit="fixed" style={[styles.avatarText, { color: tone.textColor }]}>
                  {getInitials(entry.employeeName)}
                </Text>
              </View>
              {/* The pill drops under the name when both don't fit, so a long
                  job never cuts the name short. */}
              <View style={styles.personCopy}>
                <Text style={styles.personName}>{entry.employeeName}</Text>
                <View style={styles.personJob}>
                  {/* A General shift has no pill: its own name says what they work. */}
                  {chip ? (
                    <JobPill chip={chip} compact />
                  ) : item ? (
                    <Text style={styles.personShift}>{getScheduleItemShiftName(item)}</Text>
                  ) : null}
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function firstItemOf(entry: MobileScheduleEntry): MeScheduleSegmentItem | null {
  return (
    buildUpcomingMeScheduleItems({
      entries: [entry],
      featuredItem: null,
      selectedDate: entry.date,
    })[0] ?? null
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    section: {
      gap: mobileSpace.sm,
    },
    sectionTitle: {
      ...mobileTextWeighted("sectionTitle", "semibold"),
      paddingHorizontal: mobileSpace.sm,
      color: mobileColors.textPrimary,
    },
    sectionTitleOnBlue: {
      color: mobileHomeGlass.text,
    },
    sectionTitleOnPale: {
      color: mobileHomeGlass.inkOnPale,
    },
    peopleCard: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderCurve: "continuous",
      paddingHorizontal: mobileSpace.lg,
      ...mobileElevation("card", isDark),
    },
    personRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      paddingVertical: mobileSpace.md,
    },
    personRowDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.borderSubtle,
    },
    avatar: {
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: AVATAR_SIZE / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarText: {
      ...mobileAvatarText(AVATAR_SIZE),
    },
    personCopy: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      columnGap: mobileSpace.md,
      rowGap: mobileSpace.xs,
    },
    personName: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      flexShrink: 1,
      color: mobileColors.textPrimary,
    },
    personJob: {
      justifyContent: "center",
      flexShrink: 0,
      maxWidth: "100%",
    },
    personShift: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
  });
