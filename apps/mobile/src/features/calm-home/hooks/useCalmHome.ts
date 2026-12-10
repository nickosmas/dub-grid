import { MAX_MOBILE_SCHEDULE_RANGE_DAYS } from "@dubgrid/contracts";
import type { MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import { addDaysToIsoDate } from "@dubgrid/schedule-core";
import { useMemo } from "react";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { useMyDaysAhead } from "../../schedule/lib/useMyNextShift";
import { buildCalmHome, type CalmHome } from "../lib/calm-home";
import { useMyAway } from "./useMyAway";

/** The calm Home for right now, or null where Home shows as usual. */
export function useCalmHome({
  enabled,
  todayDate,
  currentTime,
  weekEntries,
  requests,
}: {
  /** Home on a phone, showing today's week. */
  enabled: boolean;
  todayDate: string;
  currentTime: string;
  weekEntries: readonly MobileScheduleEntry[];
  requests: readonly MobileShiftRequest[];
}): CalmHome | null {
  const accessToken = useAccessToken();
  const linkedEmployee = useBootstrap(accessToken).data?.linkedEmployee ?? null;
  const aheadEntries = useMyDaysAhead({ enabled });
  const away = useMyAway({ enabled });

  return useMemo(() => {
    if (!enabled || !linkedEmployee) return null;
    return buildCalmHome({
      todayDate,
      currentTime,
      linkedEmployeeId: linkedEmployee.id,
      weekEntries,
      aheadEntries: aheadEntries ?? [],
      // Until they load, nothing is said about days past today.
      aheadEndDate: aheadEntries
        ? addDaysToIsoDate(todayDate, MAX_MOBILE_SCHEDULE_RANGE_DAYS - 1)
        : todayDate,
      requests,
      away,
    });
  }, [aheadEntries, away, currentTime, enabled, linkedEmployee, requests, todayDate, weekEntries]);
}
