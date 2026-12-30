import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { orgDb } from "@/lib/db/org-db";

type ServiceClient = Pick<SupabaseClient, "from">;

/**
 * True when a Super Admin other than this person can still sign in: not
 * suspended or offboarded here, and their account not turned off. Without it, one bulk could suspend or
 * offboard every Super Admin one after another (51h).
 */
export async function anotherSuperAdminCanSignIn(
  serviceClient: ServiceClient,
  orgId: string,
  userId: string,
): Promise<boolean> {
  const { data: superAdmins, error } = await orgDb(serviceClient, orgId)
    .query("organization_memberships", (rows) => rows.select("user_id"))
    .eq("org_role", "super_admin")
    .is("archived_at", null);
  if (error) throw error;
  const others = ((superAdmins ?? []) as { user_id: string }[])
    .map((row) => row.user_id)
    .filter((id) => id !== userId);
  if (others.length === 0) return false;
  const [blocked, turnedOff] = await Promise.all([
    orgDb(serviceClient, orgId)
      .query("employees", (rows) => rows.select("user_id"))
      .in("user_id", others)
      .or("status.eq.removed,suspended_at.not.is.null"),
    serviceClient
      .from("profiles")
      .select("id")
      .in("id", others)
      .or("deactivated_at.not.is.null,terminated_at.not.is.null"),
  ]);
  if (blocked.error) throw blocked.error;
  if (turnedOff.error) throw turnedOff.error;
  const cannotSignIn = new Set([
    ...((blocked.data ?? []) as { user_id: string }[]).map((row) => row.user_id),
    ...((turnedOff.data ?? []) as { id: string }[]).map((row) => row.id),
  ]);
  return others.some((id) => !cannotSignIn.has(id));
}

/** Whether losing this person would leave the organization no Super Admin who can sign in. */
export async function isOnlySuperAdmin(
  serviceClient: ServiceClient,
  orgId: string,
  userId: string,
): Promise<boolean> {
  const { data: membership, error } = await orgDb(serviceClient, orgId)
    .query("organization_memberships", (rows) => rows.select("org_role"))
    .eq("user_id", userId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw error;
  if (membership?.org_role !== "super_admin") return false;
  return !(await anotherSuperAdminCanSignIn(serviceClient, orgId, userId));
}

/**
 * The real organizations an account belongs to, and whether it is the only
 * Super Admin of one of them. Throws on a failed read, so nothing is deleted
 * on an answer nobody has.
 */
export async function readAccountOrganizations(
  serviceClient: ServiceClient,
  userId: string,
): Promise<{ orgIds: string[]; isOnlySuperAdmin: boolean }> {
  // eslint-disable-next-line design/no-raw-tenant-query -- an account's memberships in every organization
  const { data, error } = await serviceClient
    .from("organization_memberships")
    .select("org_id, org_role, organizations!inner(workspace_kind)")
    .eq("organizations.workspace_kind", "real")
    .eq("user_id", userId)
    .is("archived_at", null);
  if (error) throw error;

  const memberships = (data ?? []) as unknown as { org_id: string; org_role: string }[];
  const orgIds = memberships.map((membership) => membership.org_id);
  for (const { org_id: orgId, org_role: role } of memberships) {
    if (role !== "super_admin") continue;
    if (!(await anotherSuperAdminCanSignIn(serviceClient, orgId, userId))) {
      return { orgIds, isOnlySuperAdmin: true };
    }
  }
  return { orgIds, isOnlySuperAdmin: false };
}
