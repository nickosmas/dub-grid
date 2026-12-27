import {
  isPlatformStaffRole,
  platformRoleCan,
  type PlatformAccess,
  type PlatformPermission,
} from "@dubgrid/authz";
import type { SupabaseClient } from "@supabase/supabase-js";

type AccessReader = Pick<SupabaseClient, "from">;

/** An Owner or an Administrator: who the sign-in token calls a Gridmaster. */
export type PlatformLead = "owner" | "administrator";

/** Null for everyone else. A failed read throws rather than reading as "no". */
export async function readPlatformLead(
  serviceClient: AccessReader,
  userId: string,
): Promise<PlatformLead | null> {
  const { data, error } = await serviceClient
    .from("platform_leads")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data?.role as PlatformLead | undefined) ?? null;
}

/** Which of these accounts are Owners or Administrators. */
export async function readPlatformLeadIds(
  serviceClient: AccessReader,
  userIds: string[],
): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const { data, error } = await serviceClient
    .from("platform_leads")
    .select("user_id")
    .in("user_id", userIds);
  if (error) throw error;
  return new Set((data ?? []).map((row) => row.user_id as string));
}

/**
 * What an account holds on the DubGrid team, read live: empty for anyone else.
 * A failed read throws, since "not on the team" would open an account that is.
 */
async function readAccess(
  serviceClient: AccessReader,
  userId: string,
): Promise<{ access: PlatformAccess; usable: boolean }> {
  const [lead, profile, assignments] = await Promise.all([
    readPlatformLead(serviceClient, userId),
    serviceClient
      .from("profiles")
      .select("deactivated_at, scheduled_deletion_at, terminated_at")
      .eq("id", userId)
      .maybeSingle(),
    serviceClient
      .from("platform_role_assignments")
      .select("role")
      .eq("user_id", userId)
      .is("revoked_at", null),
  ]);
  if (profile.error) throw profile.error;
  if (assignments.error) throw assignments.error;
  const account = profile.data;
  const usable =
    account != null &&
    account.deactivated_at == null &&
    account.scheduled_deletion_at == null &&
    account.terminated_at == null;
  if (lead) return { access: [lead], usable };
  return {
    access: (assignments.data ?? []).map((row) => row.role).filter(isPlatformStaffRole),
    usable,
  };
}

/** What an account holds whether or not it can sign in, for decisions about the account. */
export async function readTeamAccess(
  serviceClient: AccessReader,
  userId: string,
): Promise<PlatformAccess> {
  return (await readAccess(serviceClient, userId)).access;
}

/** What the caller holds now, empty once their account can't be used. */
export async function readLivePlatformAccess(
  serviceClient: AccessReader,
  userId: string,
): Promise<PlatformAccess> {
  const { access, usable } = await readAccess(serviceClient, userId);
  return usable ? access : [];
}

/**
 * Whether this account is on the DubGrid team. Such an account signs in at the
 * portal only, can't delete itself, and only someone above it may change it.
 */
export async function isPlatformTeamAccount(
  serviceClient: SupabaseClient,
  userId: string,
): Promise<boolean> {
  return (await readTeamAccess(serviceClient, userId)).length > 0;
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
  return platformRoleCan(await readLivePlatformAccess(serviceClient, actorId), permission);
}
