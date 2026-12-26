import type { MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import { MAX_MOBILE_SCHEDULE_RANGE_DAYS } from "@dubgrid/contracts";
import { spokenHolidayOn } from "@dubgrid/domain";
import {
  addDaysToIsoDate,
  getIsoDateInTimeZone,
  getScheduleEntryTitle,
} from "@dubgrid/schedule-core";
import { useQuery } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { getMySchedule } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileRadii, mobileSpace } from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { CalmDayPage } from "../../calm-home/components/CalmDayPage";
import { absenceDay, absenceRun, type CalmDay } from "../../calm-home/lib/calm-day";
import type { CalmPillTone } from "../../calm-home/lib/scene";
import { departedShiftLinesForEntry } from "../lib/requestResultLines";
import { RequestResultDetailRows } from "./RequestResultDetailRows";

const DAYS_EITHER_SIDE = Math.floor((MAX_MOBILE_SCHEDULE_RANGE_DAYS - 1) / 2);

/**
 * What your own whole-day absence says, and under it anything a request took
 * from the day. Null with no entry: hooks still run, so Home can ask for any day.
 */
export function useAbsenceDay(
  entry: MobileScheduleEntry | null,
  requests: readonly MobileShiftRequest[],
  timeZone: string | null | undefined,
): { day: CalmDay; foot: ReactNode; isPending: boolean } | null {
  const mobileColors = useMobileColors();
  const accessToken = useAccessToken();
  const todayDate = getIsoDateInTimeZone(useRealtimeNow(), timeZone);
  const date = entry?.date ?? todayDate;
  const around = useMemo(
    () => ({
      startDate: addDaysToIsoDate(date, -DAYS_EITHER_SIDE),
      endDate: addDaysToIsoDate(date, DAYS_EITHER_SIDE),
    }),
    [date],
  );
  const aroundQuery = useQuery({
    queryKey: mobileQueryKeys.mySchedule(accessToken, around),
    queryFn: ({ signal }) => getMySchedule(accessToken!, around, signal),
    enabled: Boolean(accessToken) && entry != null,
  });
  const entries = aroundQuery.data?.entries;
  if (!entry) return null;
  const calledOff =
    (entry.departedShifts ?? []).some((shift) => shift.role === "called_off") ||
    requests.some(
      (request) =>
        request.type === "calloff" &&
        request.status === "approved" &&
        request.requesterEmpId === entry.employeeId &&
        request.requesterShiftDate === date,
    );
  const hasDeparted = departedShiftLinesForEntry(entry, timeZone ?? undefined).length > 0;
  return {
    isPending: aroundQuery.isLoading,
    day: absenceDay({
      name: getScheduleEntryTitle(entry),
      date,
      todayDate,
      run: entries ? absenceRun(entries, date, around) : null,
      calledOff,
      holiday: date >= todayDate ? spokenHolidayOn(date, timeZone) : null,
    }),
    foot: hasDeparted ? (
      <View style={[styles.card, { backgroundColor: mobileColors.surface }]}>
        <RequestResultDetailRows
          entry={entry}
          showResults={false}
          timeZone={timeZone ?? undefined}
        />
      </View>
    ) : null,
  };
}

/**
 * Your own whole-day absence on a phone. With `footOnly`, open on the iPhone
 * Duo, Home itself wears the day's picture and words, and the pane keeps the foot.
 */
export function AbsenceDayPage({
  entry,
  requests,
  timeZone,
  refreshing,
  onRefresh,
  inTabs,
  footOnly,
}: {
  entry: MobileScheduleEntry;
  requests: readonly MobileShiftRequest[];
  timeZone: string | null | undefined;
  refreshing?: boolean;
  onRefresh?: () => void;
  inTabs?: boolean;
  footOnly?: CalmPillTone;
}) {
  const absence = useAbsenceDay(entry, requests, timeZone);
  if (!absence) return null;
  return (
    <CalmDayPage
      date={entry.date}
      day={absence.day}
      foot={absence.foot}
      footOnly={footOnly}
      inTabs={inTabs}
      isPending={absence.isPending}
      refreshing={refreshing}
      timeZone={timeZone}
      onRefresh={onRefresh}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: mobileRadii.card,
    borderCurve: "continuous",
    padding: mobileSpace.lg,
    gap: mobileSpace.lg,
  },
});
