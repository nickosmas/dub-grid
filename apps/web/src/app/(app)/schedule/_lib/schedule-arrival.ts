import type { QueryClient } from "@tanstack/react-query";
import { orderFocusAreasByDepartment } from "@dubgrid/domain";
import { getIsoDateInTimeZone, parseLocalDateKey } from "@dubgrid/schedule-core";
import { isLessonStarting } from "@/features/guides/guide-store";
import type { OrganizationBootstrap } from "@/features/organization/client";
import { fetchScheduleNotes, fetchShifts } from "@/features/schedule/client";
import { employeesQueryOptions } from "@/hooks/useEmployees";
import { AUTO_ONE_WEEK } from "@/hooks/useMediaQuery";
import { buildAbsenceTypeLabelMap } from "@/hooks/useOrganizationData";
import { buildAssignableShiftDisplayMap } from "@/lib/assignable-shifts";
import { queryKeys } from "@/lib/query-keys";
import {
  getScheduleStartForSpan,
  realignTwoWeekScheduleStart,
  resolveScheduleSpan,
} from "@/lib/schedule-view";
import { createShiftJobCompatibilityMaps } from "@/lib/shift-job-segments";
import { addDays, formatDateKey, getWeekStart } from "@/lib/utils";
import { getInitialFetchWindow } from "./operations";
import { readCoveringWindow, writeScheduleWindow } from "./schedule-cache";
import { buildScheduleNoteMap } from "./schedule-window";

/** How long the page before may stay up for the grid before Schedule opens on its own loading screen. */
export const SCHEDULE_ARRIVAL_LIMIT_MS = 3000;

/** Where Schedule opens: its first day, and the dates its first paint reads. */
export function openingScheduleView({
  initialDate,
  isDay,
  payPeriodStartDate,
  today,
}: {
  initialDate: string | null;
  isDay: boolean;
  payPeriodStartDate: string | null;
  /** Local midnight of the organization's day. */
  today: Date;
}): { weekStart: Date; window: { start: string; end: string } } {
  const anchor = initialDate ? parseLocalDateKey(initialDate) : today;
  const span =
    isDay || isLessonStarting()
      ? 1
      : resolveScheduleSpan(2, window.matchMedia(AUTO_ONE_WEEK).matches);
  const weekStart = isDay
    ? getScheduleStartForSpan({ date: anchor, span: 1, payPeriodStartDate })
    : realignTwoWeekScheduleStart(getWeekStart(anchor), span, payPeriodStartDate);
  return {
    weekStart,
    window: getInitialFetchWindow({
      startDateKey: formatDateKey(weekStart),
      endDateKey: formatDateKey(addDays(weekStart, span === 2 ? 13 : 6)),
    }),
  };
}

const arrivals = new WeakMap<QueryClient, Map<string, Promise<void>>>();

/**
 * Loads what Schedule's first paint needs into the cache, once per set of
 * dates. Returns null when it is already there, or when the organization isn't
 * known yet; the page then loads for itself. Never rejects: a failure is the
 * page's to retry and report.
 */
export function loadScheduleArrival(
  queryClient: QueryClient,
  {
    orgId,
    canEditShifts,
    initialDate,
    isDay,
  }: {
    orgId: string | null;
    canEditShifts: boolean;
    initialDate: string | null;
    isDay: boolean;
  },
): Promise<void> | null {
  const bootstrap = queryClient.getQueryData<OrganizationBootstrap>(queryKeys.org.bootstrap());
  const org = bootstrap?.org;
  if (!bootstrap || !org || org.id !== orgId) return null;

  const { window: range } = openingScheduleView({
    initialDate,
    isDay,
    payPeriodStartDate: org.payPeriodStartDate ?? null,
    today: parseLocalDateKey(getIsoDateInTimeZone(new Date(), org.timezone ?? null)),
  });
  const isGridReady = readCoveringWindow(queryClient, org.id, canEditShifts, range) !== null;
  const roster = employeesQueryOptions(org.id);
  if (isGridReady && queryClient.getQueryData(roster.queryKey)) return null;

  const running = arrivals.get(queryClient) ?? new Map<string, Promise<void>>();
  arrivals.set(queryClient, running);
  const key = [org.id, canEditShifts, range.start, range.end].join("|");
  const current = running.get(key);
  if (current) return current;

  const load = Promise.all([
    queryClient.ensureQueryData(roster),
    isGridReady ? null : loadGrid(queryClient, bootstrap, org, canEditShifts, range),
  ]);
  const limit = new Promise<void>((resolve) => setTimeout(resolve, SCHEDULE_ARRIVAL_LIMIT_MS));
  const arrival = Promise.race([
    load.then(
      () => undefined,
      () => undefined,
    ),
    limit,
  ]);
  running.set(key, arrival);
  return arrival;
}

/** Forgets finished loads, so a later visit whose dates aren't cached asks again. */
export function clearScheduleArrivals(queryClient: QueryClient): void {
  arrivals.delete(queryClient);
}

async function loadGrid(
  queryClient: QueryClient,
  bootstrap: OrganizationBootstrap,
  org: NonNullable<OrganizationBootstrap["org"]>,
  canEditShifts: boolean,
  range: { start: string; end: string },
): Promise<void> {
  const assignments = bootstrap.allAssignmentDefinitions ?? [];
  const shiftCategories = bootstrap.shiftCategories ?? [];
  const jobs = bootstrap.jobs ?? [];
  const shiftDisplayMode = org.shiftDisplayMode ?? "code";
  const [shifts, noteRows] = await Promise.all([
    fetchShifts(
      org.id,
      canEditShifts,
      buildAssignableShiftDisplayMap({
        assignments,
        shiftCategories,
        jobs,
        focusAreas: orderFocusAreasByDepartment(
          bootstrap.focusAreas ?? [],
          bootstrap.departments ?? [],
        ),
        shiftDisplayMode,
      }),
      buildAbsenceTypeLabelMap(bootstrap.allAbsenceTypes ?? [], org.shiftDisplayMode),
      range.start,
      range.end,
      createShiftJobCompatibilityMaps({ assignments, shiftCategories, jobs, shiftDisplayMode }),
    ),
    fetchScheduleNotes(org.id, range.start, range.end),
  ]);
  // The page may have opened past the limit and loaded more than this did.
  if (readCoveringWindow(queryClient, org.id, canEditShifts, range)) return;
  writeScheduleWindow(queryClient, org.id, {
    window: range,
    shifts,
    notes: buildScheduleNoteMap(noteRows),
    canEditShifts,
  });
}
