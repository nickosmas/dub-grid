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
import { withScheduleVisibility } from "@dubgrid/mobile-api-core";
import { timesOverlap, type TimeRange } from "@dubgrid/schedule-core";
import {
  fetchLinkedEmployeeForUser,
  fetchMobileHiddenPeople,
  fetchMobileScheduleEntries,
  requireMobileAuth,
} from "@/features/mobile/server";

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

function personDayKey(employeeId: string, date: string): string {
  return `${employeeId}:${date}`;
}

export function getSwapOptions(input: {
  requesterEntry: MobileScheduleEntry;
  entries: MobileScheduleEntry[];
  /** Past shifts of staff who have left stay on the schedule; they cannot take a swap. */
  activeEmployeeIds: ReadonlySet<string>;
  /** Days someone already has a request waiting on, as `personDayKey`; the server refuses a second. */
  waitingDays?: ReadonlySet<string>;
}): MobileScheduleEntry[] {
  const entriesByEmployeeDate = buildEntriesByEmployeeAndDate(input.entries);
  const requesterRanges = getEntryTimeRanges(input.requesterEntry);
  const requesterRequiredFocusAreaIds = getRequiredFocusAreaIds(input.requesterEntry);

  return input.entries.filter((entry) => {
    if (
      entry.employeeId === input.requesterEntry.employeeId ||
      !input.activeEmployeeIds.has(entry.employeeId) ||
      input.waitingDays?.has(personDayKey(entry.employeeId, entry.date)) ||
      !isWorkedShiftEntry(entry) ||
      !canWorkRequiredFocusAreas(
        input.requesterEntry.employeeFocusAreaIds,
        getRequiredFocusAreaIds(entry),
      ) ||
      !canWorkRequiredFocusAreas(entry.employeeFocusAreaIds, requesterRequiredFocusAreaIds)
    ) {
      return false;
    }

    const targetRanges = getEntryTimeRanges(entry);
    if (entry.date === input.requesterEntry.date) {
      return !timesOverlap(requesterRanges, targetRanges);
    }

    // Mirrors `swap_request_conflict` (migration 026): a published absence on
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
  const { data, error } = await withoutHiddenStaff(
    orgDb(serviceClient, orgId)
      .query("employees", (rows) => rows.select("id"))
      .eq("status", "active")
      .is("archived_at", null),
    hiddenUserIds,
  );
  if (error) throw error;
  return new Set((data ?? []).map((row: { id: string }) => row.id));
}

/** Every person and day a waiting request already involves, whoever asked it. */
async function fetchWaitingDays(
  serviceClient: SupabaseClient,
  orgId: string,
): Promise<Set<string>> {
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("shift_requests", (rows) =>
      rows.select("requester_emp_id, requester_shift_date, target_emp_id, target_shift_date"),
    )
    .in("status", ["open", "pending_approval"]);
  if (error) throw error;
  const days = new Set<string>();
  for (const row of data ?? []) {
    days.add(personDayKey(row.requester_emp_id, row.requester_shift_date));
    if (row.target_emp_id && row.target_shift_date) {
      days.add(personDayKey(row.target_emp_id, row.target_shift_date));
    }
  }
  return days;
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

  const [entries, activeEmployeeIds, waitingDays] = await Promise.all([
    fetchMobileScheduleEntries(auth.serviceClient, {
      orgId: auth.currentOrg.id,
      ...range,
      absenceViewer: mobileAbsenceViewer(auth),
      viewerUserId: auth.user.id,
    }),
    fetchMobileHiddenPeople(auth).then((hiddenUserIds) =>
      fetchActiveEmployeeIds(auth.serviceClient, auth.currentOrg.id, hiddenUserIds),
    ),
    fetchWaitingDays(auth.serviceClient, auth.currentOrg.id),
  ]);
  const requesterEntry =
    entries.find(
      (entry) =>
        entry.employeeId === queryResult.data.requesterEmpId &&
        entry.date === queryResult.data.requesterShiftDate,
    ) ?? null;

  const options =
    requesterEntry && isWorkedShiftEntry(requesterEntry)
      ? getSwapOptions({ requesterEntry, entries, activeEmployeeIds, waitingDays })
      : [];

  return NextResponse.json(
    mobileShiftSwapOptionsResponseSchema.parse({
      range,
      // Partners' shifts follow the organization's settings on who published
      // and what changed, as the schedule does (item 46f).
      entries: withScheduleVisibility(options, auth.permissions, auth.currentOrg),
    }),
  );
}
