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
import { Screen } from "../../../shared/components/Screen";
import { Text } from "../../../shared/components/Text";
import { homeDayItems } from "../lib/home-day";
import type { CalmPillTone } from "../../calm-home/lib/scene";
import { AbsenceDayPage } from "./AbsenceDayPage";
import { FreeDayPage } from "./FreeDayPage";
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
import { MeHeroCard } from "./MyScheduleSections";
import { WorkingWithYou } from "./WorkingWithYou";

/**
 * The day beside Home's week on an open iPhone Duo. A day you work shows each
 * shift as Home's own shift card, which carries its date and who works with
 * you. A day with no shift of yours, free or an absence, is its calm page,
 * which Home wears across the whole screen: the pane keeps only its foot
 * (owner, 2026-12-22, `useHomeDayCalm`). Requests and open
 * shifts stay on the Requests tab, one tap away (owner, 2026-12-21).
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
  timeZone,
  calmTone = null,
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
  timeZone: string | null | undefined;
  /** A day with no shift of yours: Home wears its picture and words, and the pane keeps its foot in this tone. */
  calmTone?: CalmPillTone | null;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const nextShift = useMyNextShift();

  const items = useMemo(() => homeDayItems(entries, date), [entries, date]);
  const first = items[0]?.entry;
  // Home wears a day with none of your shifts across the screen; until it
  // does, the pane draws nothing of its own.
  if (!first) {
    if (!calmTone) return null;
    return (
      <FreeDayPage
        footOnly={calmTone}
        date={date}
        teamEntries={teamEntries}
        timeZone={timeZone}
        todayDate={todayDate}
        viewerId={viewerId}
        weekEntries={entries}
      />
    );
  }
  if (getScheduleEntryAbsenceTypeId(first) != null) {
    if (!calmTone) return null;
    return (
      <AbsenceDayPage entry={first} footOnly={calmTone} requests={requests} timeZone={timeZone} />
    );
  }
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
                oneShift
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
              {shiftmates.length > 0 ? <WorkingWithYou people={shiftmates} shift={item} /> : null}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const NO_SHIFTMATES: MobileScheduleEntry[] = [];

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
  });
