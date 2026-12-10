import type { MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import { MAX_MOBILE_SCHEDULE_RANGE_DAYS } from "@dubgrid/contracts";
import {
  addDaysToIsoDate,
  getIsoDateInTimeZone,
  getScheduleEntryTitle,
} from "@dubgrid/schedule-core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { getMySchedule } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileRadii, mobileSpace } from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { CalmDayPage } from "../../calm-home/components/CalmDayPage";
import { absenceDay, absenceRunDates } from "../../calm-home/lib/calm-day";
import { departedShiftLinesForEntry } from "../lib/requestResultLines";
import { PublishedFooter } from "./PublishedFooter";
import { RequestResultDetailRows } from "./RequestResultDetailRows";

const DAYS_EITHER_SIDE = Math.floor((MAX_MOBILE_SCHEDULE_RANGE_DAYS - 1) / 2);

/** Your own whole-day absence on a phone. */
export function AbsenceDayPage({
  entry,
  requests,
  timeZone,
  refreshing,
  onRefresh,
  inTabs,
}: {
  entry: MobileScheduleEntry;
  requests: readonly MobileShiftRequest[];
  timeZone: string | null | undefined;
  refreshing?: boolean;
  onRefresh?: () => void;
  inTabs?: boolean;
}) {
  const mobileColors = useMobileColors();
  const accessToken = useAccessToken();
  const todayDate = getIsoDateInTimeZone(useRealtimeNow(), timeZone);
  const { date } = entry;
  const around = useMemo(
    () => ({
      startDate: addDaysToIsoDate(date, -DAYS_EITHER_SIDE),
      endDate: addDaysToIsoDate(date, DAYS_EITHER_SIDE),
    }),
    [date],
  );
  const entries = useQuery({
    queryKey: mobileQueryKeys.mySchedule(accessToken, around),
    queryFn: ({ signal }) => getMySchedule(accessToken!, around, signal),
    enabled: Boolean(accessToken),
  }).data?.entries;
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
  return (
    <CalmDayPage
      date={date}
      day={absenceDay({
        name: getScheduleEntryTitle(entry),
        dates: entries ? absenceRunDates(entries, date, around, todayDate) : null,
        calledOff,
      })}
      foot={() =>
        hasDeparted || entry.publishedAt ? (
          <View style={[styles.card, { backgroundColor: mobileColors.surface }]}>
            {hasDeparted ? (
              <RequestResultDetailRows
                entry={entry}
                showResults={false}
                timeZone={timeZone ?? undefined}
              />
            ) : null}
            {entry.publishedAt ? (
              <PublishedFooter
                publishedAt={entry.publishedAt}
                publishedByName={entry.publishedByName}
                ruled={hasDeparted}
                timeZone={timeZone}
              />
            ) : null}
          </View>
        ) : null
      }
      inTabs={inTabs}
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
