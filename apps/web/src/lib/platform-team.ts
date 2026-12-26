import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Whether this account is the Owner's or a DubGrid team member's. Read live,
 * for decisions about an account rather than about the caller: such an account
 * signs in at the portal only, can't delete itself, and only the Owner may
 * change it. A failed read throws, since "not on the team" would open those.
 */
export async function isPlatformTeamAccount(
  serviceClient: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const [profile, assignment] = await Promise.all([
    serviceClient.from("profiles").select("platform_role").eq("id", userId).maybeSingle(),
    serviceClient
      .from("platform_role_assignments")
      .select("id")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  if (profile.data?.platform_role === "gridmaster") return true;
  if (assignment.error) throw assignment.error;
  return Boolean(assignment.data);
}
