import { refetchAfterInFlight } from "@dubgrid/realtime-core";
import { focusManager, type QueryClient } from "@tanstack/react-query";
import { mobileQueryKeys } from "./mobile-query-keys";

export type MobileRealtimeTable =
  | "organizations"
  | "focus_areas"
  | "shift_categories"
  | "jobs"
  | "job_shift_overrides"
  | "absence_types"
  | "coverage_requirements"
  | "departments"
  | "certifications"
  | "organization_roles"
  | "organization_memberships"
  | "subscriptions"
  | "invitations"
  | "indicator_types"
  | "employees"
  | "shift_requests"
  | "schedule_cells"
  | "schedule_cell_snapshots"
  | "schedule_cell_segments"
  | "schedule_notes"
  | "day_staffing_needs"
  | "profile_change_requests"
  | "notifications"
  | "recurring_shifts"
  | "publish_history"
  | "audit_log"
  | "impersonation_sessions";

export function getMobileRealtimeInvalidationKeys(
  accessToken: string,
  table: MobileRealtimeTable,
): readonly (readonly unknown[])[] {
  // Prefix-only key — the bootstrap entry is keyed by user id, which is stable
  // across token refreshes and which this module has no reason to restate.
  const bootstrap = ["mobile", "bootstrap"] as const;
  const profile = mobileQueryKeys.profile(accessToken);
  const people = mobileQueryKeys.people(accessToken);
  const managementUsers = mobileQueryKeys.managementUsers(accessToken);
  const person = mobileQueryKeys.personPrefix(accessToken);
  const schedule = ["mobile", "schedule"] as const;
  const requests = ["mobile", "requests"] as const;
  const profileChangeRequests = mobileQueryKeys.adminProfileChangeRequests(accessToken);
  const profileChangeRequestsOwn = mobileQueryKeys.profileChangeRequests(accessToken);
  const shiftSwapOptions = ["mobile", "shift-swap-options"] as const;
  const notifications = mobileQueryKeys.notificationsPrefix(accessToken);
  const notificationFacets = mobileQueryKeys.notificationFacets(accessToken);
  // Prefix-matches useAdminDashboard's query key. The person's own schedule
  // lives under `schedule` wherever it is read (`mySchedule`). AuthSessionProvider
  // clears the cache at an account or organization boundary, so this family
  // prefix can only reach the current identity's remaining entries.
  const dashboard = ["mobile", "dashboard"] as const;

  switch (table) {
    case "organizations":
    case "focus_areas":
    case "shift_categories":
    case "jobs":
    case "job_shift_overrides":
    case "absence_types":
    case "coverage_requirements":
    case "departments":
    case "certifications":
    case "organization_roles":
    case "indicator_types":
      return [bootstrap, profile, schedule, requests, person, dashboard, shiftSwapOptions];
    case "organization_memberships":
      return [bootstrap, profile, people, person, managementUsers];
    case "subscriptions":
      return [bootstrap, profile, people, person];
    case "invitations":
      return [bootstrap, profile, people, person, managementUsers, dashboard];
    case "employees":
      return [
        bootstrap,
        profile,
        people,
        person,
        managementUsers,
        schedule,
        requests,
        dashboard,
        shiftSwapOptions,
      ];
    case "shift_requests":
      return [requests, schedule, dashboard, shiftSwapOptions];
    case "schedule_cells":
    case "schedule_cell_snapshots":
    case "schedule_cell_segments":
      return [schedule, requests, dashboard, shiftSwapOptions];
    // Entries carry their indicators (42b), including the Home card's own
    // schedule; indicators do not change the admin dashboard's figures.
    case "schedule_notes":
      return [schedule];
    // An added or removed open shift (item 64b).
    case "day_staffing_needs":
      return [requests, schedule, dashboard];
    case "profile_change_requests":
      return [profileChangeRequests, profileChangeRequestsOwn, profile];
    case "notifications":
      return [notifications, bootstrap, notificationFacets];
    case "recurring_shifts":
      return [schedule, requests, dashboard, shiftSwapOptions];
    case "publish_history":
      return [schedule, requests, dashboard];
    case "audit_log":
    case "impersonation_sessions":
      return [bootstrap, profile];
  }
}

/**
 * While the app is away a change only marks its queries stale: a request sent
 * then is suspended with the app, and the return to the front refetches every
 * stale query once anyway. In front, the screens on show refetch at once.
 */
function realtimeRefetchType(): "active" | "none" {
  return focusManager.isFocused() ? "active" : "none";
}

export function invalidateMobileRealtimeQueries(
  queryClient: QueryClient,
  accessToken: string,
  table: MobileRealtimeTable,
): void {
  for (const queryKey of getMobileRealtimeInvalidationKeys(accessToken, table)) {
    void queryClient.invalidateQueries({ queryKey, refetchType: realtimeRefetchType() });
  }
}

/**
 * Every query family the given tables feed, each invalidated once. For a
 * realtime catch-up after a dropped channel, when any of them may have
 * changed unseen; per-table calls would restart the same refetch many times.
 * A refetch already in flight (usually the foreground's) is kept rather than
 * cancelled and sent again, and read once more when it settles.
 */
export function invalidateMobileRealtimeQueriesForTables(
  queryClient: QueryClient,
  accessToken: string,
  tables: readonly MobileRealtimeTable[],
): void {
  const seen = new Set<string>();
  for (const table of tables) {
    for (const queryKey of getMobileRealtimeInvalidationKeys(accessToken, table)) {
      const id = JSON.stringify(queryKey);
      if (seen.has(id)) continue;
      seen.add(id);
      refetchAfterInFlight(queryClient, queryKey, (exactKey) => {
        void queryClient.invalidateQueries({
          queryKey: exactKey,
          exact: true,
          refetchType: realtimeRefetchType(),
        });
      });
      void queryClient.invalidateQueries(
        { queryKey, refetchType: realtimeRefetchType() },
        { cancelRefetch: false },
      );
    }
  }
}
