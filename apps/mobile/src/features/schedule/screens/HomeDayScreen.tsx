import { useCallback, useEffect, useMemo } from "react";
import { router, Stack, useLocalSearchParams } from "expo-router";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import {
  formatCompactScheduleDate,
  getIsoDateInTimeZone,
  getScheduleEntryAbsenceTypeId,
  getScheduleRangeForDate,
} from "@dubgrid/schedule-core";
import { Screen } from "../../../shared/components/Screen";
import { useSkeletonGate } from "../../../shared/hooks/useSkeletonGate";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { PUSHED_BY_FOLD_PARAM, shouldReturnToSplit } from "../../../shared/layout/fold-rule";
import { useSplitLayout } from "../../../shared/layout/SplitView";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { useMyHomeSections } from "../../dashboard/hooks/useMyHomeSections";
import { HomeDayPane } from "../components/HomeDayPane";
import { AbsenceDayPage } from "../components/AbsenceDayPage";
import { ScheduleMeSkeleton } from "../components/ScheduleSkeleton";
import { FreeDayPage } from "../components/FreeDayPage";
import { homeDayItems } from "../lib/home-day";
import { requestHomePick } from "../lib/home-pick";
import { getCurrentTimeValue } from "../lib/scheduleScreenHelpers";
import { useLeaveOnNewDay } from "../lib/useLeaveOnNewDay";

/**
 * One day of Home's week on a phone: what the open iPhone Duo shows beside
 * the week. Opening the Duo steps back to Home, which picks this day there.
 */
export function HomeDayScreen() {
  const params = useLocalSearchParams<{ date: string; [PUSHED_BY_FOLD_PARAM]?: string }>();
  const date = params.date;
  const split = useSplitLayout();
  const pushedByFold = params[PUSHED_BY_FOLD_PARAM] === "1";
  useEffect(() => {
    if (shouldReturnToSplit({ isSplit: split !== null, pushedByFold }) && router.canGoBack()) {
      requestHomePick({ date });
      router.back();
    }
  }, [split, pushedByFold, date]);

  const { accessToken } = useSessionState();
  const now = useRealtimeNow();
  const range = useMemo(() => getScheduleRangeForDate(date), [date]);
  const mine = useMyHomeSections({ accessToken, range, enabled: true });
  const showSkeleton = useSkeletonGate(!mine.isResolved);
  const todayDate = getIsoDateInTimeZone(now, mine.timeZone);
  useLeaveOnNewDay(
    mine.timeZone,
    useCallback(() => router.dismissTo("/(tabs)/home"), []),
  );
  const openEntry = (entry: MobileScheduleEntry) =>
    router.push({
      pathname: "/shift/[employeeId]/[date]",
      params: {
        employeeId: entry.employeeId,
        date: entry.date,
        rangeStart: range.startDate,
        rangeEnd: range.endDate,
        source: "mine",
      },
    });

  if (mine.isResolved && !split) {
    const items = homeDayItems(mine.entries, date);
    const entry = items[0]?.entry;
    if (!entry) {
      return (
        <FreeDayPage
          date={date}
          teamEntries={mine.teamEntries}
          timeZone={mine.timeZone}
          todayDate={todayDate}
          viewerId={mine.linkedEmployeeId}
          weekEntries={mine.entries}
        />
      );
    }
    if (getScheduleEntryAbsenceTypeId(entry) != null) {
      return (
        <AbsenceDayPage inTabs entry={entry} requests={mine.requests} timeZone={mine.timeZone} />
      );
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: formatCompactScheduleDate(date) }} />
      {mine.isResolved ? (
        <HomeDayPane
          currentTime={getCurrentTimeValue(now, mine.timeZone)}
          date={date}
          entries={mine.entries}
          requests={mine.requests}
          viewerId={mine.linkedEmployeeId}
          showPastChanges={mine.showPastChanges}
          teamEntries={mine.teamEntries}
          timeZone={mine.timeZone}
          todayDate={todayDate}
          onOpenEntry={openEntry}
        />
      ) : (
        <Screen bottomPaddingMode="tabbed" scrollEnabled={false}>
          {showSkeleton ? <ScheduleMeSkeleton rows={2} /> : null}
        </Screen>
      )}
    </>
  );
}
