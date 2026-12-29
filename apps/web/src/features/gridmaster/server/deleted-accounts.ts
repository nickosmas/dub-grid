import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRowsResult } from "@/lib/db/shared";
import type { DeletedAccount, UnusedAccount, UnusedAccountKind } from "../deleted-accounts";

const COLUMNS =
  "user_id, email, first_name, last_name, account_created_at, last_sign_in_at, organizations, team_roles, terminated_at, terminated_reason, deleted_at, deleted_by, reason, erased_at";

type Row = Record<string, unknown>;

function toDeletedAccount(row: Row): DeletedAccount {
  return {
    userId: row.user_id as string,
    email: (row.email as string | null) ?? null,
    firstName: (row.first_name as string | null) ?? null,
    lastName: (row.last_name as string | null) ?? null,
    createdAt: (row.account_created_at as string | null) ?? null,
    lastSignInAt: (row.last_sign_in_at as string | null) ?? null,
    organizations: (row.organizations as DeletedAccount["organizations"] | null) ?? [],
    teamRoles: (row.team_roles as DeletedAccount["teamRoles"] | null) ?? [],
    terminatedAt: (row.terminated_at as string | null) ?? null,
    terminatedReason: (row.terminated_reason as string | null) ?? null,
    deletedAt: row.deleted_at as string,
    deletedBy: (row.deleted_by as string | null) ?? null,
    reason: row.reason as string,
    erasedAt: (row.erased_at as string | null) ?? null,
  };
}

/** Every deleted account, the latest first. */
export async function listDeletedAccounts(
  client: Pick<SupabaseClient, "from">,
): Promise<DeletedAccount[]> {
  const { data, error } = await fetchAllRowsResult<Row>((from, to) =>
    client
      .from("deleted_accounts")
      .select(COLUMNS)
      .order("deleted_at", { ascending: false })
      .order("user_id")
      .range(from, to),
  );
  if (error) throw error;
  return (data ?? []).map(toDeletedAccount);
}

export async function readDeletedAccount(
  client: Pick<SupabaseClient, "from">,
  userId: string,
): Promise<DeletedAccount | null> {
  const { data, error } = await client
    .from("deleted_accounts")
    .select(COLUMNS)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? toDeletedAccount(data) : null;
}

/** Accounts deleted earlier under an address, for someone who came back. */
export async function readEarlierAccounts(
  client: Pick<SupabaseClient, "from">,
  email: string,
): Promise<{ userId: string; deletedAt: string }[]> {
  const { data, error } = await client
    .from("deleted_accounts")
    .select("user_id, deleted_at")
    .eq("email", email.toLowerCase())
    .order("deleted_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    userId: row.user_id as string,
    deletedAt: row.deleted_at as string,
  }));
}

/** Accounts nobody can use, by id. With an id, only that one if it is unused. */
export async function readUnusedAccounts(
  client: Pick<SupabaseClient, "rpc">,
  userId?: string,
): Promise<Map<string, UnusedAccount>> {
  const { data, error } = await client.rpc("list_unused_accounts", { p_user_id: userId ?? null });
  if (error) throw error;
  return new Map(
    ((data ?? []) as Row[]).map((row) => [
      row.user_id as string,
      { kind: row.kind as UnusedAccountKind, dueOn: (row.due_on as string | null) ?? null },
    ]),
  );
}
