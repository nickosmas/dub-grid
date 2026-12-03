import { queryOptions, useQueries } from "@tanstack/react-query";

import { fetchScheduleNotes } from "@/features/schedule/client";
import { queryKeys } from "@/lib/query-keys";
import type { ScheduleNote } from "@/types";

const NO_NOTES: ScheduleNote[] = [];

/** Shared with the sign-in prefetch so both read one cache entry. */
export function dashboardScheduleNotesQueryOptions(
  orgId: string,
  window: { start: string; end: string },
) {
  return queryOptions<ScheduleNote[]>({
    queryKey: [...queryKeys.shifts.all(orgId), "scheduleNotes", window.start, window.end],
    queryFn: () => fetchScheduleNotes(orgId, window.start, window.end),
  });
}

/**
 * The windows' schedule notes, requested beside the dashboard's shifts rather
 * than after them. Keyed under the organization's shifts so the realtime
 * `schedule_notes` invalidation refreshes it. A failed request shows no notes
 * and leaves the schedule as it is.
 */
export function useDashboardScheduleNotes(
  orgId: string,
  windows: readonly { start: string; end: string }[],
): ScheduleNote[] {
  return useQueries({
    queries: windows.map((window) => dashboardScheduleNotesQueryOptions(orgId, window)),
    combine: combineNotes,
  });
}

function combineNotes(results: readonly { data?: ScheduleNote[] }[]): ScheduleNote[] {
  if (results.length === 1) return results[0].data ?? NO_NOTES;
  const byId = new Map<string, ScheduleNote>();
  for (const result of results) {
    for (const note of result.data ?? []) byId.set(String(note.id), note);
  }
  return byId.size === 0 ? NO_NOTES : [...byId.values()];
}
