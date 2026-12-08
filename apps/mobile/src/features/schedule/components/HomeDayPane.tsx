import { useMemo } from "react";
import { hasPendingRequestOn } from "../lib/pending-request-days";
import { StyleSheet, View } from "react-native";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  buildUpcomingMeScheduleItems,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryEndTime,
  getScheduleEntryStartTime,
  isDeletedScheduleHistory,
  type MeScheduleSegmentItem,
  type NextShiftStart,
} from "@dubgrid/schedule-core";
import { getAvatarTone } from "@dubgrid/design-tokens";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { emptySceneDayFromIso } from "../../../shared/components/empty-scene/day-scene";
import { Screen } from "../../../shared/components/Screen";
import { Text } from "../../../shared/components/Text";
import { WashInk } from "../../../shared/layout/WashInk";
import { workingThatDay } from "../lib/home-day";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileHomeGlass,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import {
  getMeHeroShiftmates,
  getScheduleEntrySegmentChange,
  getScheduleItemShiftName,
  getScheduleItemTypeChip,
} from "../lib/scheduleScreenChips";
import {
  getHeroTiming,
  getSegmentEndTime,
  getSegmentStartTime,
} from "../lib/scheduleScreenHelpers";
import { formatSplitDayTitle } from "../lib/week-range-label";
import { getHeroStatus, type HeroStatus } from "../lib/hero-status";
import { useMyNextShift } from "../lib/useMyNextShift";
import { JobPill, MeHeroCard, getInitials } from "./MyScheduleSections";

/**
 * The day beside Home's week on an open iPhone Duo. A day you work shows each
 * shift as Home's own shift card, which carries its date and who works with
 * you; a day off lists who works it, or, when nobody does, is an empty day.
 */
export function HomeDayPane({
  date,
  todayDate,
  currentTime,
  entries,
  teamEntries,
  onOpenEntry,
  showPastChanges = false,
  pendingRequestDays,
}: {
  date: string;
  todayDate: string;
  /** "HH:MM" in the organization's zone, for today's progress. */
  currentTime: string;
  /** The viewer's own week. */
  entries: readonly MobileScheduleEntry[];
  /** The team's week, for who works beside them. */
  teamEntries: MobileScheduleEntry[];
  onOpenEntry: (entry: MobileScheduleEntry) => void;
  /** An Admin still sees a past day's change tags. */
  showPastChanges?: boolean;
  /** Shifts with a waiting request on them, from `pendingRequestDays`; read with `hasPendingRequestOn`. */
  pendingRequestDays?: ReadonlySet<string>;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const nextShift = useMyNextShift();

  const items = useMemo(
    () =>
      buildUpcomingMeScheduleItems({ entries, featuredItem: null, selectedDate: date }).filter(
        (item) =>
          item.date === date &&
          !isDeletedScheduleHistory(item.entry) &&
          getScheduleEntrySegmentChange(item.entry, item.segment)?.kind !== "deleted",
      ),
    [entries, date],
  );
  const offDayPeople = useMemo(
    () => (items.length > 0 ? [] : workingThatDay(teamEntries, date, entries[0]?.employeeId)),
    [items.length, teamEntries, date, entries],
  );

  if (items.length > 0) {
    return (
      <Screen bottomPaddingMode="tabbed">
        <View style={styles.cards}>
          {items.map((item) => {
            const status = heroStatus(item, todayDate, currentTime, nextShift);
            const shiftmates = getMeHeroShiftmates(item, teamEntries);
            return (
              <View key={item.key} style={styles.shift}>
                <MeHeroCard
                  currentDate={todayDate}
                  currentTime={currentTime}
                  featuredItem={item}
                  shiftmates={NO_SHIFTMATES}
                  showPastChanges={showPastChanges}
                  hasPendingRequest={
                    pendingRequestDays
                      ? hasPendingRequestOn(
                          pendingRequestDays,
                          item.entry.employeeId,
                          item.date,
                          item.segment,
                        )
                      : false
                  }
                  surface
                  status={status}
                  timing={getHeroTiming(
                    item.entry,
                    getSegmentStartTime(item.segment) ?? getScheduleEntryStartTime(item.entry),
                    getSegmentEndTime(item.segment) ?? getScheduleEntryEndTime(item.entry),
                    status,
                    todayDate,
                    currentTime,
                  )}
                  onPress={() => onOpenEntry(item.entry)}
                />
                {shiftmates.length > 0 ? (
                  <PeopleList people={shiftmates} styles={styles} title="Working with you" />
                ) : null}
              </View>
            );
          })}
        </View>
      </Screen>
    );
  }

  // The week beside it already says Unscheduled, so a day others work opens
  // on who works it, and a day nobody works is the empty day, named.
  if (offDayPeople.length === 0) {
    const day = formatSplitDayTitle(date, todayDate);
    return (
      <Screen bottomPaddingMode="tabbed">
        <EmptyStateCard
          fillScreen
          scene="team-day-empty"
          sceneDay={emptySceneDayFromIso(date)}
          title={`Nobody's working ${date === todayDate ? "today" : day}`}
        />
      </Screen>
    );
  }

  return (
    <Screen bottomPaddingMode="tabbed">
      <View style={styles.page}>
        <PeopleList people={offDayPeople} styles={styles} title="Working that day" />
      </View>
    </Screen>
  );
}

const NO_SHIFTMATES: MobileScheduleEntry[] = [];

/** Who works beside the viewer, each with their job, under a heading. */
function PeopleList({
  people,
  title,
  styles,
}: {
  people: MobileScheduleEntry[];
  title: string;
  styles: ReturnType<typeof createStyles>;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  return (
    <View style={styles.section}>
      {/* White while it sits over the blue at the top of the wash. */}
      <WashInk initial="light">
        {(tone) => (
          <Text
            accessibilityRole="header"
            style={[styles.sectionTitle, tone === "blue" && styles.sectionTitleOnBlue]}
          >
            {title}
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
              <View
                style={[
                  styles.avatar,
                  { backgroundColor: tone.backgroundColor, borderColor: tone.borderColor },
                ]}
              >
                <Text fit="fixed" style={[styles.avatarText, { color: tone.textColor }]}>
                  {getInitials(entry.employeeName)}
                </Text>
              </View>
              {/* The pill drops under the name when both don't fit, so a long
                  job never cuts the name short. */}
              <View style={styles.personCopy}>
                <Text numberOfLines={2} style={styles.personName}>
                  {entry.employeeName}
                </Text>
                <View style={styles.personJob}>
                  {/* A General shift has no pill: its own name says what they work. */}
                  {chip ? (
                    <JobPill chip={chip} compact />
                  ) : item ? (
                    <Text numberOfLines={1} style={styles.personShift}>
                      {getScheduleItemShiftName(item)}
                    </Text>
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

/** A picked day's card: live today, Upcoming for the next shift, Away for an absence. */
function heroStatus(
  item: MeScheduleSegmentItem,
  todayDate: string,
  now: string,
  nextShift: NextShiftStart | null | undefined,
): HeroStatus {
  return getHeroStatus({
    nextShift,
    isAbsence: getScheduleEntryAbsenceTypeId(item.entry) != null,
    date: item.date,
    start: getSegmentStartTime(item.segment) ?? getScheduleEntryStartTime(item.entry),
    end: getSegmentEndTime(item.segment) ?? getScheduleEntryEndTime(item.entry),
    todayDate,
    now,
  });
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

const AVATAR_SIZE = 40;

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    // In from the pane's edges as far as a shift card stands, so a day off
    // and a worked day line up.
    page: {
      gap: mobileSpace.lg,
      paddingHorizontal: mobileSpace.md,
    },
    // The card's glow blurs 20pt, as wide as the page's gutter, so the pane's
    // edge cut it in a straight line; this room lets it fade out first.
    cards: {
      gap: mobileSpace["2xl"],
      paddingHorizontal: mobileSpace.md,
    },
    // A shift's card, then who works it with you.
    shift: {
      gap: mobileSpace.xl,
    },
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
    peopleCard: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      borderCurve: "continuous",
      paddingHorizontal: mobileSpace.lg,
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
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarText: {
      ...mobileTextWeighted("body", "medium"),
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
    },
    personShift: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
  });
