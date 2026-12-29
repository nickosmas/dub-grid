import { NextRequest, NextResponse } from "next/server";
import { isPlatformTeamAccount } from "@/lib/platform-team";
import { getServiceClient } from "@/lib/supabase-service";
import { validateCsrfOrigin } from "@/lib/csrf";
import { canDeleteAccountDirectly } from "@/features/account/server";
import {
  hasStartedSelfDeletion,
  recordSelfDeletionStarted,
} from "@/features/account/server/self-deletion";
import { scheduleAccountDeletedNotice } from "@/features/account/server/account-deleted-notice";
import { rejectDeletedAccountTokens } from "@/features/account/server/account-deletion";
import { forbidIfSandboxCookie, requireSensitiveActionAuth } from "@/lib/api-auth";
import { forgetEmailDeliveries } from "@/lib/email-deliveries";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { API_ERRORS } from "@dubgrid/client-errors";

export const dynamic = "force-dynamic";

const GDPR_ERASE_AUDIT_ACTION = "gdpr.erased";

/**
 * POST /api/auth/gdpr-erase
 * GDPR Right-to-Erasure: anonymizes all user PII and deletes auth user.
 * Body: { confirmation: "ERASE MY DATA" }
 */
export async function POST(req: NextRequest) {
  // ── CSRF: validate Origin header ──────────────────────────────────
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const sandboxBlock = forbidIfSandboxCookie(req);
  if (sandboxBlock) return sandboxBlock;

  try {
    const auth = await requireSensitiveActionAuth(req);
    if ("response" in auth) return auth.response;
    const { user } = auth;
    const orgId = typeof auth.claims.org_id === "string" ? auth.claims.org_id : null;

    const serviceClient = getServiceClient();
    // Erasure removes the membership that granted the permission, so a retry
    // after the Auth deletion failed may skip it only for an erasure this user
    // already began.
    const resuming = await hasStartedSelfDeletion(serviceClient, user.id, "gdpr");
    const canEraseDirectly =
      resuming ||
      (orgId
        ? await canDeleteAccountDirectly({
            serviceClient,
            actorId: user.id,
            orgId,
          })
        : false);

    if (!canEraseDirectly) {
      return NextResponse.json(
        {
          error: "Account erasure must be requested and approved by an Admin from People requests.",
        },
        { status: 403 },
      );
    }

    let body: { confirmation?: string } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
    }

    if (body.confirmation !== "ERASE MY DATA") {
      return NextResponse.json(
        { error: "Confirmation text must be exactly: ERASE MY DATA" },
        { status: 400 },
      );
    }

    const userId = user.id;

    // A DubGrid team account goes only when the Owner removes it.
    if (await isPlatformTeamAccount(serviceClient, userId)) {
      return NextResponse.json(
        { error: "Gridmaster accounts cannot be self-erased. Contact support." },
        { status: 403 },
      );
    }

    const { data: memberships } = await serviceClient
      .from("organization_memberships")
      .select("org_id, org_role, organizations!inner(workspace_kind)")
      .eq("organizations.workspace_kind", "real")
      .eq("user_id", userId)
      .is("archived_at", null);

    for (const membership of memberships ?? []) {
      if ((membership as Record<string, unknown>).org_role !== "super_admin") {
        continue;
      }
      const membershipOrgId = (membership as Record<string, unknown>).org_id as string;
      const { count } = await serviceClient
        .from("organization_memberships")
        .select("*", { count: "exact", head: true })
        .eq("org_id", membershipOrgId)
        .eq("org_role", "super_admin")
        .is("archived_at", null);
      if ((count ?? 0) <= 1) {
        return NextResponse.json(
          {
            error:
              "You're the only Super Admin of an organization. Make someone else a Super Admin first.",
          },
          { status: 409 },
        );
      }
    }

    if (!resuming) {
      await recordSelfDeletionStarted(serviceClient, {
        userId,
        email: user.email ?? null,
        orgId,
        kind: "gdpr",
      });
    }

    // Idempotent, so a resumed erasure simply runs it again.
    const { data: result, error: rpcError } = await serviceClient.rpc("gdpr_erase_user_data", {
      p_user_id: userId,
    });

    if (rpcError) {
      logger.error({ error: rpcError, userId }, "GDPR erasure RPC failed");
      return NextResponse.json({ error: "Couldn't erase that data. Try again." }, { status: 500 });
    }

    // Delete the auth user
    const { error: deleteError } = await serviceClient.auth.admin.deleteUser(userId);
    if (deleteError) {
      Sentry.captureException(deleteError, {
        extra: { userId, context: "gdpr-erase-delete-auth-user" },
      });
      logger.error({ error: deleteError, userId }, "Failed to delete auth user after GDPR erasure");
      return NextResponse.json(
        { error: "We erased the personal data, but couldn't delete the account. Try again." },
        { status: 500 },
      );
    }
    await rejectDeletedAccountTokens(userId, "gdpr-erase-token-revocation");
    if (user.email) {
      try {
        const { error } = await forgetEmailDeliveries(serviceClient, user.email);
        if (error) throw error;
      } catch (error) {
        // The account is already gone, and these records go by themselves after 90 days.
        Sentry.captureException(error, { extra: { userId, context: "gdpr-erase-email-records" } });
        logger.error({ error, userId }, "GDPR erasure left email delivery records");
      }
    }
    scheduleAccountDeletedNotice(user.email);

    try {
      await serviceClient.from("audit_log").insert({
        actor_id: userId,
        actor_email: user.email,
        action: GDPR_ERASE_AUDIT_ACTION,
        resource_type: "user",
        resource_id: userId,
        details: { email: user.email, reason: "user_request" },
      });
    } catch (auditError) {
      logger.error({ error: auditError, userId }, "Failed to write GDPR erasure audit log");
    }

    logger.info({ userId, result }, "GDPR data erasure completed");

    return NextResponse.json({ success: true, result });
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "gdpr-erase" } });
    logger.error({ error: err }, "GDPR erasure failed");
    return NextResponse.json({ error: "Couldn't erase that data. Try again." }, { status: 500 });
  }
}
