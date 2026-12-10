import type { MobileDepartedShift, ShiftRequestResult } from "@dubgrid/contracts";
import { scheduleViewerVisibility } from "@dubgrid/authz";
import type { MobileAuthContext } from "@/features/mobile/server";
import { fetchShiftRequestStories } from "@/features/schedule/server/request-results";
import { departedShiftDisplay } from "@/lib/departed-shifts";
import { fetchAssignmentContext } from "@/lib/server/schedule-context";
import { buildShiftChangeResolvers } from "@/lib/shift-change-web";

type DayEntry = { employeeId: string; date: string };

/** How a range's shifts came to people, and which shifts left them. */
export interface MobileRequestStories {
  results: ShiftRequestResult[];
  departed: MobileDepartedShift[];
}

export const NO_REQUEST_STORIES: MobileRequestStories = { results: [], departed: [] };

function byDay<T extends DayEntry>(items: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = `${item.employeeId}_${item.date}`;
    map.set(key, [...(map.get(key) ?? []), item]);
  }
  return map;
}

/** Each day's request results and departed shifts, on the entry for that person and day. */
export function withRequestResults<TEntry extends DayEntry>(
  entries: TEntry[],
  stories: MobileRequestStories,
): (TEntry & { requestResults: ShiftRequestResult[]; departedShifts: MobileDepartedShift[] })[] {
  const results = byDay(stories.results);
  const departed = byDay(stories.departed);
  return entries.map((entry) => {
    const key = `${entry.employeeId}_${entry.date}`;
    return {
      ...entry,
      requestResults: results.get(key) ?? [],
      departedShifts: departed.get(key) ?? [],
    };
  });
}

/** Whoever runs the schedule or answers requests sees every shift's story. */
export function seesEveryRequestResult(permissions: MobileAuthContext["permissions"]): boolean {
  return (
    permissions.isGridmaster ||
    permissions.isSuperAdmin ||
    permissions.canEditShifts ||
    permissions.canPublishSchedule ||
    permissions.canApproveShiftRequests
  );
}

/**
 * The request results for a mobile schedule payload. Hidden staff need no
 * filter here: they have no entry for a result to ride on.
 */
export async function fetchMobileRequestResults(
  auth: Pick<MobileAuthContext, "serviceClient" | "currentOrg" | "permissions" | "user">,
  employeeId: string | null,
  range: { startDate: string; endDate: string },
): Promise<MobileRequestStories> {
  const stories = await fetchShiftRequestStories(
    auth.serviceClient,
    {
      orgId: auth.currentOrg.id,
      employeeId,
      showApprover: scheduleViewerVisibility(auth.permissions, auth.currentOrg).showPublisher,
      viewerUserId: auth.user.id,
    },
    range,
  );
  if (stories.departed.length === 0) return { results: stories.results, departed: [] };
  const context = await fetchAssignmentContext(auth.serviceClient, auth.currentOrg.id);
  const resolvers = buildShiftChangeResolvers({ ...context, absenceTypes: [] });
  return {
    results: stories.results,
    departed: stories.departed.map((departed) => ({
      ...departed,
      display: departedShiftDisplay(departed.shift, resolvers),
    })),
  };
}
