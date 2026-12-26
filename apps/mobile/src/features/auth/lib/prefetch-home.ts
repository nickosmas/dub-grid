import type { MobileBootstrapResponse } from "@dubgrid/contracts";
import { getIsoDateInTimeZone, getScheduleRangeForDate } from "@dubgrid/schedule-core";
import {
  getDashboard,
  getMySchedule,
  getOrgSchedule,
  getProfile,
  getScheduleChanges,
  getShiftRequests,
} from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { queryClient } from "../../../shared/lib/query-client";
import { getAdminDashboardQueryKey } from "../../dashboard/hooks/useAdminDashboard";
import { myDaysAheadRange } from "../../schedule/lib/days-ahead-range";
import { isManagementOnly } from "../hooks/employmentStatus";
import { isAdminHomeRole } from "../hooks/useTabsGate";

/**
 * Starts the Home tab's first queries the moment bootstrap names the role, so
 * they run beside the splash or the sign-in handoff instead of after the tab
 * tree mounts. The keys, functions and default ranges are the ones the Home
 * screens use, so the screen finds the request already in flight. Never
 * awaited: Home still loads on its own if any of these fail.
 */
export function prefetchHomeQueries(
  accessToken: string,
  bootstrap: MobileBootstrapResponse | undefined,
): void {
  if (!bootstrap) return;
  const linkedEmployee = bootstrap.linkedEmployee ?? null;
  const managementOnly = isManagementOnly(
    linkedEmployee?.focusAreaIds ?? [],
    linkedEmployee?.departmentIds ?? [],
  );

  // This week in the organization's time zone, as both homes open on it.
  const todayDate = getIsoDateInTimeZone(new Date(), bootstrap.currentOrg.timezone);
  const range = getScheduleRangeForDate(todayDate);

  // "Your schedule changed" tops Home, so it is there from the first look
  // rather than pushing the page down once it lands.
  if (linkedEmployee) {
    void queryClient.prefetchQuery({
      queryKey: mobileQueryKeys.scheduleChanges(accessToken),
      queryFn: ({ signal }) => getScheduleChanges(accessToken, signal),
    });
  }

  // Whether Home opens on the calm page waits on your days ahead, and on your
  // return date while you're Away.
  if (linkedEmployee && !managementOnly) {
    const ahead = myDaysAheadRange(todayDate);
    void queryClient.prefetchQuery({
      queryKey: mobileQueryKeys.mySchedule(accessToken, ahead),
      queryFn: ({ signal }) => getMySchedule(accessToken, ahead, signal),
    });
    if (linkedEmployee.status === "inactive") {
      void queryClient.prefetchQuery({
        queryKey: mobileQueryKeys.profile(accessToken),
        queryFn: ({ signal }) => getProfile(accessToken, signal),
      });
    }
  }

  if (isAdminHomeRole(bootstrap.effectiveRole)) {
    void queryClient.prefetchQuery({
      queryKey: getAdminDashboardQueryKey(accessToken, range),
      queryFn: ({ signal }) => getDashboard(accessToken, range, signal),
    });
    if (!managementOnly) {
      // My schedule's day cards wait on the team's week too.
      if (bootstrap.permissions.canViewSchedule) {
        void queryClient.prefetchQuery({
          queryKey: mobileQueryKeys.schedule(accessToken, "team", range),
          queryFn: ({ signal }) => getOrgSchedule(accessToken, range, signal),
        });
      }
      void queryClient.prefetchQuery({
        queryKey: mobileQueryKeys.mySchedule(accessToken, range),
        queryFn: ({ signal }) => getMySchedule(accessToken, range, signal),
      });
      void queryClient.prefetchQuery({
        queryKey: mobileQueryKeys.shiftRequests(accessToken, range),
        queryFn: ({ signal }) => getShiftRequests(accessToken, range, signal),
      });
    }
    return;
  }

  // Home sends these users to the team schedule instead.
  if (bootstrap.effectiveRole === "user" && managementOnly) return;

  void queryClient.prefetchQuery({
    queryKey: mobileQueryKeys.schedule(accessToken, "mine", range),
    queryFn: ({ signal }) => getMySchedule(accessToken, range, signal),
  });
  // Shiftmates on each day card come from the team's week.
  if (bootstrap.permissions.canViewSchedule) {
    void queryClient.prefetchQuery({
      queryKey: mobileQueryKeys.schedule(accessToken, "team", range),
      queryFn: ({ signal }) => getOrgSchedule(accessToken, range, signal),
    });
  }
  void queryClient.prefetchQuery({
    queryKey: mobileQueryKeys.shiftRequests(accessToken, range),
    queryFn: ({ signal }) => getShiftRequests(accessToken, range, signal),
  });
}
