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
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { PUSHED_BY_FOLD_PARAM, shouldReturnToSplit } from "../../../shared/layout/fold-rule";
import { useSplitLayout } from "../../../shared/layout/SplitView";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { useMyHomeSections } from "../../dashboard/hooks/useMyHomeSections";
import { HomeDayPane } from "../components/HomeDayPane";
import { AbsenceDayPage } from "../components/AbsenceDayPage";
import { FreeDayPage } from "../components/FreeDayPage";
import { homeDayItems, type HomeNeedsInput } from "../lib/home-day";
import { requestHomePick } from "../lib/home-pick";
import { pendingRequestDays } from "../lib/pending-request-days";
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
  const todayDate = getIsoDateInTimeZone(now, mine.timeZone);
  useLeaveOnNewDay(
    mine.timeZone,
    useCallback(() => router.dismissTo("/(tabs)/home"), []),
  );
  const pendingDays = useMemo(() => pendingRequestDays(mine.requests), [mine.requests]);
  const needs = useMemo<HomeNeedsInput | null>(
    () =>
      mine.isResolved
        ? {
            requests: mine.requests,
            openShifts: mine.openShifts,
            entries: mine.entries,
            viewerId: mine.linkedEmployeeId,
            canApprove: mine.canApprove,
            now,
            timeZone: mine.timeZone,
            openShiftVisibility: mine.openShiftVisibility,
          }
        : null,
    [mine, now],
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

  if (needs && !split) {
    const items = homeDayItems(mine.entries, date);
    const entry = items[0]?.entry;
    if (!entry) {
      return (
        <FreeDayPage
          date={date}
          needs={needs}
          teamEntries={mine.teamEntries}
          todayDate={todayDate}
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
      {needs ? (
        <HomeDayPane
          currentTime={getCurrentTimeValue(now, mine.timeZone)}
          date={date}
          entries={mine.entries}
          needs={needs}
          pendingRequestDays={pendingDays}
          showPastChanges={mine.showPastChanges}
          teamEntries={mine.teamEntries}
          todayDate={todayDate}
          onOpenEntry={openEntry}
        />
      ) : (
        <Screen bottomPaddingMode="tabbed" scrollEnabled={false} />
      )}
    </>
  );
}
