import type { NextRequest, NextResponse } from "next/server";
import { audienceForViewer, type Audience } from "@dubgrid/domain";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import { requirePlatformPermission } from "@/lib/api-auth";
import { getServiceClient } from "@/lib/supabase-service";

type ServiceClient = ReturnType<typeof getServiceClient>;

export type AuditLogReader = {
  serviceClient: ServiceClient;
  audience: Audience;
  /** The effective organization (a Test Sandbox when one is active), or undefined for the platform log. */
  orgId: string | undefined;
  viewerId: string;
};

/**
 * Who may read an audit log: a super admin for their own organization, and a
 * gridmaster for any organization or for the platform-wide log. Shared so the
 * rows endpoint and the day-count endpoint can never drift apart on this.
 */
export async function authorizeAuditLogRead(
  req: NextRequest,
  orgId: string | undefined,
): Promise<AuditLogReader | { response: NextResponse }> {
  if (!orgId) {
    const auth = await requirePlatformPermission(req, "activity.read");
    if ("response" in auth) {
      return { response: auth.response };
    }
    return {
      serviceClient: getServiceClient(),
      audience: "platform",
      orgId: undefined,
      viewerId: auth.user.id,
    };
  }

  const auth = await requireOrgPermissions(
    req,
    orgId,
    (permissions) => permissions.isGridmaster || permissions.isSuperAdmin,
    { platformPermission: "activity.read" },
  );
  if ("response" in auth) {
    return { response: auth.response };
  }
  return {
    serviceClient: auth.serviceClient,
    audience: audienceForViewer(auth.permissions),
    orgId: auth.orgId,
    viewerId: auth.actor.id,
  };
}
