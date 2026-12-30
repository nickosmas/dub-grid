import { orgDb } from "@/lib/db/org-db";
import { mobileAbsenceViewer } from "@/features/mobile/server/absence-viewer";
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  mobileShiftSwapOptionsQuerySchema,
  mobileShiftSwapOptionsResponseSchema,
  normalizeMobileScheduleRange,
  type MobileScheduleEntry,
} from "@dubgrid/contracts";
import { withoutHiddenStaff } from "@dubgrid/data-access";
import type { DbEmployee, DbJobDefinition, DbNamedItem } from "@dubgrid/db-types";
import { withScheduleVisibility } from "@dubgrid/mobile-api-core";
import {
  addDaysToIsoDate,
  overlapsAdjacentDays,
  timesOverlap,
  type TimeRange,
} from "@dubgrid/schedule-core";
import {
  fetchLinkedEmployeeForUser,
  fetchMobileHiddenPeople,
  fetchMobileScheduleEntries,
  requireMobileAuth,
} from "@/features/mobile/server";
import { isEmployeeQualifiedForJob } from "@/lib/assignable-shifts";
import { rowToJobDefinition, rowToNamedItem } from "@/lib/db/mappers";
import { fetchAllRows, JOB_COLS, ORG_ROLE_COLS } from "@/lib/db/shared";
import { fetchWaitingRequestDays, personDayKey } from "@/lib/server/waiting-request-days";

export const dynamic = "force-dynamic";

function toTimeRange(
  start: string | null | undefined,
  end: string | null | undefined,
): TimeRange | null {
  const normalizedStart = start?.slice(0, 5) ?? null;
  const normalizedEnd = end?.slice(0, 5) ?? null;

  if (!normalizedStart || !normalizedEnd) {
    return null;
  }

  return {
    start: normalizedStart,
    end: normalizedEnd,
  };
}

function getEntryTimeRanges(entry: MobileScheduleEntry): TimeRange[] {
  if (entry.state.kind !== "worked") {
    return [];
  }

  const segmentRanges = entry.presentation.segments.flatMap((segment) => {
    const range = toTimeRange(
      segment.startTime ?? segment.shiftStartTime ?? null,
      segment.endTime ?? segment.shiftEndTime ?? null,
    );
    return range ? [range] : [];
  });

  if (segmentRanges.length > 0) {
    return segmentRanges;
  }

  const presentationRange = toTimeRange(entry.presentation.startTime, entry.presentation.endTime);

  return presentationRange ? [presentationRange] : [];
}

function getRequiredFocusAreaIds(entry: MobileScheduleEntry): number[] {
  const ids = new Set<number>();
  if (entry.presentation.focusAreaId != null) {
    ids.add(entry.presentation.focusAreaId);
  }
  for (const segment of entry.presentation.segments) {
    if (segment.focusAreaId != null) {
      ids.add(segment.focusAreaId);
    }
  }
  return [...ids];
}

function canWorkRequiredFocusAreas(
  employeeFocusAreaIds: readonly number[],
  requiredFocusAreaIds: readonly number[],
): boolean {
  return requiredFocusAreaIds.every((id) => employeeFocusAreaIds.includes(id));
}

function isWorkedShiftEntry(entry: MobileScheduleEntry): boolean {
  return (
    entry.change?.kind !== "deleted" &&
    entry.state.kind === "worked" &&
    entry.state.segments.some((segment) => segment.shiftId != null)
  );
}

function buildEntriesByEmployeeAndDate(entries: MobileScheduleEntry[]) {
  const byKey = new Map<string, MobileScheduleEntry>();
  for (const entry of entries) {
    byKey.set(`${entry.employeeId}:${entry.date}`, entry);
  }
  return byKey;
}

function getEntryJobIds(entry: MobileScheduleEntry): number[] {
  return entry.state.kind === "worked"
    ? [...new Set(entry.state.segments.map((segment) => segment.jobId))]
    : [];
}

/**
 * Someone's shifts the day before and after `date`. The shift a swap takes off
 * them doesn't count; of two that day either may be the one, so both stay.
 */
function getAdjacentRanges(
  entriesByEmployeeDate: ReadonlyMap<string, MobileScheduleEntry>,
  employeeId: string,
  date: string,
  leavingDate?: string,
) {
  const rangesOn = (day: string) => {
    const entry = entriesByEmployeeDate.get(`${employeeId}:${day}`);
    if (!entry || !isWorkedShiftEntry(entry)) return [];
    const ranges = getEntryTimeRanges(entry);
    return day === leavingDate && ranges.length === 1 ? [] : ranges;
  };
  return {
    before: rangesOn(addDaysToIsoDate(date, -1)),
    after: rangesOn(addDaysToIsoDate(date, 1)),
  };
}

export function getSwapOptions(input: {
  requesterEntry: MobileScheduleEntry;
  /** The days on offer, plus one either side for nights that cross midnight. */
  entries: MobileScheduleEntry[];
  /** The days on offer; every day in `entries` when left out. */
  range?: { startDate: string; endDate: string };
  /** Past shifts of staff who have left stay on the schedule; they cannot take a swap. */
  activeEmployeeIds: ReadonlySet<string>;
  /** Days someone already has a request waiting on, as `personDayKey`; the server refuses a second. */
  waitingDays?: ReadonlySet<string>;
  /** Whether someone has a role and certification for a job. */
  qualifies?: (employeeId: string, jobId: number) => boolean;
}): MobileScheduleEntry[] {
  // With two shifts that day they pick one, so one they can take is enough here.
  const canTakeOneOf = (employeeId: string, entry: MobileScheduleEntry) => {
    const jobIds = getEntryJobIds(entry);
    return (
      jobIds.length === 0 || jobIds.some((jobId) => input.qualifies?.(employeeId, jobId) !== false)
    );
  };
  const entriesByEmployeeDate = buildEntriesByEmployeeAndDate(input.entries);
  const requesterRanges = getEntryTimeRanges(input.requesterEntry);
  const requesterRequiredFocusAreaIds = getRequiredFocusAreaIds(input.requesterEntry);

  return input.entries.filter((entry) => {
    if (
      entry.employeeId === input.requesterEntry.employeeId ||
      (input.range != null &&
        (entry.date < input.range.startDate || entry.date > input.range.endDate)) ||
      !input.activeEmployeeIds.has(entry.employeeId) ||
      input.waitingDays?.has(personDayKey(entry.employeeId, entry.date)) ||
      !isWorkedShiftEntry(entry) ||
      !canWorkRequiredFocusAreas(
        input.requesterEntry.employeeFocusAreaIds,
        getRequiredFocusAreaIds(entry),
      ) ||
      !canWorkRequiredFocusAreas(entry.employeeFocusAreaIds, requesterRequiredFocusAreaIds) ||
      !canTakeOneOf(input.requesterEntry.employeeId, entry) ||
      !canTakeOneOf(entry.employeeId, input.requesterEntry)
    ) {
      return false;
    }

    const targetRanges = getEntryTimeRanges(entry);
    const requesterId = input.requesterEntry.employeeId;
    const requesterDate = input.requesterEntry.date;
    if (
      overlapsAdjacentDays(
        targetRanges,
        getAdjacentRanges(entriesByEmployeeDate, requesterId, entry.date, requesterDate),
      ) ||
      overlapsAdjacentDays(
        requesterRanges,
        getAdjacentRanges(entriesByEmployeeDate, entry.employeeId, requesterDate, entry.date),
      )
    ) {
      return false;
    }

    if (entry.date === input.requesterEntry.date) {
      return !timesOverlap(requesterRanges, targetRanges);
    }

    // Mirrors `swap_request_conflict` (migration 209): a published absence on
    // the day a shift would move to blocks the swap, as does overlapping work.
    const requesterExistingTargetDateEntry =
      entriesByEmployeeDate.get(`${input.requesterEntry.employeeId}:${entry.date}`) ?? null;
    if (
      requesterExistingTargetDateEntry &&
      (requesterExistingTargetDateEntry.state.kind === "absence" ||
        timesOverlap(getEntryTimeRanges(requesterExistingTargetDateEntry), targetRanges))
    ) {
      return false;
    }

    const targetExistingRequesterDateEntry =
      entriesByEmployeeDate.get(`${entry.employeeId}:${input.requesterEntry.date}`) ?? null;
    if (
      targetExistingRequesterDateEntry &&
      (targetExistingRequesterDateEntry.state.kind === "absence" ||
        timesOverlap(getEntryTimeRanges(targetExistingRequesterDateEntry), requesterRanges))
    ) {
      return false;
    }

    return true;
  });
}

/** The swap-partner pool: active staff, without the people this viewer must not see. */
export async function fetchActiveEmployeeIds(
  serviceClient: SupabaseClient,
  orgId: string,
  hiddenUserIds: readonly string[],
): Promise<Set<string>> {
  const rows = await fetchAllRows<{ id: string }>((from, to) =>
    withoutHiddenStaff(
      orgDb(serviceClient, orgId)
        .query("employees", (rows) => rows.select("id"))
        .eq("status", "active")
        .is("archived_at", null),
      hiddenUserIds,
    )
      .order("id")
      .range(from, to),
  );
  return new Set(rows.map((row) => row.id));
}

/** Who can take which shift by role and certification, as the database checks a swap. */
export async function fetchShiftQualifications(serviceClient: SupabaseClient, orgId: string) {
  const db = orgDb(serviceClient, orgId);
  const [employees, jobs, orgRoles] = await Promise.all([
    fetchAllRows<Pick<DbEmployee, "id" | "certification_id" | "role_ids" | "focus_area_ids">>(
      (from, to) =>
        db
          .query("employees", (rows) =>
            rows.select("id, certification_id, role_ids, focus_area_ids"),
          )
          .is("archived_at", null)
          .order("id")
          .range(from, to),
    ),
    db.query("jobs", (rows) => rows.select(JOB_COLS)).is("archived_at", null),
    db.query("organization_roles", (rows) => rows.select(ORG_ROLE_COLS)).is("archived_at", null),
  ]);
  const error = jobs.error ?? orgRoles.error;
  if (error) throw error;

  const context = {
    jobs: ((jobs.data ?? []) as unknown as DbJobDefinition[]).map(rowToJobDefinition),
    orgRoles: ((orgRoles.data ?? []) as unknown as DbNamedItem[]).map(rowToNamedItem),
  };
  const peopleById = new Map(
    employees.map((row) => [
      row.id,
      {
        certificationId: row.certification_id,
        roleIds: row.role_ids ?? [],
        focusAreaIds: row.focus_area_ids ?? [],
      },
    ]),
  );

  return (employeeId: string, jobId: number): boolean => {
    const person = peopleById.get(employeeId);
    const job = context.jobs.find((candidate) => candidate.id === jobId) ?? null;
    return person != null && isEmployeeQualifiedForJob(person, job, [], context.orgRoles);
  };
}

/** Which of these shifts each person could take, for the app to offer only those. */
export function getQualifiedJobIds(input: {
  requesterEntry: MobileScheduleEntry;
  options: MobileScheduleEntry[];
  activeEmployeeIds: ReadonlySet<string>;
  qualifies: (employeeId: string, jobId: number) => boolean;
}): Record<string, number[]> {
  const requesterId = input.requesterEntry.employeeId;
  const requesterJobIds = getEntryJobIds(input.requesterEntry);
  const offeredJobIds = [...new Set(input.options.flatMap(getEntryJobIds))];
  return Object.fromEntries(
    [...new Set([...input.activeEmployeeIds, requesterId])].map((employeeId) => [
      employeeId,
      (employeeId === requesterId ? offeredJobIds : requesterJobIds).filter((jobId) =>
        input.qualifies(employeeId, jobId),
      ),
    ]),
  );
}

/** Which of the requester's shifts each teammate could cover beside their own, the nights either side included. */
export function getCoverableJobIds(input: {
  requesterEntry: MobileScheduleEntry;
  entries: MobileScheduleEntry[];
  activeEmployeeIds: ReadonlySet<string>;
  qualifies: (employeeId: string, jobId: number) => boolean;
}): Record<string, number[]> {
  const { requesterEntry } = input;
  const entriesByEmployeeDate = buildEntriesByEmployeeAndDate(input.entries);
  const allRanges = getEntryTimeRanges(requesterEntry);
  // A shift with no job named on its times is held to the whole day's hours.
  const rangesForJob = (jobId: number) => {
    const ranges = requesterEntry.presentation.segments.flatMap((segment) => {
      const range = toTimeRange(
        segment.startTime ?? segment.shiftStartTime,
        segment.endTime ?? segment.shiftEndTime,
      );
      return segment.jobId === jobId && range ? [range] : [];
    });
    return ranges.length > 0 ? ranges : allRanges;
  };
  return Object.fromEntries(
    [...input.activeEmployeeIds]
      .filter((employeeId) => employeeId !== requesterEntry.employeeId)
      .map((employeeId) => {
        const adjacent = getAdjacentRanges(entriesByEmployeeDate, employeeId, requesterEntry.date);
        return [
          employeeId,
          getEntryJobIds(requesterEntry).filter(
            (jobId) =>
              input.qualifies(employeeId, jobId) &&
              !overlapsAdjacentDays(rangesForJob(jobId), adjacent),
          ),
        ];
      }),
  );
}

export async function GET(req: NextRequest) {
  const auth = await requireMobileAuth(req);
  if ("response" in auth) return auth.response;

  const queryResult = mobileShiftSwapOptionsQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  );
  if (!queryResult.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }

  let range: { startDate: string; endDate: string };
  try {
    range = normalizeMobileScheduleRange(queryResult.data);
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }

  const linkedEmployee = await fetchLinkedEmployeeForUser(
    auth.serviceClient,
    auth.currentOrg.id,
    auth.user.id,
  );
  const canCreateForEmployee =
    linkedEmployee?.id === queryResult.data.requesterEmpId ||
    auth.permissions.canEditShifts ||
    auth.permissions.canApproveShiftRequests ||
    auth.permissions.canManageEmployees;

  if (!canCreateForEmployee) {
    return NextResponse.json(
      { error: "You don't have permission to view those swap options." },
      { status: 403 },
    );
  }

  const [entries, activeEmployeeIds, waitingDays, qualifies] = await Promise.all([
    fetchMobileScheduleEntries(auth.serviceClient, {
      orgId: auth.currentOrg.id,
      startDate: addDaysToIsoDate(range.startDate, -1),
      endDate: addDaysToIsoDate(range.endDate, 1),
      absenceViewer: mobileAbsenceViewer(auth),
      viewerUserId: auth.user.id,
    }),
    fetchMobileHiddenPeople(auth).then((hiddenUserIds) =>
      fetchActiveEmployeeIds(auth.serviceClient, auth.currentOrg.id, hiddenUserIds),
    ),
    fetchWaitingRequestDays(auth.serviceClient, auth.currentOrg.id),
    fetchShiftQualifications(auth.serviceClient, auth.currentOrg.id),
  ]);
  const requesterEntry =
    entries.find(
      (entry) =>
        entry.employeeId === queryResult.data.requesterEmpId &&
        entry.date === queryResult.data.requesterShiftDate,
    ) ?? null;

  const options =
    requesterEntry && isWorkedShiftEntry(requesterEntry)
      ? getSwapOptions({
          requesterEntry,
          entries,
          range,
          activeEmployeeIds,
          waitingDays,
          qualifies,
        })
      : [];

  return NextResponse.json(
    mobileShiftSwapOptionsResponseSchema.parse({
      range,
      // Partners' shifts follow the organization's settings on who published
      // and what changed, as the schedule does (item 46f).
      entries: withScheduleVisibility(options, auth.permissions, auth.currentOrg),
      qualifiedJobIds: requesterEntry
        ? getQualifiedJobIds({ requesterEntry, options, activeEmployeeIds, qualifies })
        : {},
      coverableJobIds: requesterEntry
        ? getCoverableJobIds({ requesterEntry, entries, activeEmployeeIds, qualifies })
        : {},
    }),
  );
}
