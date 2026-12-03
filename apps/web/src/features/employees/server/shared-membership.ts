import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Whether the person belongs to a real organization besides `orgId`: their
 * account is then shared, so one organization neither renames nor deletes it.
 * A Test Sandbox clone is a copy, not another organization (F-221).
 */
export async function belongsElsewhere(
  serviceClient: SupabaseClient,
  userId: string,
  orgId: string,
): Promise<boolean> {
  // eslint-disable-next-line design/no-raw-tenant-query -- this looks for the person in every other organization
  const { count, error } = await serviceClient
    .from("organization_memberships")
    .select("user_id, organizations!inner(workspace_kind)", { count: "exact", head: true })
    .eq("user_id", userId)
    .neq("org_id", orgId)
    .is("archived_at", null)
    .eq("organizations.workspace_kind", "real");
  if (error) throw error;
  return (count ?? 0) > 0;
}
