import type { SupabaseClient } from "@supabase/supabase-js";
import { orgDb } from "@/lib/db/org-db";

/** Every schedule note type an organization has had, archived ones included, by id. */
export async function fetchNoteTypeNames(
  serviceClient: SupabaseClient,
  orgId: string,
): Promise<ReadonlyMap<number, string>> {
  const { data, error } = await orgDb(serviceClient, orgId).query("indicator_types", (rows) =>
    rows.select("id, name"),
  );
  if (error) throw error;
  return new Map(
    ((data ?? []) as Array<{ id: number; name: string | null }>)
      .filter((row) => row.name)
      .map((row) => [Number(row.id), row.name as string]),
  );
}
