import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Whether the person belongs to an organization besides `orgId`. Their
 * account name is shared there, so one organization's managers don't set it.
 */
export async function belongsElsewhere(
  serviceClient: SupabaseClient,
  userId: string,
  orgId: string,
): Promise<boolean> {
  // eslint-disable-next-line design/no-raw-tenant-query -- this looks for the person in every other organization
  const { count, error } = await serviceClient
    .from("organization_memberships")
    .select("user_id", { count: "exact", head: true })
    .eq("user_id", userId)
    .neq("org_id", orgId)
    .is("archived_at", null);
  if (error) throw error;
  return (count ?? 0) > 0;
}
