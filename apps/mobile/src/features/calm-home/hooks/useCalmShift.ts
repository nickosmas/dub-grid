import {
  getScheduleEntryEndTime,
  getScheduleEntryStartTime,
  getScheduleRangeForDate,
} from "@dubgrid/schedule-core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getOrgSchedule, getShiftRequests } from "../../../shared/lib/api";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { hasPendingRequestOn, pendingRequestDays } from "../../schedule/lib/pending-request-days";
import { getMeHeroShiftmates } from "../../schedule/lib/scheduleScreenChips";
import {
  getCurrentTimeValue,
  getHeroTiming,
  getSegmentEndTime,
  getSegmentStartTime,
} from "../../schedule/lib/scheduleScreenHelpers";
import { useMyDaysAhead } from "../../schedule/lib/useMyNextShift";
import { calmShiftOn } from "../lib/calm-shift";

/** The shift the calm Home's pill names, whichever week it's in, with who works it. */
export function useCalmShift(date: string | null, todayDate: string) {
  const accessToken = useAccessToken();
  const bootstrap = useBootstrap(accessToken).data;
  const currentTime = getCurrentTimeValue(useRealtimeNow(), bootstrap?.currentOrg?.timezone);
  const range = useMemo(() => getScheduleRangeForDate(date ?? todayDate), [date, todayDate]);
  const entries = useMyDaysAhead();
  const enabled = date !== null && Boolean(accessToken) && Boolean(bootstrap?.linkedEmployee);
  const team = useQuery({
    queryKey: mobileQueryKeys.schedule(accessToken, "team", range),
    queryFn: ({ signal }) => getOrgSchedule(accessToken!, range, signal),
    enabled: enabled && Boolean(bootstrap?.permissions.canViewSchedule),
  }).data?.entries;
  const requests = useQuery({
    queryKey: mobileQueryKeys.shiftRequests(accessToken, range),
    queryFn: ({ signal }) => getShiftRequests(accessToken!, range, signal),
    enabled,
  }).data?.requests;

  return useMemo(() => {
    const item = date && entries ? calmShiftOn(entries, date, todayDate, currentTime) : null;
    if (!item) return null;
    return {
      item,
      currentTime,
      timing: getHeroTiming(
        item.entry,
        getSegmentStartTime(item.segment) ?? getScheduleEntryStartTime(item.entry),
        getSegmentEndTime(item.segment) ?? getScheduleEntryEndTime(item.entry),
        "upcoming",
        todayDate,
        currentTime,
      ),
      shiftmates: getMeHeroShiftmates(item, team ?? []),
      hasPendingRequest: hasPendingRequestOn(
        pendingRequestDays(requests ?? []),
        item.entry.employeeId,
        item.date,
        item.segment,
      ),
    };
  }, [currentTime, date, entries, requests, team, todayDate]);
}
