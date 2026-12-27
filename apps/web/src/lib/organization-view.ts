import type { SupabaseClient } from "@supabase/supabase-js";
import type { AdminPermissions, OrganizationRole } from "@/types";
import {
  READ_ONLY_PERMS,
  isPlatformStaffRole,
  platformRoleCan,
  type PlatformTeamRole,
} from "@dubgrid/authz";
import { orgDb } from "@/lib/db/org-db";

/** An Admin given everything, so the view shows all an Admin could ever see. */
const EVERY_ADMIN_PERMISSION = Object.fromEntries(
  Object.keys(READ_ONLY_PERMS).map((key) => [key, true]),
) as unknown as AdminPermissions;

/** A read-only look at an organization, confirmed from its own row. */
export interface OrganizationView {
  sessionId: string;
  viewerRole: PlatformTeamRole;
  orgId: string;
  orgSlug: string;
  orgRole: OrganizationRole;
  adminPermissions: AdminPermissions | null;
  targetUserId: string | null;
}

async function readViewerRole(
  serviceClient: SupabaseClient,
  viewerId: string,
): Promise<PlatformTeamRole | null> {
  const [profile, assignment] = await Promise.all([
    serviceClient
      .from("profiles")
      .select("platform_role, deactivated_at, scheduled_deletion_at, terminated_at")
      .eq("id", viewerId)
      .maybeSingle(),
    serviceClient
      .from("platform_role_assignments")
      .select("role")
      .eq("user_id", viewerId)
      .is("revoked_at", null)
      .maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  if (assignment.error) throw assignment.error;
  const account = profile.data;
  if (!account || account.deactivated_at || account.scheduled_deletion_at || account.terminated_at)
    return null;
  if (account.platform_role === "gridmaster") return "owner";
  return isPlatformStaffRole(assignment.data?.role) ? assignment.data.role : null;
}

/**
 * The view this session is in now, or null when it has ended. The team role,
 * the organization and the followed person's access are all read live, so
 * taking any of them away works on the next request. Runs in the Edge proxy too.
 */
export async function verifyOrganizationView(
  serviceClient: SupabaseClient,
  input: { sessionId: string; viewerId: string; authSessionId: string },
): Promise<OrganizationView | null> {
  const { data: session, error } = await serviceClient
    .from("organization_view_sessions")
    .select("session_id, org_id, org_role, target_user_id")
    .eq("session_id", input.sessionId)
    .eq("viewer_id", input.viewerId)
    .eq("auth_session_id", input.authSessionId)
    .is("ended_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  if (!session) return null;

  const orgId = session.org_id as string;
  const targetUserId = (session.target_user_id as string | null) ?? null;
  const [viewerRole, organization, membership] = await Promise.all([
    readViewerRole(serviceClient, input.viewerId),
    serviceClient
      .from("organizations")
      .select("slug")
      .eq("id", orgId)
      .is("archived_at", null)
      .maybeSingle(),
    targetUserId
      ? orgDb(serviceClient, orgId)
          .query("organization_memberships", (rows) => rows.select("org_role, admin_permissions"))
          .eq("user_id", targetUserId)
          .is("archived_at", null)
          .maybeSingle()
      : null,
  ]);
  if (organization.error) throw organization.error;
  if (membership?.error) throw membership.error;
  if (!viewerRole || !platformRoleCan(viewerRole, "impersonation.view")) return null;
  if (!organization.data || (targetUserId && !membership?.data)) return null;

  const orgRole = (membership?.data?.org_role ?? session.org_role) as OrganizationRole;
  return {
    sessionId: input.sessionId,
    viewerRole,
    orgId,
    orgSlug: organization.data.slug as string,
    orgRole,
    adminPermissions: targetUserId
      ? ((membership?.data?.admin_permissions as AdminPermissions | null) ?? null)
      : orgRole === "admin"
        ? EVERY_ADMIN_PERMISSION
        : null,
    targetUserId,
  };
}

/** Ends a view; false when it had ended already. */
export async function endOrganizationView(
  serviceClient: SupabaseClient,
  sessionId: string,
): Promise<boolean> {
  const { data, error } = await serviceClient
    .from("organization_view_sessions")
    .update({ ended_at: new Date().toISOString() })
    .eq("session_id", sessionId)
    .is("ended_at", null)
    .select("session_id");
  if (error) throw error;
  return (data ?? []).length > 0;
}

/** Ends a view when its viewer goes back to the portal's own address, and records it. */
export async function endOrganizationViewOnEscape(
  serviceClient: SupabaseClient,
  view: Pick<OrganizationView, "sessionId" | "orgId">,
  viewer: { id: string; email?: string | null },
): Promise<void> {
  if (!(await endOrganizationView(serviceClient, view.sessionId))) return;
  const { error } = await serviceClient.from("audit_log").insert({
    org_id: view.orgId,
    actor_id: viewer.id,
    actor_email: viewer.email ?? null,
    action: "impersonation.view_ended",
    resource_type: "organization_view_session",
    resource_id: view.sessionId,
    details: { initiated_by: "gridmaster", reason: "navigation" },
  });
  if (error) throw error;
}
