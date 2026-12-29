import type { SupabaseClient } from "@supabase/supabase-js";

type Db = Pick<SupabaseClient, "from">;

export interface DeletedAccountName {
  id: string;
  first_name: string | null;
  last_name: string | null;
}

/** Ids travel in the address, which has a length limit. */
const ID_CHUNK = 100;

/**
 * Names of accounts that have been deleted, so what they did in the past still
 * says who did it. Pass `memberOf` whenever the ids come from a browser: it
 * keeps an organization from naming someone who never belonged to it.
 */
export async function fetchDeletedAccountNames(
  db: Db,
  ids: string[],
  { memberOf }: { memberOf?: string } = {},
): Promise<DeletedAccountName[]> {
  const names: DeletedAccountName[] = [];
  for (let index = 0; index < ids.length; index += ID_CHUNK) {
    let query = db
      .from("deleted_accounts")
      .select("user_id, first_name, last_name")
      .in("user_id", ids.slice(index, index + ID_CHUNK));
    if (memberOf) {
      query = query.contains("organizations", JSON.stringify([{ orgId: memberOf }]));
    }
    const { data, error } = await query;
    if (error) throw error;
    names.push(
      ...(data ?? []).map((row) => ({
        id: row.user_id as string,
        first_name: row.first_name as string | null,
        last_name: row.last_name as string | null,
      })),
    );
  }
  return names;
}

/** Accounts by id, current ones first and deleted ones for the rest. */
export async function fetchAccountNames(db: Db, ids: string[]): Promise<DeletedAccountName[]> {
  const current: DeletedAccountName[] = [];
  for (let index = 0; index < ids.length; index += ID_CHUNK) {
    const { data, error } = await db
      .from("profiles")
      .select("id, first_name, last_name")
      .in("id", ids.slice(index, index + ID_CHUNK));
    if (error) throw error;
    current.push(...((data ?? []) as DeletedAccountName[]));
  }
  const found = new Set(current.map(({ id }) => id));
  const gone = ids.filter((id) => !found.has(id));
  return gone.length > 0 ? [...current, ...(await fetchDeletedAccountNames(db, gone))] : current;
}

/**
 * Saves who an account belonged to, so its history keeps their name. Every
 * deletion calls it first and deletes nothing when it throws.
 */
export async function keepAccountRecord(
  db: Pick<SupabaseClient, "rpc">,
  account: { userId: string; actorId: string | null; reason: string },
): Promise<void> {
  const { error } = await db.rpc("keep_deleted_account", {
    p_user_id: account.userId,
    p_actor_id: account.actorId,
    p_reason: account.reason,
  });
  if (error) throw error;
}

/**
 * Clears the email of earlier deleted accounts once their owner asks for their
 * data to be deleted. Their name stays, because history needs it. A terminated
 * account's email stays, because it is what keeps that person blocked.
 */
export async function eraseDeletedAccountEmail(db: Db, email: string): Promise<void> {
  const address = email.toLowerCase();
  const marked = await db
    .from("deleted_accounts")
    .update({ erased_at: new Date().toISOString() })
    .eq("email", address);
  if (marked.error) throw marked.error;
  const emails = await db
    .from("deleted_accounts")
    .update({ email: null })
    .eq("email", address)
    .is("terminated_at", null);
  if (emails.error) throw emails.error;
}
