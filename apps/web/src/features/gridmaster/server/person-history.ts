import { readDeletedAccount } from "./deleted-accounts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { enrichAuditRows, type AuditRow, type EnrichedAuditEntry } from "@/lib/audit/enrich";
import { isHashKey } from "@/lib/audit/full-record";
import {
  buildEmployeeActivityRows,
  EMPLOYEE_AUDIT_ROW_LIMIT,
  EMPLOYEE_ROLE_CHANGE_ROW_LIMIT,
  fetchEmployeeAuditRows,
  fetchEmployeeRoleChanges,
  type EmployeeActivitySubject,
  type EmployeeInvitationRow,
} from "@/lib/audit/employee-activity";
import { readPlatformLead } from "@/lib/platform-team";

/** Rows read per source; a source that returns this many may have more. */
export const HISTORY_SOURCE_CAP = 500;
const EMPLOYEE_SUBJECT_COLUMNS =
  "id, org_id, user_id, created_at, created_by, organizations!inner(workspace_kind)";

type EmployeeSubjectRow = EmployeeActivitySubject & {
  organizations?: { workspace_kind: string } | null;
};

/** A Test Sandbox's staff are clones, not people, as the person record says (F-93). */
function realSubjects(rows: EmployeeSubjectRow[]): EmployeeActivitySubject[] {
  return rows
    .filter((row) => row.organizations?.workspace_kind === "real")
    .map(({ organizations: _organizations, ...subject }) => subject);
}

const AUDIT_COLUMNS =
  "id, org_id, actor_id, actor_email, action, resource_type, resource_id, details, ip_address, user_agent, impersonation_session_id, created_at, by_dubgrid";

/** The session row says everything these do, so they are dropped for the person it targets. */
const IMPERSONATION_EVENT_ACTIONS = new Set(["impersonation.started", "impersonation.ended"]);

type Row = Record<string, unknown>;

export interface AccountHistoryRows {
  rows: AuditRow[];
  truncated: boolean;
}

function rowsOrThrow(result: { data: unknown; error: unknown }): Row[] {
  if (result.error) throw result.error;
  return (result.data ?? []) as Row[];
}

function minutesBetween(from: string, to: string | null): number | null {
  if (!to) return null;
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
}

function impersonationRow(session: Row, userId: string): AuditRow {
  const startedAt = session.created_at as string;
  const endedAt = (session.ended_at as string | null) ?? null;
  return {
    id: `impersonation-${session.session_id as string}`,
    org_id: (session.target_org_id as string | null) ?? null,
    actor_id: (session.gridmaster_id as string | null) ?? null,
    by_dubgrid: true,
    action: "impersonation.session",
    resource_type: "user",
    resource_id: userId,
    details: {
      targetUserId: userId,
      justification: (session.justification as string | null) ?? null,
      startedAt,
      endedAt,
      expiresAt: (session.expires_at as string | null) ?? null,
      endReason: (session.end_reason as string | null) ?? null,
      durationMinutes: minutesBetween(startedAt, endedAt),
    },
    ip_address: session.ip_address ?? null,
    user_agent: session.user_agent ?? null,
    impersonation_session_id: session.session_id,
    created_at: startedAt,
  };
}

function editorEndRow(termination: Row, userId: string): AuditRow {
  return {
    id: `editor-end-${termination.id as string}`,
    org_id: (termination.org_id as string | null) ?? null,
    actor_id: null,
    action: "schedule.editor_session_ended",
    resource_type: "user",
    resource_id: userId,
    details: { targetUserId: userId },
    created_at: termination.ended_at as string,
  };
}

/**
 * Everything recorded against one account rather than one staff record: what
 * they did anywhere, what was done to their account (with or without an
 * organization), impersonations of them, and editor sessions ended on them.
 */
export async function loadAccountHistoryRows(
  client: SupabaseClient,
  userId: string,
): Promise<AccountHistoryRows> {
  const [auditResult, sessionResult, editorResult] = await Promise.all([
    client
      .from("audit_log_full")
      .select(AUDIT_COLUMNS)
      .or(
        `actor_id.eq.${userId},and(resource_type.eq.user,resource_id.eq.${userId}),details->>targetUserId.eq.${userId}`,
      )
      .order("created_at", { ascending: false })
      .limit(HISTORY_SOURCE_CAP),
    client
      .from("impersonation_sessions")
      .select(
        "session_id, gridmaster_id, target_user_id, target_org_id, justification, ip_address, user_agent, expires_at, created_at, ended_at, end_reason",
      )
      .eq("target_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(HISTORY_SOURCE_CAP),
    client
      .from("schedule_editor_session_terminations")
      .select("id, org_id, user_id, ended_at")
      .eq("user_id", userId)
      .order("ended_at", { ascending: false })
      .limit(HISTORY_SOURCE_CAP),
  ]);

  const auditRows = rowsOrThrow(auditResult);
  const sessions = rowsOrThrow(sessionResult);
  const editorEnds = rowsOrThrow(editorResult);

  const rows: AuditRow[] = [
    ...auditRows.filter(
      (row) => !(IMPERSONATION_EVENT_ACTIONS.has(row.action as string) && row.actor_id !== userId),
    ),
    ...sessions.map((session) => impersonationRow(session, userId)),
    ...editorEnds.map((termination) => editorEndRow(termination, userId)),
  ];

  return {
    rows,
    truncated: [auditRows, sessions, editorEnds].some(
      (source) => source.length >= HISTORY_SOURCE_CAP,
    ),
  };
}

/** Everything the People page's Activity tab reads for one staff record, every action included. */
async function loadStaffHistoryRows(
  client: SupabaseClient,
  employee: EmployeeActivitySubject,
): Promise<AccountHistoryRows> {
  const invitationResult = await client
    .from("invitations")
    .select(
      "id, org_id, invited_by, email, role_to_assign, expires_at, accepted_at, revoked_at, created_at",
    )
    .eq("org_id", employee.org_id)
    .eq("employee_id", employee.id);
  const invitations = rowsOrThrow(invitationResult) as unknown as EmployeeInvitationRow[];
  const [auditRows, roleChanges] = await Promise.all([
    fetchEmployeeAuditRows(
      client,
      employee.org_id,
      employee,
      invitations.map((invitation) => invitation.id),
      { actions: null },
    ),
    fetchEmployeeRoleChanges(client, employee.org_id, employee.user_id),
  ]);
  return {
    rows: buildEmployeeActivityRows({ employee, auditRows, roleChanges, invitations }),
    truncated:
      auditRows.length >= EMPLOYEE_AUDIT_ROW_LIMIT ||
      roleChanges.length >= EMPLOYEE_ROLE_CHANGE_ROW_LIMIT,
  };
}

/** Hashes tie security events together for the server and tell a reader nothing (F-85, F-105). */
function withoutHashKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutHashKeys);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !isHashKey(key))
      .map(([key, entry]) => [key, withoutHashKeys(entry)]),
  );
}

function withoutHashes(row: AuditRow): AuditRow {
  if (!row.details || typeof row.details !== "object") return row;
  return { ...row, details: withoutHashKeys(row.details) as AuditRow["details"] };
}

export type PersonHistoryTarget =
  { kind: "user"; userId: string } | { kind: "staff"; employeeId: string };

export interface PersonHistory {
  entries: EnrichedAuditEntry<string>[];
  truncated: boolean;
}

/**
 * The person's whole history for the Gridmaster: every staff record's
 * organization activity and, with an account, everything recorded against the
 * account. Newest first, one entry per event. Null when there is no such person.
 */
export async function loadPersonHistory(
  client: SupabaseClient,
  target: PersonHistoryTarget,
): Promise<PersonHistory | null> {
  let userId: string | null;
  let employees: EmployeeActivitySubject[];
  if (target.kind === "user") {
    // Stored ids are lowercase, and the impersonation filter below compares
    // them as text, so an uppercase id from the URL must not reach it (F-105).
    const accountId = target.userId.toLowerCase();
    const [profileResult, employeeResult, lead] = await Promise.all([
      client.from("profiles").select("id").eq("id", accountId).maybeSingle(),
      client.from("employees").select(EMPLOYEE_SUBJECT_COLUMNS).eq("user_id", accountId),
      readPlatformLead(client, accountId),
    ]);
    if (profileResult.error) throw profileResult.error;
    employees = realSubjects(rowsOrThrow(employeeResult) as unknown as EmployeeSubjectRow[]);
    if (!profileResult.data && employees.length === 0) {
      const deleted = await readDeletedAccount(client, accountId);
      if (!deleted) return null;
      const employeeIds = deleted.organizations.flatMap(({ employeeId }) => employeeId ?? []);
      if (employeeIds.length > 0) {
        const kept = await client
          .from("employees")
          .select(EMPLOYEE_SUBJECT_COLUMNS)
          .in("id", employeeIds);
        employees = realSubjects(rowsOrThrow(kept) as unknown as EmployeeSubjectRow[]);
      }
    }
    // A Gridmaster's own account is not a person page target (43b).
    if (lead) return null;
    userId = accountId;
  } else {
    const { data, error } = await client
      .from("employees")
      .select(EMPLOYEE_SUBJECT_COLUMNS)
      .eq("id", target.employeeId)
      .maybeSingle();
    if (error) throw error;
    employees = realSubjects(data ? [data as unknown as EmployeeSubjectRow] : []);
    if (employees.length === 0) return null;
    userId = employees[0].user_id;
    if (userId && (await readPlatformLead(client, userId))) return null;
  }

  const sources = await Promise.all([
    ...employees.map((employee) => loadStaffHistoryRows(client, employee)),
    ...(userId ? [loadAccountHistoryRows(client, userId)] : []),
  ]);

  const byId = new Map<string, AuditRow>();
  for (const row of sources.flatMap((source) => source.rows)) {
    // Each session row says what these do, and the staff source matches them
    // too, through the target organization (F-87).
    if (IMPERSONATION_EVENT_ACTIONS.has(row.action as string) && row.actor_id !== userId) continue;
    const id = String(row.id);
    if (!byId.has(id)) byId.set(id, { ...withoutHashes(row), id });
  }
  const rows = [...byId.values()].sort((a, b) =>
    String(b.created_at).localeCompare(String(a.created_at)),
  );

  return {
    entries: await enrichAuditRows<string>(client, rows, { includeOrigin: true }),
    truncated: sources.some((source) => source.truncated),
  };
}
