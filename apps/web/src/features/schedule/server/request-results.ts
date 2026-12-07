import type { SupabaseClient } from "@supabase/supabase-js";
import type { ShiftRequestResult } from "@dubgrid/contracts";
import { orgDb } from "@/lib/db/org-db";

export interface ShiftRequestResultsViewer {
  orgId: string;
  /** Only this person's shifts; null reads everyone's. */
  employeeId: string | null;
  /** Settings > Display's publisher switch, as it applies to this viewer (item 46f). */
  showApprover: boolean;
  /** People this viewer must not be shown (internal accounts). */
  hiddenEmployeeIds?: readonly string[];
}

interface EmbeddedRequest {
  type: "pickup" | "swap" | "calloff";
  requester_emp_id: string;
  target_emp_id: string | null;
  parent_request_id: string | null;
}

interface EmbeddedRequestChange {
  approved_at: string;
  approved_by: string | null;
  shift_requests: EmbeddedRequest | EmbeddedRequest[] | null;
}

export interface RequestShiftChangeRow {
  shift_key: string;
  emp_id: string;
  date: string;
  request_role: "given" | "taken" | "called_off" | null;
  request_change_id: number;
  request_change: EmbeddedRequestChange | EmbeddedRequestChange[] | null;
}

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

/**
 * The newest approval to touch each shift. Both sides of one approval share
 * its time, so the side that took the shift wins over the side that gave it.
 */
function newestPerShift(rows: readonly RequestShiftChangeRow[]) {
  const newest = new Map<string, { row: RequestShiftChangeRow; change: EmbeddedRequestChange }>();
  for (const row of rows) {
    const change = one(row.request_change);
    if (!change) continue;
    const current = newest.get(row.shift_key);
    if (!current) {
      newest.set(row.shift_key, { row, change });
      continue;
    }
    const order =
      change.approved_at.localeCompare(current.change.approved_at) ||
      Number(row.request_role === "taken") - Number(current.row.request_role === "taken") ||
      row.request_change_id - current.row.request_change_id;
    if (order > 0) newest.set(row.shift_key, { row, change });
  }
  return [...newest.values()];
}

interface PendingResult {
  result: Omit<ShiftRequestResult, "otherEmployeeName" | "approvedByName">;
  otherEmployeeId: string | null;
  approvedBy: string | null;
}

/**
 * Each shift a request gave to the person who holds it now, from the
 * per-shift records (item 65b). A shift given away again, or called off,
 * carries none: only the approval that took it to its holder counts.
 */
export function selectShiftRequestResults(
  rows: readonly RequestShiftChangeRow[],
  viewer: Pick<ShiftRequestResultsViewer, "employeeId" | "hiddenEmployeeIds">,
): PendingResult[] {
  const hidden = new Set(viewer.hiddenEmployeeIds ?? []);
  const pending: PendingResult[] = [];
  for (const { row, change } of newestPerShift(rows)) {
    const request = one(change.shift_requests);
    if (row.request_role !== "taken" || !request || request.type === "calloff") continue;
    if (hidden.has(row.emp_id)) continue;
    if (viewer.employeeId && row.emp_id !== viewer.employeeId) continue;

    const fromOpenShift =
      request.type === "pickup" &&
      (request.parent_request_id != null || request.target_emp_id == null);
    const otherId = fromOpenShift
      ? null
      : row.emp_id === request.requester_emp_id
        ? request.target_emp_id
        : request.requester_emp_id;
    pending.push({
      result: {
        shiftKey: row.shift_key,
        employeeId: row.emp_id,
        date: row.date,
        requestType: request.type,
        fromOpenShift,
        approvedAt: change.approved_at,
      },
      otherEmployeeId: otherId && !hidden.has(otherId) ? otherId : null,
      approvedBy: change.approved_by,
    });
  }
  return pending.sort(
    (left, right) =>
      left.result.date.localeCompare(right.result.date) ||
      left.result.employeeId.localeCompare(right.result.employeeId),
  );
}

function fullName(row: { first_name: string | null; last_name: string | null }): string | null {
  return [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || null;
}

async function namesById(
  serviceClient: SupabaseClient,
  orgId: string,
  employeeIds: string[],
  profileIds: string[],
) {
  const [employees, profiles] = await Promise.all([
    employeeIds.length > 0
      ? orgDb(serviceClient, orgId).query("employees", (rows) =>
          rows.select("id, first_name, last_name").in("id", employeeIds),
        )
      : Promise.resolve({ data: [], error: null }),
    profileIds.length > 0
      ? serviceClient.from("profiles").select("id, first_name, last_name").in("id", profileIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (employees.error) throw employees.error;
  if (profiles.error) throw profiles.error;
  const toMap = (data: unknown) =>
    new Map(
      ((data ?? []) as { id: string; first_name: string | null; last_name: string | null }[]).map(
        (row) => [row.id, fullName(row)] as const,
      ),
    );
  return { employees: toMap(employees.data), profiles: toMap(profiles.data) };
}

/** How each shift on these days came to its person through an approved request. */
export async function fetchShiftRequestResults(
  serviceClient: SupabaseClient,
  viewer: ShiftRequestResultsViewer,
  range: { startDate: string; endDate: string },
): Promise<ShiftRequestResult[]> {
  let query = orgDb(serviceClient, viewer.orgId)
    .query("schedule_shift_changes", (rows) =>
      rows.select(
        "shift_key, emp_id, date, request_role, request_change_id, request_change:shift_request_changes!schedule_shift_changes_request_change_id_fkey(approved_at, approved_by, shift_requests!shift_request_changes_shift_request_id_fkey(type, requester_emp_id, target_emp_id, parent_request_id))",
      ),
    )
    .eq("item", "shift")
    .not("request_change_id", "is", null)
    .not("shift_key", "is", null)
    .gte("date", range.startDate)
    .lte("date", range.endDate);
  // A shift that left its holder leaves a "given" row on their own day, so
  // the viewer's own rows are enough to tell which shifts they still hold.
  if (viewer.employeeId) query = query.eq("emp_id", viewer.employeeId);
  const { data, error } = await query;
  if (error) throw error;

  const pending = selectShiftRequestResults((data ?? []) as RequestShiftChangeRow[], viewer);
  if (pending.length === 0) return [];

  const otherIds = [...new Set(pending.flatMap((item) => item.otherEmployeeId ?? []))];
  const approverIds = viewer.showApprover
    ? [...new Set(pending.flatMap((item) => item.approvedBy ?? []))]
    : [];
  const names = await namesById(serviceClient, viewer.orgId, otherIds, approverIds);

  return pending.map((item) => ({
    ...item.result,
    otherEmployeeName: item.otherEmployeeId
      ? (names.employees.get(item.otherEmployeeId) ?? null)
      : null,
    approvedByName:
      viewer.showApprover && item.approvedBy ? (names.profiles.get(item.approvedBy) ?? null) : null,
  }));
}
