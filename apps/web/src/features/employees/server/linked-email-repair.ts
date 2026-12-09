import { orgDb } from "@/lib/db/org-db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/db/shared";
import logger from "@/lib/logger";
import { dispatchNotificationEvent } from "@/features/notifications/server";
import { escapeLikePattern } from "@/features/employees/server/contact-conflicts";

const AUTH_PAGE_SIZE = 1000;
const UNIQUE_VIOLATION = "23505";

interface LinkedRow {
  id: string;
  org_id: string;
  user_id: string;
  email: string | null;
  version: number;
  organization: { workspace_kind: string; archived_at: string | null } | null;
}

interface MismatchedRow extends LinkedRow {
  signInEmail: string;
  /** What the record held when the run read it; `email` follows each move. */
  originalEmail: string | null;
}

type RepairOutcome = "repaired" | "clash" | "skipped";

export interface LinkedEmailRepairResult {
  repaired: number;
  blocked: number;
}

function comparable(email: string | null): string {
  return (email ?? "").trim().toLowerCase();
}

/** auth.users isn't exposed through PostgREST, so sign-ins come from the admin API. */
async function loadSignInEmails(db: SupabaseClient): Promise<Map<string, string>> {
  const emails = new Map<string, string>();
  for (let page = 1; ; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: AUTH_PAGE_SIZE });
    if (error) throw error;
    for (const user of data.users) {
      const email = user.email?.trim();
      if (email) emails.set(user.id, email);
    }
    if (data.users.length < AUTH_PAGE_SIZE) return emails;
  }
}

/**
 * Records are read before sign-ins, so every sign-in is at least as new as the
 * record it's compared with; a sign-in read first could be older than a move
 * trigger 022 makes in between.
 */
async function loadMismatchedRows(db: SupabaseClient): Promise<MismatchedRow[]> {
  const rows = await fetchAllRows<LinkedRow>((from, to) =>
    db
      .from("employees")
      .select(
        "id, org_id, user_id, email, version, organization:organizations(workspace_kind, archived_at)",
      )
      .not("user_id", "is", null)
      .is("archived_at", null)
      .order("id")
      .range(from, to)
      .then((result) => ({
        data: result.data as unknown as LinkedRow[] | null,
        error: result.error,
      })),
  );
  const signInEmails = await loadSignInEmails(db);

  const mismatched: MismatchedRow[] = [];
  for (const row of rows) {
    const signInEmail = signInEmails.get(row.user_id);
    if (!signInEmail || comparable(signInEmail) === comparable(row.email)) continue;
    if (row.organization?.workspace_kind !== "real" || row.organization.archived_at) continue;
    mismatched.push({ ...row, signInEmail, originalEmail: row.email });
  }
  return mismatched;
}

/**
 * Writes `email` only while the record still holds what the run last saw, so a
 * newer move by trigger 022 (which leaves `version` alone) is never undone.
 */
async function setEmail(db: SupabaseClient, row: MismatchedRow, email: string) {
  const result = await orgDb(db, row.org_id)
    .query("employees", (rows) => rows.update({ email, version: row.version + 1 }))
    .eq("id", row.id)
    .eq("version", row.version)
    .eq("email", row.email ?? "")
    .is("archived_at", null)
    .select("id")
    .maybeSingle();
  if (result.data && !result.error) {
    row.email = email;
    row.version += 1;
  }
  return result;
}

async function repairRow(db: SupabaseClient, row: MismatchedRow): Promise<RepairOutcome> {
  const { data, error } = await setEmail(db, row, row.signInEmail);
  if (error?.code === UNIQUE_VIOLATION) return "clash";
  if (error) {
    logger.error({ error, empId: row.id }, "linked-email-repair: update failed");
    return "skipped";
  }
  if (!data) return "skipped";

  const { error: auditError } = await db.from("audit_log").insert({
    org_id: row.org_id,
    actor_id: null,
    actor_email: null,
    action: "employee.email_synced",
    resource_type: "employee",
    resource_id: row.id,
    details: { previousEmail: row.originalEmail, email: row.signInEmail, changedFields: ["email"] },
  });
  if (auditError) {
    logger.error({ error: auditError, empId: row.id }, "linked-email-repair: audit write failed");
  }
  return "repaired";
}

async function clashAlreadyReported(db: SupabaseClient, row: MismatchedRow): Promise<boolean> {
  const { data, error } = await db
    .from("audit_log")
    .select("id")
    .eq("org_id", row.org_id)
    .eq("action", "employee.email_sync_blocked")
    .eq("resource_id", row.id)
    .eq("details->>email", row.signInEmail)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

async function findAddressHolder(db: SupabaseClient, row: MismatchedRow): Promise<string | null> {
  const { data, error } = await orgDb(db, row.org_id)
    .query("employees", (rows) => rows.select("id"))
    .ilike("email", escapeLikePattern(comparable(row.signInEmail)))
    .is("archived_at", null)
    .neq("id", row.id)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data?.id as string | undefined) ?? null;
}

/** The audit row goes in only after the alert, so a failed alert is tried again tomorrow. */
async function reportClash(db: SupabaseClient, row: MismatchedRow): Promise<void> {
  if (await clashAlreadyReported(db, row)) return;

  const holderEmpId = await findAddressHolder(db, row);
  const dispatched = await dispatchNotificationEvent("linked-email-repair-cron", {
    action: "employee_email_blocked",
    orgId: row.org_id,
    empId: row.id,
    signInEmail: row.signInEmail,
    holderEmpId,
  });
  if (!dispatched.success) return;

  const { error } = await db.from("audit_log").insert({
    org_id: row.org_id,
    actor_id: null,
    actor_email: null,
    action: "employee.email_sync_blocked",
    resource_type: "employee",
    resource_id: row.id,
    details: { email: row.signInEmail, holderEmpId },
  });
  if (error) logger.error({ error, empId: row.id }, "linked-email-repair: audit write failed");
}

function addressKey(orgId: string, email: string | null): string {
  return `${orgId}\n${comparable(email)}`;
}

/** Which of these records currently holds each address, by organization. */
function holdersOf(rows: MismatchedRow[]): Map<string, MismatchedRow> {
  const holders = new Map<string, MismatchedRow>();
  for (const row of rows) {
    if (comparable(row.email)) holders.set(addressKey(row.org_id, row.email), row);
  }
  return holders;
}

/**
 * A record in a ring of records each holding the next one's address, such as
 * two people who swapped. Following holders that leave the set ends the walk:
 * that chain waits for the record outside it.
 */
function findCycleMember(clashes: MismatchedRow[]): MismatchedRow | null {
  const holders = holdersOf(clashes);
  for (const start of clashes) {
    const path = new Set<MismatchedRow>();
    let current: MismatchedRow | undefined = start;
    while (current && !path.has(current)) {
      path.add(current);
      current = holders.get(addressKey(current.org_id, current.signInEmail));
    }
    if (current) return current;
  }
  return null;
}

/**
 * Moving one record of a ring onto an address nobody holds frees the ring. It
 * can't be blank: trigger 023 refills a linked record's blank email from its
 * sign-in. `.invalid` never delivers and can't be anyone's sign-in, and the id
 * keeps it unique; if the run stops here, the next run moves the record on.
 */
function parkingAddress(row: MismatchedRow): string {
  return `moving-${row.id}@dubgrid.invalid`;
}

async function parkEmail(db: SupabaseClient, row: MismatchedRow): Promise<boolean> {
  const { data, error } = await setEmail(db, row, parkingAddress(row));
  if (error) logger.error({ error, empId: row.id }, "linked-email-repair: parking failed");
  return Boolean(data) && !error;
}

async function repairPass(
  db: SupabaseClient,
  rows: MismatchedRow[],
): Promise<{ repaired: number; clashes: MismatchedRow[] }> {
  let repaired = 0;
  const clashes: MismatchedRow[] = [];
  for (const row of rows) {
    const outcome = await repairRow(db, row);
    if (outcome === "repaired") repaired += 1;
    if (outcome === "clash") clashes.push(row);
  }
  return { repaired, clashes };
}

/**
 * A confirmed sign-in change reaches every linked staff record through the
 * auth trigger (022), except a record whose organization already has another
 * staff record on that address: the trigger leaves that one behind with only a
 * database warning. This finds those rows and moves each one the moment it
 * can: a pass that frees an address lets the next pass use it, and a ring of
 * records holding each other's addresses is broken by parking one of them.
 * Super Admins hear once about a record held up by one this run isn't moving;
 * that record is theirs to change, so this never touches it.
 */
export async function repairLinkedEmails(db: SupabaseClient): Promise<LinkedEmailRepairResult> {
  let pending = await loadMismatchedRows(db);
  let repaired = 0;

  // Each round moves or parks at least one record, and none is parked twice.
  const maxRounds = pending.length * 2 + 1;
  for (let round = 0; round < maxRounds && pending.length > 0; round += 1) {
    const pass = await repairPass(db, pending);
    repaired += pass.repaired;
    pending = pass.clashes;
    if (pass.repaired > 0) continue;
    const ringMember = findCycleMember(pending);
    if (!ringMember || !(await parkEmail(db, ringMember))) break;
  }

  const holders = holdersOf(pending);
  for (const row of pending) {
    if (holders.has(addressKey(row.org_id, row.signInEmail))) continue;
    try {
      await reportClash(db, row);
    } catch (error) {
      logger.error({ error, empId: row.id }, "linked-email-repair: reporting a clash failed");
    }
  }

  return { repaired, blocked: pending.length };
}
