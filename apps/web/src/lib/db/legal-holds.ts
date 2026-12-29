import type { SupabaseClient } from "@supabase/supabase-js";

type Db = Pick<SupabaseClient, "from">;

/** Says nothing of a legal case, since the person reading may be who it is about. */
export const ACCOUNT_KEPT_MESSAGE =
  "This account can't be deleted right now. Contact support@dubgrid.com.";

/** People whose records an open legal case or investigation needs. */
export async function readHeldAccounts(db: Db): Promise<Set<string>> {
  const { data, error } = await db
    .from("legal_holds")
    .select("user_id")
    .is("ended_at", null)
    .not("user_id", "is", null);
  if (error) throw error;
  return new Set((data ?? []).map((row) => row.user_id as string));
}

export async function isAccountHeld(db: Db, userId: string): Promise<boolean> {
  const { data, error } = await db
    .from("legal_holds")
    .select("id")
    .eq("user_id", userId)
    .is("ended_at", null)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** Organizations a hold is about, and those where a held person appears. */
export async function readHeldOrganizations(db: Pick<SupabaseClient, "rpc">): Promise<string[]> {
  const { data, error } = await db.rpc("organizations_on_legal_hold");
  if (error) throw error;
  return ((data ?? []) as string[]).filter(Boolean);
}
