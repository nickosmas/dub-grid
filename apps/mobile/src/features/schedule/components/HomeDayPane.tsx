import { useMemo } from "react";
import { hasPendingRequestOn } from "../lib/pending-request-days";
import { StyleSheet, View } from "react-native";
import type { MobileScheduleEntry, MobileScheduleRange } from "@dubgrid/contracts";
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
import {
  workingThatWeek,
  hasHomeNeeds,
  homeNeeds,
  workingThatDay,
  type HomeNeeds,
  type HomeNeedsInput,
} from "../lib/home-day";
import { HomeNeedsSections, HomePaneSectionTitle, WhoIsWorkingRow } from "./HomeNeedsSections";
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
import { getHeroStatus, type HeroStatus } from "../lib/hero-status";
import { useMyNextShift } from "../lib/useMyNextShift";
import { JobPill, MeHeroCard, getInitials } from "./MyScheduleSections";

/**
 * The day beside Home's week on an open iPhone Duo. A day you work shows each
 * shift as Home's own shift card, which carries its date and who works with
 * you, then what in that day needs you. A day off shows what you can do about
 * it: what needs you, your own requests and the shifts you could take, with a
 * way to see who works it on the Schedule tab rather than a list of them here.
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
  needs,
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
  /** The requests and open shifts the day's sections read; null until they load. */
  needs: HomeNeedsInput | null;
}) {
  const mobileColors = useMobileColors();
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
  const viewerId = needs?.viewerId ?? entries[0]?.employeeId ?? null;
  const dayNeeds = useMemo(() => (needs ? homeNeeds(needs, date, date) : NO_NEEDS), [needs, date]);
  const offDayPeople = useMemo(
    () => (items.length > 0 ? [] : workingThatDay(teamEntries, date, viewerId ?? undefined)),
    [items.length, teamEntries, date, viewerId],
  );
  const sections = (openShiftsTitle: string | null) => (
    <HomeNeedsSections
      linkedEmployeeId={viewerId}
      needs={dayNeeds}
      now={needs?.now ?? new Date()}
      openShiftsTitle={openShiftsTitle}
      timeZone={needs?.timeZone}
      todayDate={todayDate}
    />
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
          {sections(null)}
        </View>
      </Screen>
    );
  }

  const word = date === todayDate ? "today" : weekdayName(date);
  const who =
    offDayPeople.length > 0 ? (
      <WhoIsWorkingRow
        people={offDayPeople}
        date={date}
        title={date < todayDate ? `Who worked ${word}` : `Who's working ${word}`}
      />
    ) : null;

  if (hasHomeNeeds(dayNeeds)) {
    return (
      <Screen bottomPaddingMode="tabbed">
        <View style={styles.page}>
          {sections("Open shifts you can pick up")}
          {who}
        </View>
      </Screen>
    );
  }

  return (
    <Screen bottomPaddingMode="tabbed">
      <EmptyStateCard
        body="No requests, and no open shifts you can take."
        fillScreen
        scene="day-off-none"
        sceneDay={emptySceneDayFromIso(date)}
        sceneTinted
        title={`Nothing needs you ${word}`}
      />
      {who ? <View style={styles.foot}>{who}</View> : null}
    </Screen>
  );
}

/**
 * Beside an empty week, where there is no day to pick: what in the whole week
 * needs you and the shifts you could take, each row naming its day.
 */
export function HomeWeekPane({
  range,
  todayDate,
  teamEntries,
  needs,
}: {
  range: MobileScheduleRange;
  todayDate: string;
  teamEntries: readonly MobileScheduleEntry[];
  needs: HomeNeedsInput;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const weekNeeds = useMemo(
    () => homeNeeds(needs, range.startDate, range.endDate),
    [needs, range.startDate, range.endDate],
  );
  const working = workingThatWeek(teamEntries, needs.viewerId);
  const inWeek = todayDate >= range.startDate && todayDate <= range.endDate;
  return (
    <Screen bottomPaddingMode="tabbed">
      <View style={styles.page}>
        <HomeNeedsSections
          linkedEmployeeId={needs.viewerId}
          needs={weekNeeds}
          now={needs.now}
          openShiftsTitle="Open shifts you can pick up this week"
          timeZone={needs.timeZone}
          todayDate={todayDate}
        />
        {working.length > 0 ? (
          <WhoIsWorkingRow
            people={working}
            date={inWeek ? todayDate : range.startDate}
            title="Who's working this week"
          />
        ) : null}
      </View>
    </Screen>
  );
}

const NO_NEEDS: HomeNeeds = { needsYou: [], yours: [], openShifts: [] };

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
      <HomePaneSectionTitle>{title}</HomePaneSectionTitle>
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
