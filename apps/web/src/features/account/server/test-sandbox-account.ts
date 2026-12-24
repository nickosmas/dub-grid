import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** A Test Sandbox's owner is linked to their real account, which nothing done there may change. */
export async function isTestSandbox(
  serviceClient: SupabaseClient,
  orgId: string | null,
): Promise<boolean> {
  if (!orgId) return false;
  const { data, error } = await serviceClient
    .from("organizations")
    .select("workspace_kind")
    .eq("id", orgId)
    .maybeSingle();
  if (error) throw error;
  return data?.workspace_kind === "sandbox";
}
