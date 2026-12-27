import type { SupabaseClient } from "@supabase/supabase-js";
import { canManageTeamMember, type PlatformAccess } from "@dubgrid/authz";
import { readTeamAccess } from "@/lib/platform-team";
import { throwUnlessNotFound } from "./person-record";

export interface PlatformCaller {
  user: { id: string };
  access: PlatformAccess;
}

/** False for an account on the team that the caller may not change. */
export async function mayChangeAccount(
  client: SupabaseClient,
  userId: string,
  caller: PlatformCaller,
): Promise<boolean> {
  const access = await readTeamAccess(client, userId);
  if (access.length === 0) return true;
  if (userId.toLowerCase() === caller.user.id.toLowerCase()) return false;
  return canManageTeamMember(caller.access, access);
}

export interface PersonTarget {
  userId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

/**
 * The account to change, or null for none and for someone on the DubGrid team
 * the caller may not manage: themselves, an equal or anyone above them. Support
 * and Security could otherwise take over each other's accounts.
 */
export async function loadPersonTarget(
  client: SupabaseClient,
  userId: string,
  caller: PlatformCaller,
): Promise<PersonTarget | null> {
  const [{ data: profile, error }, { data: authData, error: authError }] = await Promise.all([
    client.from("profiles").select("first_name, last_name").eq("id", userId).maybeSingle(),
    client.auth.admin.getUserById(userId),
  ]);
  if (error) throw error;
  throwUnlessNotFound(authError);
  const authUser = authData?.user;
  if (!profile || !authUser) return null;
  if (!(await mayChangeAccount(client, userId, caller))) return null;
  return {
    userId,
    email: authUser.email ?? "",
    firstName: (profile.first_name as string | null) ?? null,
    lastName: (profile.last_name as string | null) ?? null,
  };
}

/** The organization a notice names: their first active membership, if any. */
export async function loadPrimaryOrgId(
  client: SupabaseClient,
  userId: string,
): Promise<string | null> {
  const { data, error } = await client
    .from("organization_memberships")
    .select("org_id")
    .eq("user_id", userId)
    .is("archived_at", null)
    .order("joined_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data?.org_id as string | undefined) ?? null;
}
