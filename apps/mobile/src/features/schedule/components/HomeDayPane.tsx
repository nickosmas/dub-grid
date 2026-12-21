import { useMemo } from "react";
import { findPendingRequestOn } from "../lib/pending-request-days";
import { StyleSheet, View } from "react-native";
import type { MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import {
  buildUpcomingMeScheduleItems,
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryEndTime,
  getScheduleEntryStartTime,
  type MeScheduleSegmentItem,
  type NextShiftStart,
} from "@dubgrid/schedule-core";
import { getAvatarTone } from "@dubgrid/design-tokens";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { emptySceneDayFromIso } from "../../../shared/components/empty-scene/day-scene";
import { Screen } from "../../../shared/components/Screen";
import { Text } from "../../../shared/components/Text";
import { homeDayItems, workingThatDay } from "../lib/home-day";
import { WhoIsWorkingRow } from "./WhoIsWorkingRow";
import { WashInk } from "../../../shared/layout/WashInk";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileAvatarText,
  mobileHomeGlass,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";
import {
  getMeHeroShiftmates,
  getScheduleItemShiftName,
  getScheduleItemTypeChip,
} from "../lib/scheduleScreenChips";
import {
  getHeroTiming,
  getSegmentEndTime,
  getSegmentStartTime,
} from "../lib/scheduleScreenHelpers";
import { getHeroStatus, type HeroStatus } from "../lib/hero-status";
import { useMyNextShift } from "../lib/useMyNextShift";
import { JobPill, MeHeroCard, getInitials } from "./MyScheduleSections";
import { AvatarFill } from "../../../shared/components/AvatarFill";

/**
 * The day beside Home's week on an open iPhone Duo. A day you work shows each
 * shift as Home's own shift card, which carries its date and who works with
 * you. A day with nothing of yours says so, with a way to see who works it on
 * the Schedule tab. Requests and open shifts stay on the Requests tab, one tap
 * away (owner, 2026-12-21).
 */
export function HomeDayPane({
  date,
  todayDate,
  currentTime,
  entries,
  teamEntries,
  onOpenEntry,
  showPastChanges = false,
  requests,
  viewerId,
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
  /** For the line on a shift whose request still waits. */
  requests: readonly MobileShiftRequest[];
  viewerId: string | null;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const nextShift = useMyNextShift();

  const items = useMemo(() => homeDayItems(entries, date), [entries, date]);
  const offDayPeople = useMemo(
    () => (items.length > 0 ? [] : workingThatDay(teamEntries, date, viewerId ?? undefined)),
    [items.length, teamEntries, date, viewerId],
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
                  pendingRequest={findPendingRequestOn(
                    requests,
                    item.entry.employeeId,
                    item.date,
                    item.segment,
                  )}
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

  const word = date === todayDate ? "today" : weekdayName(date);
  const isAwaited = date >= todayDate && entries.length + teamEntries.length === 0;
  const who =
    offDayPeople.length > 0 ? (
      <WhoIsWorkingRow
        people={offDayPeople}
        date={date}
        title={date < todayDate ? `Who worked ${word}` : `Who's working ${word}`}
      />
    ) : null;

  return (
    <Screen bottomPaddingMode="tabbed">
      <EmptyStateCard
        body={isAwaited ? "Your shifts show here once they're published." : undefined}
        fillScreen
        scene="day-off-none"
        sceneDay={emptySceneDayFromIso(date)}
        sceneTinted
        title={`Nothing scheduled ${word}${date > todayDate ? " yet" : ""}`}
      />
      {who ? <View style={styles.foot}>{who}</View> : null}
    </Screen>
  );
}

/** "Tuesday": the pane's day, within the week beside it. */
function weekdayName(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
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
              <View style={styles.avatar}>
                <AvatarFill size={AVATAR_SIZE} tone={tone} />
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

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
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
    // The way to the Schedule tab, at the foot of an empty day.
    foot: {
      paddingHorizontal: mobileSpace.md,
      paddingBottom: mobileSpace.lg,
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
    },
    personShift: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
  });
