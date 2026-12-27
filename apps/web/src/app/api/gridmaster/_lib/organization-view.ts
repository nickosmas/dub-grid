import type { NextRequest } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { writeGridmasterAuditLogAfterCommit } from "@/app/api/gridmaster/_lib/audit";
import { scheduleImpersonationNotice } from "@/app/api/gridmaster/_lib/impersonation-notice";

/** Closes every view open on this sign-in, telling the person followed and recording it. */
export async function endOpenOrganizationViews(
  serviceClient: SupabaseClient,
  input: { req: NextRequest; viewer: User; authSessionId: string; trigger?: "sign_out" },
): Promise<void> {
  const now = new Date().toISOString();
  const { data, error } = await serviceClient
    .from("organization_view_sessions")
    .update({ ended_at: now })
    .eq("viewer_id", input.viewer.id)
    .eq("auth_session_id", input.authSessionId)
    .is("ended_at", null)
    .select("session_id, org_id, target_user_id, expires_at");
  if (error) throw error;

  for (const session of data ?? []) {
    const orgId = session.org_id as string;
    const targetUserId = session.target_user_id as string | null;
    const ranOut = (session.expires_at as string) <= now;
    if (targetUserId && !ranOut) {
      scheduleImpersonationNotice({ kind: "end", targetUserId, targetOrgId: orgId });
    }
    await writeGridmasterAuditLogAfterCommit({
      serviceClient,
      actor: input.viewer,
      action: "impersonation.view_ended",
      resourceType: "organization_view_session",
      resourceId: session.session_id as string,
      orgId,
      details: {
        reason: ranOut ? "expired" : "manual",
        ...(input.trigger ? { trigger: input.trigger } : {}),
      },
      request: input.req,
    });
  }
}
