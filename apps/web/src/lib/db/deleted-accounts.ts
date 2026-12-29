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
 * Erases who earlier deleted accounts under this email belonged to, once the
 * person asks for their data to be deleted. A terminated account's email stays,
 * because it is what keeps that person blocked.
 */
export async function eraseDeletedAccountDetails(db: Db, email: string): Promise<void> {
  const erased = { first_name: null, last_name: null, erased_at: new Date().toISOString() };
  const address = email.toLowerCase();
  const names = await db.from("deleted_accounts").update(erased).eq("email", address);
  if (names.error) throw names.error;
  const emails = await db
    .from("deleted_accounts")
    .update({ email: null })
    .eq("email", address)
    .is("terminated_at", null);
  if (emails.error) throw emails.error;
}
