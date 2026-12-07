import type { ShiftRequestResult } from "@dubgrid/contracts";
import { scheduleViewerVisibility } from "@dubgrid/authz";
import type { MobileAuthContext } from "@/features/mobile/server";
import { fetchShiftRequestResults } from "@/features/schedule/server/request-results";

type DayEntry = { employeeId: string; date: string };

/** Each day's request results, on the entry for that person and day. */
export function withRequestResults<TEntry extends DayEntry>(
  entries: TEntry[],
  results: ShiftRequestResult[],
): (TEntry & { requestResults: ShiftRequestResult[] })[] {
  const byDay = new Map<string, ShiftRequestResult[]>();
  for (const result of results) {
    const key = `${result.employeeId}_${result.date}`;
    byDay.set(key, [...(byDay.get(key) ?? []), result]);
  }
  return entries.map((entry) => ({
    ...entry,
    requestResults: byDay.get(`${entry.employeeId}_${entry.date}`) ?? [],
  }));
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
  auth: Pick<MobileAuthContext, "serviceClient" | "currentOrg" | "permissions">,
  employeeId: string | null,
  range: { startDate: string; endDate: string },
): Promise<ShiftRequestResult[]> {
  return fetchShiftRequestResults(
    auth.serviceClient,
    {
      orgId: auth.currentOrg.id,
      employeeId,
      showApprover: scheduleViewerVisibility(auth.permissions, auth.currentOrg).showPublisher,
    },
    range,
  );
}
