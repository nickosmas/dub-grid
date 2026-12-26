import {
  isPlatformStaffRole,
  platformRoleCan,
  type PlatformPermission,
  type PlatformTeamRole,
} from "@dubgrid/authz";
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

/**
 * Whether an already authenticated account may do this for the platform, read
 * live. For the organization routes that both members and the team use; the
 * Gridmaster routes use `requirePlatformPermission`.
 */
export async function platformActorCan(
  serviceClient: SupabaseClient,
  actorId: string,
  permission: PlatformPermission,
): Promise<boolean> {
  const role = await readLivePlatformRole(serviceClient, actorId);
  return platformRoleCan(role, permission);
}

async function readLivePlatformRole(
  serviceClient: SupabaseClient,
  actorId: string,
): Promise<PlatformTeamRole | null> {
  const [profile, assignment] = await Promise.all([
    serviceClient
      .from("profiles")
      .select("platform_role, deactivated_at, scheduled_deletion_at, terminated_at")
      .eq("id", actorId)
      .maybeSingle(),
    serviceClient
      .from("platform_role_assignments")
      .select("role")
      .eq("user_id", actorId)
      .is("revoked_at", null)
      .maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  if (assignment.error) throw assignment.error;
  const account = profile.data;
  if (
    !account ||
    account.deactivated_at != null ||
    account.scheduled_deletion_at != null ||
    account.terminated_at != null
  ) {
    return null;
  }
  if (account.platform_role === "gridmaster") return "owner";
  const role = assignment.data?.role;
  return isPlatformStaffRole(role) ? role : null;
}
