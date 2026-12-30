import { fetchAccountNames } from "@/lib/db/deleted-accounts";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DepartedShift, ShiftRequestResult } from "@dubgrid/contracts";
import {
  isAutoApprovalNote,
  type ShiftRequestApproval,
  type ShiftRequestEventKind,
} from "@dubgrid/domain";
import { orgDb } from "@/lib/db/org-db";

export interface ShiftRequestResultsViewer {
  orgId: string;
  /** Only this person's shifts; null reads everyone's. */
  employeeId: string | null;
  /** Settings > Display's publisher switch, as it applies to this viewer (item 46f). */
  showApprover: boolean;
  /** People this viewer must not be shown (internal accounts). */
  hiddenEmployeeIds?: readonly string[];
  /** The reader's own account, so their approvals read "by you". */
  viewerUserId?: string | null;
}

interface EmbeddedPerson {
  user_id: string | null;
}

interface EmbeddedRequest {
  type: "pickup" | "swap" | "calloff";
  requester_emp_id: string;
  target_emp_id: string | null;
  parent_request_id: string | null;
  admin_note?: string | null;
  requester?: EmbeddedPerson | EmbeddedPerson[] | null;
}

interface EmbeddedRequestChange {
  approved_at: string;
  approved_by: string | null;
  shift_requests: EmbeddedRequest | EmbeddedRequest[] | null;
}

interface RequestShiftItem {
  shiftId?: number | null;
  jobId?: number | null;
  start?: string | null;
  end?: string | null;
}

export interface RequestShiftChangeRow {
  shift_key: string;
  emp_id: string;
  date: string;
  request_role: "given" | "taken" | "called_off" | null;
  from_item?: RequestShiftItem | null;
  request_change_id: number;
  request_change: EmbeddedRequestChange | EmbeddedRequestChange[] | null;
}

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

/**
 * An approver who was party to the request settled it on asking
 * (`auto_approve_shift_request`), so it reads as automatic; otherwise the
 * reader's own approval reads "by you". Whoever called a shift off isn't party
 * to a claim on it, and someone asked may approve by hand what they accepted
 * before they could approve requests, so only the database's note tells.
 */
export function approvalOf(
  approvedBy: string | null,
  request: EmbeddedRequest,
  viewerUserId: string | null | undefined,
): ShiftRequestApproval | null {
  // Nobody approved it: the organization doesn't require approval (179).
  if (!approvedBy) return "automatic";
  if (isAutoApprovalNote(request.admin_note)) return "automatic";
  if (request.parent_request_id == null && one(request.requester)?.user_id === approvedBy) {
    return "automatic";
  }
  return viewerUserId && approvedBy === viewerUserId ? "you" : null;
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
  result: Omit<ShiftRequestResult, "otherEmployeeName" | "approvedByName" | "approval">;
  approval: ShiftRequestApproval | null;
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
  viewer: Pick<ShiftRequestResultsViewer, "employeeId" | "hiddenEmployeeIds" | "viewerUserId">,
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
      approval: approvalOf(change.approved_by, request, viewer.viewerUserId),
    });
  }
  return pending.sort(
    (left, right) =>
      left.result.date.localeCompare(right.result.date) ||
      left.result.employeeId.localeCompare(right.result.employeeId),
  );
}

interface PendingDeparted {
  departed: Omit<DepartedShift, "otherEmployeeName" | "approvedByName" | "approval">;
  requestChangeId: number;
  approvedBy: string | null;
  approval: ShiftRequestApproval | null;
}

/**
 * Each shift that left its person through a pickup they gave or a call-off,
 * and hasn't come back to them since: the newest approval to touch the
 * shift on their own day decides.
 */
export function selectDepartedShifts(
  rows: readonly RequestShiftChangeRow[],
  viewer: Pick<ShiftRequestResultsViewer, "employeeId" | "hiddenEmployeeIds" | "viewerUserId">,
): PendingDeparted[] {
  const hidden = new Set(viewer.hiddenEmployeeIds ?? []);
  const newest = new Map<string, { row: RequestShiftChangeRow; change: EmbeddedRequestChange }>();
  for (const row of rows) {
    const change = one(row.request_change);
    if (!change) continue;
    const key = `${row.emp_id}_${row.shift_key}`;
    const current = newest.get(key);
    const order = current
      ? change.approved_at.localeCompare(current.change.approved_at) ||
        row.request_change_id - current.row.request_change_id
      : 1;
    if (order > 0) newest.set(key, { row, change });
  }
  const pending: PendingDeparted[] = [];
  for (const { row, change } of newest.values()) {
    const request = one(change.shift_requests);
    if (!request || hidden.has(row.emp_id)) continue;
    if (viewer.employeeId && row.emp_id !== viewer.employeeId) continue;
    const role =
      row.request_role === "called_off"
        ? "called_off"
        : row.request_role === "given" && request.type === "pickup"
          ? "given"
          : null;
    if (!role) continue;
    const from = row.from_item ?? {};
    pending.push({
      departed: {
        shiftKey: row.shift_key,
        employeeId: row.emp_id,
        date: row.date,
        role,
        approvedAt: change.approved_at,
        shift: {
          shiftId: from.shiftId ?? null,
          jobId: from.jobId ?? null,
          start: from.start ?? null,
          end: from.end ?? null,
        },
      },
      requestChangeId: row.request_change_id,
      approvedBy: change.approved_by,
      approval: approvalOf(change.approved_by, request, viewer.viewerUserId),
    });
  }
  return pending.sort(
    (left, right) =>
      left.departed.date.localeCompare(right.departed.date) ||
      left.departed.employeeId.localeCompare(right.departed.employeeId),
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
  /** The reader's own account: their name among the employees reads "you". */
  viewerUserId: string | null = null,
) {
  const [employees, profiles] = await Promise.all([
    employeeIds.length > 0
      ? orgDb(serviceClient, orgId).query("employees", (rows) =>
          rows.select("id, user_id, first_name, last_name").in("id", employeeIds),
        )
      : Promise.resolve({ data: [], error: null }),
    profileIds.length > 0 ? fetchAccountNames(serviceClient, profileIds) : Promise.resolve([]),
  ]);
  if (employees.error) throw employees.error;
  const toMap = (data: unknown) =>
    new Map(
      (
        (data ?? []) as {
          id: string;
          user_id?: string | null;
          first_name: string | null;
          last_name: string | null;
        }[]
      ).map(
        (row) =>
          [
            row.id,
            viewerUserId != null && row.user_id === viewerUserId ? "you" : fullName(row),
          ] as const,
      ),
    );
  return { employees: toMap(employees.data), profiles: toMap(profiles) };
}

/**
 * Who decided each request, by profile id, for a reader allowed to see it
 * (Settings > Display's publisher setting). The ids come from the
 * organization's own request rows. The reader's own decisions read "you".
 */
export interface ShiftRequestEventRow {
  kind: ShiftRequestEventKind;
  at: string;
  by: "requester" | "target" | "manager" | null;
  actorUserId: string | null;
  /** The teammate the request named at that step. */
  teammate: { empId: string; name: string | null } | null;
}

interface EmbeddedEventRequest {
  parent_request_id: string | null;
  admin_note: string | null;
}

/**
 * Whose part a step was. The database credits "the requester" with what
 * whoever called a shift off did to the open shift it left, but they decide
 * there as a manager. An approval it made by itself is nobody's.
 */
function eventActor(
  kind: ShiftRequestEventKind,
  role: ShiftRequestEventRow["by"],
  request: EmbeddedEventRequest | null,
): ShiftRequestEventRow["by"] {
  const automatic = kind === "approved" && isAutoApprovalNote(request?.admin_note);
  if (request?.parent_request_id != null && role === "requester") {
    return automatic ? null : "manager";
  }
  return automatic && role === "manager" ? null : role;
}

/** Each request's recorded steps (migration 175), oldest first. */
export async function fetchShiftRequestEvents(
  serviceClient: SupabaseClient,
  orgId: string,
  requestIds: readonly string[],
): Promise<Map<string, ShiftRequestEventRow[]>> {
  const events = new Map<string, ShiftRequestEventRow[]>();
  if (requestIds.length === 0) return events;
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("shift_request_events", (rows) =>
      rows.select(
        "shift_request_id, kind, actor_role, actor_user_id, target_emp_id, at, shift_requests!inner(parent_request_id, admin_note)",
      ),
    )
    .in("shift_request_id", [...requestIds])
    .order("at")
    .order("id");
  if (error) throw error;
  const rows = (data ?? []) as {
    shift_request_id: string;
    kind: ShiftRequestEventKind;
    actor_role: ShiftRequestEventRow["by"];
    actor_user_id: string | null;
    target_emp_id: string | null;
    at: string;
    shift_requests?: EmbeddedEventRequest | EmbeddedEventRequest[] | null;
  }[];
  const teammates = [...new Set(rows.flatMap((row) => row.target_emp_id ?? []))];
  const names = (await namesById(serviceClient, orgId, teammates, [])).employees;
  for (const row of rows) {
    const list = events.get(row.shift_request_id) ?? [];
    list.push({
      kind: row.kind,
      at: row.at,
      by: eventActor(row.kind, row.actor_role, one(row.shift_requests)),
      actorUserId: row.actor_user_id,
      teammate: row.target_emp_id
        ? { empId: row.target_emp_id, name: names.get(row.target_emp_id) ?? null }
        : null,
    });
    events.set(row.shift_request_id, list);
  }
  return events;
}

export async function fetchRequestDeciderNames(
  serviceClient: SupabaseClient,
  orgId: string,
  adminUserIds: readonly (string | null | undefined)[],
  showApprover: boolean,
  viewerUserId: string | null = null,
): Promise<Map<string, string | null>> {
  const ids = [...new Set(adminUserIds.filter((id): id is string => Boolean(id)))];
  if (!showApprover || ids.length === 0) return new Map();
  const others = ids.filter((id) => id !== viewerUserId);
  const names =
    others.length > 0
      ? (await namesById(serviceClient, orgId, [], others)).profiles
      : new Map<string, string | null>();
  if (viewerUserId && ids.includes(viewerUserId)) names.set(viewerUserId, "you");
  return names;
}

async function loadRequestShiftRows(
  serviceClient: SupabaseClient,
  viewer: ShiftRequestResultsViewer,
  range: { startDate: string; endDate: string },
): Promise<RequestShiftChangeRow[]> {
  let query = orgDb(serviceClient, viewer.orgId)
    .query("schedule_shift_changes", (rows) =>
      rows.select(
        "shift_key, emp_id, date, request_role, request_change_id, from_item, request_change:shift_request_changes!schedule_shift_changes_request_change_id_fkey(approved_at, approved_by, shift_requests!shift_request_changes_shift_request_id_fkey(type, requester_emp_id, target_emp_id, parent_request_id, admin_note, requester:employees!shift_requests_requester_emp_id_fkey(user_id)))",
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
  return (data ?? []) as RequestShiftChangeRow[];
}

/** How each shift on these days came to its person through an approved request. */
export async function fetchShiftRequestResults(
  serviceClient: SupabaseClient,
  viewer: ShiftRequestResultsViewer,
  range: { startDate: string; endDate: string },
): Promise<ShiftRequestResult[]> {
  const rows = await loadRequestShiftRows(serviceClient, viewer, range);
  return resultsFromRows(serviceClient, viewer, rows);
}

async function resultsFromRows(
  serviceClient: SupabaseClient,
  viewer: ShiftRequestResultsViewer,
  rows: readonly RequestShiftChangeRow[],
): Promise<ShiftRequestResult[]> {
  const pending = selectShiftRequestResults(rows, viewer);
  if (pending.length === 0) return [];

  const otherIds = [...new Set(pending.flatMap((item) => item.otherEmployeeId ?? []))];
  const approverIds = viewer.showApprover
    ? [...new Set(pending.flatMap((item) => item.approvedBy ?? []))]
    : [];
  const names = await namesById(
    serviceClient,
    viewer.orgId,
    otherIds,
    approverIds,
    viewer.viewerUserId ?? null,
  );

  return pending.map((item) => ({
    ...item.result,
    otherEmployeeName: item.otherEmployeeId
      ? (names.employees.get(item.otherEmployeeId) ?? null)
      : null,
    approvedByName:
      viewer.showApprover && item.approvedBy ? (names.profiles.get(item.approvedBy) ?? null) : null,
    approval: item.approval,
  }));
}

/** Who took each given-away shift: the "taken" side of the same approval. */
async function takersByApproval(
  serviceClient: SupabaseClient,
  orgId: string,
  given: readonly PendingDeparted[],
): Promise<Map<string, string>> {
  if (given.length === 0) return new Map();
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("schedule_shift_changes", (rows) => rows.select("emp_id, shift_key, request_change_id"))
    .eq("request_role", "taken")
    .in("request_change_id", [...new Set(given.map((item) => item.requestChangeId))]);
  if (error) throw error;
  return new Map(
    ((data ?? []) as { emp_id: string; shift_key: string; request_change_id: number }[]).map(
      (row) => [`${row.request_change_id}_${row.shift_key}`, row.emp_id] as const,
    ),
  );
}

/**
 * The Schedule's request stories: how each shift came to its person, and the
 * shifts that left someone, given away or called off.
 */
export async function fetchShiftRequestStories(
  serviceClient: SupabaseClient,
  viewer: ShiftRequestResultsViewer,
  range: { startDate: string; endDate: string },
): Promise<{ results: ShiftRequestResult[]; departed: DepartedShift[] }> {
  const rows = await loadRequestShiftRows(serviceClient, viewer, range);
  const [results, pending] = await Promise.all([
    resultsFromRows(serviceClient, viewer, rows),
    Promise.resolve(selectDepartedShifts(rows, viewer)),
  ]);
  if (pending.length === 0) return { results, departed: [] };

  const hidden = new Set(viewer.hiddenEmployeeIds ?? []);
  const given = pending.filter((item) => item.departed.role === "given");
  const takers = await takersByApproval(serviceClient, viewer.orgId, given);
  const takerOf = (item: PendingDeparted) => {
    const id = takers.get(`${item.requestChangeId}_${item.departed.shiftKey}`) ?? null;
    return id && !hidden.has(id) ? id : null;
  };
  const approverIds = viewer.showApprover
    ? [...new Set(pending.flatMap((item) => item.approvedBy ?? []))]
    : [];
  const names = await namesById(
    serviceClient,
    viewer.orgId,
    [...new Set(given.flatMap((item) => takerOf(item) ?? []))],
    approverIds,
    viewer.viewerUserId ?? null,
  );
  const departed = pending.map((item) => {
    const taker = takerOf(item);
    return {
      ...item.departed,
      otherEmployeeName: taker ? (names.employees.get(taker) ?? null) : null,
      approvedByName:
        viewer.showApprover && item.approvedBy
          ? (names.profiles.get(item.approvedBy) ?? null)
          : null,
      approval: item.approval,
    };
  });
  return { results, departed };
}
