import { MAX_MOBILE_SCHEDULE_RANGE_DAYS } from "@dubgrid/contracts";
import {
  addDaysToIsoDate,
  findNextShiftStart,
  getIsoDateInTimeZone,
  type NextShiftStart,
} from "@dubgrid/schedule-core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { getMySchedule } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { getCurrentTimeValue } from "./scheduleScreenHelpers";

/**
 * When your next shift starts, looking past the days on screen (the longest
 * range the API serves). Undefined until it loads; null when nothing falls in
 * that window, so a shift further out reads Scheduled.
 */
export function useMyNextShift({ enabled = true }: { enabled?: boolean } = {}):
  NextShiftStart | null | undefined {
  const accessToken = useAccessToken();
  const bootstrap = useBootstrap(accessToken).data;
  const timeZone = bootstrap?.currentOrg?.timezone;
  const now = useRealtimeNow();
  const todayDate = getIsoDateInTimeZone(now, timeZone);
  const currentTime = getCurrentTimeValue(now, timeZone);
  const range = useMemo(
    () => ({
      startDate: todayDate,
      endDate: addDaysToIsoDate(todayDate, MAX_MOBILE_SCHEDULE_RANGE_DAYS - 1),
    }),
    [todayDate],
  );
  const query = useQuery({
    queryKey: mobileQueryKeys.mySchedule(accessToken, range),
    queryFn: ({ signal }) => getMySchedule(accessToken!, range, signal),
    enabled: enabled && Boolean(accessToken) && Boolean(bootstrap?.linkedEmployee),
  });
  const entries = query.data?.entries;

  return useMemo(
    () => (entries ? findNextShiftStart(entries, todayDate, currentTime) : undefined),
    [currentTime, entries, todayDate],
  );
}
