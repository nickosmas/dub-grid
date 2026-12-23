import { orgDb } from "@/lib/db/org-db";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AdminPermissions, OrganizationRole } from "@/types";

/** What someone holds in the organization a Test Sandbox is copied from, and so inside the copy. */
export interface SandboxAccess {
  orgRole: OrganizationRole;
  adminPermissions: AdminPermissions | null;
}

interface MembershipRow {
  org_role: OrganizationRole;
  admin_permissions: AdminPermissions | null;
}

async function readMembership(serviceClient: SupabaseClient, userId: string, orgId: string) {
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("organization_memberships", (rows) => rows.select("org_role, admin_permissions"))
    .eq("user_id", userId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw error;
  return data as MembershipRow | null;
}

/**
 * The access a person takes into a Test Sandbox of `sourceOrgId`: their own,
 * so a copy never lets anyone do or see more than the original. Null for
 * anyone who can't use the source organization itself.
 */
export async function getTestSandboxAccess(
  serviceClient: SupabaseClient,
  userId: string,
  sourceOrgId: string,
): Promise<SandboxAccess | null> {
  const [membership, profile, organization, employee] = await Promise.all([
    readMembership(serviceClient, userId, sourceOrgId),
    serviceClient.from("profiles").select("platform_role").eq("id", userId).maybeSingle(),
    serviceClient
      .from("organizations")
      .select("archived_at, suspended_at")
      .eq("id", sourceOrgId)
      .maybeSingle(),
    orgDb(serviceClient, sourceOrgId)
      .query("employees", (rows) => rows.select("suspended_at"))
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const readError = profile.error ?? organization.error ?? employee.error;
  if (readError) throw readError;

  if (profile.data?.platform_role === "gridmaster") {
    return { orgRole: "super_admin", adminPermissions: null };
  }
  if (
    !membership ||
    !organization.data ||
    organization.data.archived_at != null ||
    organization.data.suspended_at != null ||
    employee.data?.suspended_at != null
  ) {
    return null;
  }
  return { orgRole: membership.org_role, adminPermissions: membership.admin_permissions };
}

function grantedKeys(permissions: AdminPermissions | null): string {
  return Object.entries(permissions ?? {})
    .filter(([, granted]) => granted === true)
    .map(([key]) => key)
    .sort()
    .join();
}

function isSameAccess(access: SandboxAccess, membership: MembershipRow): boolean {
  if (access.orgRole !== membership.org_role) return false;
  return (
    access.orgRole !== "admin" ||
    grantedKeys(access.adminPermissions) === grantedKeys(membership.admin_permissions)
  );
}

/**
 * The sandbox this session owns, if its owner may still use one. Every
 * permission check inside reads the owner's membership of the copy, so once
 * that no longer matches their access in the source organization the sandbox
 * is over, on the next request rather than when it expires.
 */
export async function findUsableSandbox(
  serviceClient: SupabaseClient,
  input: { sandboxOrgId: string; userId: string; sessionId: string },
): Promise<{ id: string; orgRole: OrganizationRole } | null> {
  const { data: sandbox, error } = await serviceClient
    .from("organizations")
    .select("id, sandbox_source_org_id")
    .eq("id", input.sandboxOrgId)
    .eq("workspace_kind", "sandbox")
    .eq("sandbox_owner_user_id", input.userId)
    .eq("sandbox_owner_session_id", input.sessionId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!sandbox?.sandbox_source_org_id) return null;

  const sandboxOrgId = sandbox.id as string;
  const [access, membership] = await Promise.all([
    getTestSandboxAccess(serviceClient, input.userId, sandbox.sandbox_source_org_id as string),
    readMembership(serviceClient, input.userId, sandboxOrgId),
  ]);
  if (!access || !membership || !isSameAccess(access, membership)) return null;
  return { id: sandboxOrgId, orgRole: access.orgRole };
}
