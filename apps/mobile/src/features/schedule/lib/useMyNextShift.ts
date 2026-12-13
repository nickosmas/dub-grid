import type { MobileScheduleEntry } from "@dubgrid/contracts";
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
 * Your own days from yesterday on (its shift may run past midnight), past the days on screen (the longest range the
 * API serves). Undefined until they load.
 */
export function useMyDaysAhead({ enabled = true }: { enabled?: boolean } = {}):
  MobileScheduleEntry[] | undefined {
  return useMyDaysAheadState({ enabled }).entries;
}

/** `useMyDaysAhead`, saying too whether its read is still on its way (not failed, not switched off). */
export function useMyDaysAheadState({ enabled = true }: { enabled?: boolean } = {}): {
  entries: MobileScheduleEntry[] | undefined;
  pending: boolean;
} {
  const accessToken = useAccessToken();
  const bootstrap = useBootstrap(accessToken).data;
  const todayDate = getIsoDateInTimeZone(useRealtimeNow(), bootstrap?.currentOrg?.timezone);
  const range = useMemo(
    () => ({
      startDate: addDaysToIsoDate(todayDate, -1),
      endDate: addDaysToIsoDate(todayDate, MAX_MOBILE_SCHEDULE_RANGE_DAYS - 2),
    }),
    [todayDate],
  );
  const isOn = enabled && Boolean(accessToken) && Boolean(bootstrap?.linkedEmployee);
  const query = useQuery({
    queryKey: mobileQueryKeys.mySchedule(accessToken, range),
    queryFn: ({ signal }) => getMySchedule(accessToken!, range, signal),
    enabled: isOn,
  });
  return {
    entries: query.data?.entries,
    pending: isOn && query.data === undefined && !query.error,
  };
}

/**
 * When your next shift starts, looking past the days on screen. Undefined
 * until it loads; null when nothing falls in that window, so a shift further
 * out reads Scheduled.
 */
export function useMyNextShift(
  options: { enabled?: boolean } = {},
): NextShiftStart | null | undefined {
  const accessToken = useAccessToken();
  const timeZone = useBootstrap(accessToken).data?.currentOrg?.timezone;
  const now = useRealtimeNow();
  const todayDate = getIsoDateInTimeZone(now, timeZone);
  const currentTime = getCurrentTimeValue(now, timeZone);
  const entries = useMyDaysAhead(options);

  return useMemo(
    () => (entries ? findNextShiftStart(entries, todayDate, currentTime) : undefined),
    [currentTime, entries, todayDate],
  );
}
