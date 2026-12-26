import type { MobileScheduleRange } from "@dubgrid/contracts";
import {
  getDashboard,
  getMySchedule,
  getOrgSchedule,
  getShiftRequests,
} from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { queryClient } from "../../../shared/lib/query-client";
import { getAdminDashboardQueryKey } from "../hooks/useAdminDashboard";

/** The reads a Home week is drawn from; each one shown must be warmed. */
export interface HomeWeekReads {
  dashboard?: boolean;
  mySchedule?: boolean;
  teamSchedule?: boolean;
  requests?: boolean;
}

export function prefetchWeek(accessToken: string, week: MobileScheduleRange, reads: HomeWeekReads) {
  if (reads.dashboard) {
    void queryClient.prefetchQuery({
      queryKey: getAdminDashboardQueryKey(accessToken, week),
      queryFn: ({ signal }) => getDashboard(accessToken, week, signal),
    });
  }
  if (reads.mySchedule) {
    void queryClient.prefetchQuery({
      queryKey: mobileQueryKeys.mySchedule(accessToken, week),
      queryFn: ({ signal }) => getMySchedule(accessToken, week, signal),
    });
  }
  if (reads.teamSchedule) {
    void queryClient.prefetchQuery({
      queryKey: mobileQueryKeys.schedule(accessToken, "team", week),
      queryFn: ({ signal }) => getOrgSchedule(accessToken, week, signal),
    });
  }
  if (reads.requests) {
    void queryClient.prefetchQuery({
      queryKey: mobileQueryKeys.shiftRequests(accessToken, week),
      queryFn: ({ signal }) => getShiftRequests(accessToken, week, signal),
    });
  }
}
