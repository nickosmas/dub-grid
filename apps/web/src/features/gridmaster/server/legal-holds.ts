import "server-only";

import { canManageTeamMember, type PlatformAccess } from "@dubgrid/authz";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAccountNames } from "@/lib/db/deleted-accounts";
import { fetchAllRows } from "@/lib/db/shared";
import { readTeamAccess } from "@/lib/platform-team";
import type { HoldSubject, LegalHold } from "../legal-holds";

const COLUMNS = "id, user_id, org_id, reason, started_at, started_by, ended_at, ended_by";

type Row = Record<string, unknown>;
type Caller = { id: string; access: PlatformAccess };

const text = (value: unknown) => (value as string | null) ?? null;

async function named(db: SupabaseClient, rows: Row[]): Promise<LegalHold[]> {
  const ids = (columns: string[]) =>
    [...new Set(rows.flatMap((row) => columns.map((column) => text(row[column]))))].filter(
      (id): id is string => id !== null,
    );
  const orgIds = ids(["org_id"]);
  const [accounts, organizations] = await Promise.all([
    fetchAccountNames(db, ids(["user_id", "started_by", "ended_by"])),
    orgIds.length > 0
      ? db.from("organizations").select("id, name").in("id", orgIds)
      : { data: [], error: null },
  ]);
  if (organizations.error) throw organizations.error;
  const names = new Map<string, string>([
    ...accounts.map(
      (row) => [row.id, [row.first_name, row.last_name].filter(Boolean).join(" ")] as const,
    ),
    ...(organizations.data ?? []).map((row) => [row.id as string, row.name as string] as const),
  ]);
  const nameOf = (id: unknown) => names.get(id as string) || null;
  return rows.map((row) => ({
    id: row.id as string,
    userId: text(row.user_id),
    orgId: text(row.org_id),
    name: nameOf(row.user_id ?? row.org_id),
    reason: row.reason as string,
    startedAt: row.started_at as string,
    startedBy: nameOf(row.started_by),
    endedAt: text(row.ended_at),
    endedBy: nameOf(row.ended_by),
  }));
}

/**
 * Nobody handles a hold on themself, and one on a teammate takes someone above
 * them: whoever is being investigated must not be able to end it, or learn of it.
 */
export async function mayHandleHold(
  db: SupabaseClient,
  caller: Caller,
  subject: HoldSubject,
): Promise<boolean> {
  if (!("userId" in subject)) return true;
  if (subject.userId === caller.id) return false;
  const team = await readTeamAccess(db, subject.userId);
  return team.length === 0 || canManageTeamMember(caller.access, team);
}

const subjectOf = (row: Pick<LegalHold, "userId" | "orgId">): HoldSubject =>
  row.userId ? { userId: row.userId } : { orgId: row.orgId! };

/** One subject's holds, or every open one, leaving out those the caller may not handle. */
export async function listLegalHolds(
  db: SupabaseClient,
  caller: Caller,
  subject?: HoldSubject,
): Promise<LegalHold[]> {
  const rows = await fetchAllRows<Row>((from, to) => {
    const query = db.from("legal_holds").select(COLUMNS);
    const wanted = !subject
      ? query.is("ended_at", null)
      : "userId" in subject
        ? query.eq("user_id", subject.userId)
        : query.eq("org_id", subject.orgId);
    return wanted.order("started_at", { ascending: false }).order("id").range(from, to);
  });
  const holds = await named(db, rows);
  const allowed = await Promise.all(
    holds.map((hold) => mayHandleHold(db, caller, subjectOf(hold))),
  );
  return holds.filter((_, index) => allowed[index]);
}

/** False when one is already open for them. */
export async function startLegalHold(
  db: SupabaseClient,
  subject: HoldSubject,
  start: { reason: string; startedBy: string },
): Promise<boolean> {
  const { error } = await db.from("legal_holds").insert({
    user_id: "userId" in subject ? subject.userId : null,
    org_id: "orgId" in subject ? subject.orgId : null,
    reason: start.reason,
    started_by: start.startedBy,
  });
  if (error?.code === "23505") return false;
  if (error) throw error;
  return true;
}

/** Null when it has ended or never existed. */
export async function readOpenLegalHold(
  db: SupabaseClient,
  id: string,
): Promise<HoldSubject | null> {
  const { data, error } = await db
    .from("legal_holds")
    .select("user_id, org_id")
    .eq("id", id)
    .is("ended_at", null)
    .maybeSingle();
  if (error) throw error;
  return data ? subjectOf({ userId: text(data.user_id), orgId: text(data.org_id) }) : null;
}

/** False when someone else ended it first. */
export async function endLegalHold(
  db: SupabaseClient,
  id: string,
  endedBy: string,
): Promise<boolean> {
  const { data, error } = await db
    .from("legal_holds")
    .update({ ended_at: new Date().toISOString(), ended_by: endedBy })
    .eq("id", id)
    .is("ended_at", null)
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}
