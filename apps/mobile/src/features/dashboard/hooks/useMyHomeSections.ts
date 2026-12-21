import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import type { MobileScheduleRange } from "@dubgrid/contracts";
import { getOrgSchedule, getShiftRequests } from "../../../shared/lib/api";
import {
  keepPreviousDataForMobileIdentity,
  mobileQueryKeys,
} from "../../../shared/lib/mobile-query-keys";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { useMyScheduleQuery } from "./useMyScheduleQuery";
import { showsPastDayChanges } from "../../schedule/lib/past-day-changes";

/**
 * What the admin Home's You group reads for the period: the person's own
 * shifts, the team's (for who they work with) and their requests (for the line
 * on a shift whose request still waits). Off for someone with no staff profile
 * or no schedule of their own.
 */
export function useMyHomeSections({
  accessToken,
  range,
  enabled,
}: {
  accessToken: string | null;
  range: MobileScheduleRange;
  enabled: boolean;
}) {
  const bootstrapQuery = useBootstrap(accessToken);
  const linkedEmployee = bootstrapQuery.data?.linkedEmployee ?? null;
  const isOn = enabled && Boolean(accessToken) && linkedEmployee !== null;
  const canViewTeam = Boolean(bootstrapQuery.data?.permissions.canViewSchedule);

  const scheduleQuery = useMyScheduleQuery(accessToken, { enabled: isOn, range });
  const teamQuery = useQuery({
    queryKey: mobileQueryKeys.schedule(accessToken, "team", range),
    queryFn: ({ signal }) => getOrgSchedule(accessToken!, range, signal),
    enabled: isOn && canViewTeam,
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });
  const requestsQuery = useQuery({
    queryKey: mobileQueryKeys.shiftRequests(accessToken, range),
    queryFn: ({ signal }) => getShiftRequests(accessToken!, range, signal),
    enabled: isOn,
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });

  const refetchSchedule = scheduleQuery.refetch;
  const refetchTeam = teamQuery.refetch;
  const refetchRequests = requestsQuery.refetch;
  const refetch = useCallback(() => {
    if (!isOn) return Promise.resolve();
    return Promise.all([
      refetchSchedule(),
      refetchRequests(),
      ...(canViewTeam ? [refetchTeam()] : []),
    ]);
  }, [canViewTeam, isOn, refetchRequests, refetchSchedule, refetchTeam]);

  // "Resolved", not "succeeded", as on the staff Home: a failed fetch
  // must not take Home to an error.
  const isResolved = (query: { data: unknown; error: unknown }, on: boolean) =>
    !on || query.data !== undefined || Boolean(query.error);

  return {
    accessToken,
    isOn,
    isResolved:
      isResolved(scheduleQuery, isOn) &&
      isResolved(requestsQuery, isOn) &&
      isResolved(teamQuery, isOn && canViewTeam),
    isLoading: isOn && (scheduleQuery.isLoading || requestsQuery.isLoading),
    // Any read still holding the week before, so its shifts, requests or
    // shiftmates would sit under this week's dates. The week shows whole or
    // not at all.
    isSwitchingWeek:
      isOn &&
      (scheduleQuery.isPlaceholderData ||
        requestsQuery.isPlaceholderData ||
        (canViewTeam && teamQuery.isPlaceholderData)),
    canViewTeam,
    linkedEmployeeId: linkedEmployee?.id ?? null,
    timeZone: bootstrapQuery.data?.currentOrg?.timezone ?? null,
    showPastChanges: showsPastDayChanges(bootstrapQuery.data?.effectiveRole),
    entries: scheduleQuery.data?.entries ?? [],
    scheduleError: scheduleQuery.error,
    teamEntries: teamQuery.data?.entries ?? [],
    requests: requestsQuery.data?.requests ?? [],
    scheduleResponse: scheduleQuery.data,
    refetch,
  };
}

export type MyHomeSectionsData = ReturnType<typeof useMyHomeSections>;
