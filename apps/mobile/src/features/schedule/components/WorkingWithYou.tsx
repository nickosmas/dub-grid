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
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { doScheduleEntrySegmentsShareShiftAndFocusArea } from "../lib/schedule";
import { getScheduleItemTypeChip } from "../lib/scheduleScreenChips";
import { JobPill, getInitials } from "./MyScheduleSections";

const AVATAR_SIZE = 40;

/** Who works the viewer's shift with them, under a heading: a job where they have one. */
export function WorkingWithYou({
  people,
  shift,
}: {
  people: MobileScheduleEntry[];
  /** The viewer's shift: someone with two that day is named by their job on this one. */
  shift?: MeScheduleSegmentItem;
}) {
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
          const chip = getScheduleItemTypeChip(mobileColors, isDark, sharedItemOf(entry, shift));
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
                {/* Never their shift's name: it is the viewer's own shift (owner, 2026-12-27). */}
                {chip ? (
                  <View style={styles.personJob}>
                    <JobPill chip={chip} compact />
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function sharedItemOf(
  entry: MobileScheduleEntry,
  shift: MeScheduleSegmentItem | undefined,
): MeScheduleSegmentItem | null {
  const items = buildUpcomingMeScheduleItems({
    entries: [entry],
    featuredItem: null,
    selectedDate: entry.date,
  });
  const shared = shift
    ? items.find((item) =>
        doScheduleEntrySegmentsShareShiftAndFocusArea(
          shift.entry,
          shift.segment,
          entry,
          item.segment,
        ),
      )
    : null;
  return shared ?? items[0] ?? null;
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    section: {
      gap: mobileSpace.sm,
    },
    sectionTitle: {
      ...mobileTextWeighted("sectionTitle", "semibold"),
      paddingHorizontal: mobileSpace.sm,
      color: mobileColors.textMuted,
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
  });
