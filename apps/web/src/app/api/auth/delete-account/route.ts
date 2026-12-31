import { NextRequest, NextResponse } from "next/server";
import { isPlatformTeamAccount } from "@/lib/platform-team";
import { getServiceClient } from "@/lib/supabase-service";
import { validateCsrfOrigin } from "@/lib/csrf";
import { canDeleteAccountDirectly } from "@/features/account/server";
import {
  hasStartedSelfDeletion,
  recordSelfDeletionStarted,
  startedSelfDeletionOrgIds,
} from "@/features/account/server/self-deletion";
import { scheduleAccountDeletedNotice } from "@/features/account/server/account-deleted-notice";
import { forgetEmail } from "@/features/account/server/forget-email";
import { keepAccountRecord } from "@/lib/db/deleted-accounts";
import { ACCOUNT_KEPT_MESSAGE, isAccountHeld } from "@/lib/db/legal-holds";
import { rejectDeletedAccountTokens } from "@/features/account/server/account-deletion";
import { readAccountOrganizations } from "@/features/employees/server/only-super-admin";
import { dispatchNotificationEventAfterResponse } from "@/features/notifications/server/after-response";
import { forbidIfSandboxCookie, requireSensitiveActionAuth } from "@/lib/api-auth";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { API_ERRORS } from "@dubgrid/client-errors";

export const dynamic = "force-dynamic";

const DELETE_ACCOUNT_AUDIT_ACTION = "account.deleted";

/**
 * DELETE /api/auth/delete-account
 * Permanently deletes the authenticated user's account. Their name stays on the
 * history of the organizations they were in.
 * Body: { confirmation: "DELETE MY ACCOUNT" }
 */
export async function DELETE(req: NextRequest) {
  // ── CSRF: validate Origin header ──────────────────────────────────
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const sandboxBlock = forbidIfSandboxCookie(req);
  if (sandboxBlock) return sandboxBlock;

  try {
    // Auth check
    const auth = await requireSensitiveActionAuth(req);
    if ("response" in auth) return auth.response;
    const { user } = auth;
    const orgId = typeof auth.claims.org_id === "string" ? auth.claims.org_id : null;

    // Rate-limit: this is a destructive, irreversible endpoint.
    const { limited, reset, misconfigured } = await checkRateLimit(apiLimiter, user.id);
    if (misconfigured) {
      return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
    }
    if (limited) {
      return NextResponse.json(
        { error: API_ERRORS.RATE_LIMITED },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfterSeconds(reset)) },
        },
      );
    }

    const serviceClient = getServiceClient();
    // A retry after a partial failure has already lost the membership that
    // granted the permission, so only a deletion this user began may skip it.
    const resuming = await hasStartedSelfDeletion(serviceClient, user.id, "account");
    const canDeleteDirectly =
      resuming ||
      (orgId
        ? await canDeleteAccountDirectly({
            serviceClient,
            actorId: user.id,
            orgId,
          })
        : false);

    if (!canDeleteDirectly) {
      return NextResponse.json(
        {
          error:
            "Account deletion must be requested and approved by an Admin from Account requests.",
        },
        { status: 403 },
      );
    }

    // Require explicit confirmation
    let body: { confirmation?: string } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
    }

    if (body.confirmation !== "DELETE MY ACCOUNT") {
      return NextResponse.json(
        { error: "Confirmation text must be exactly: DELETE MY ACCOUNT" },
        { status: 400 },
      );
    }

    const userId = user.id;

    // A DubGrid team account goes only when the Owner removes it.
    if (await isPlatformTeamAccount(serviceClient, userId)) {
      return NextResponse.json(
        { error: "Gridmaster accounts cannot be self-deleted. Contact support." },
        { status: 403 },
      );
    }

    if (await isAccountHeld(serviceClient, userId)) {
      return NextResponse.json({ error: ACCOUNT_KEPT_MESSAGE }, { status: 409 });
    }

    const account = await readAccountOrganizations(serviceClient, userId);
    if (account.isOnlySuperAdmin) {
      return NextResponse.json(
        {
          error:
            "You're the only Super Admin of an organization who can sign in. Make someone else a Super Admin first.",
        },
        { status: 409 },
      );
    }

    // Read before the cleanup below unlinks them.
    const { data: staffRecords, error: staffError } = await serviceClient
      .from("employees")
      .select("org_id, first_name, last_name, status")
      .eq("user_id", userId);
    if (staffError) throw staffError;
    // A retry after a partial failure has already lost the memberships.
    const orgIds = resuming
      ? [
          ...new Set([
            ...account.orgIds,
            ...(await startedSelfDeletionOrgIds(serviceClient, userId)),
          ]),
        ]
      : account.orgIds;

    if (!resuming) {
      await recordSelfDeletionStarted(serviceClient, {
        userId,
        email: user.email ?? null,
        orgIds,
        kind: "account",
      });
    }

    // App-data cleanup runs BEFORE auth.admin.deleteUser. If any step throws,
    // we abort with 500 and the auth user is preserved so the caller can retry.
    // If cleanup succeeds but auth-delete fails, the started record lets the
    // same user retry the whole idempotent sequence (vs. the previous "auth
    // gone, data orphaned" which was irrecoverable).
    //
    // Order respects FK direction: memberships first (FK→profiles), employees
    // nullified (FK→profiles via user_id), then profiles, then leaf tables.
    async function runCleanupStep(
      step: string,
      operation: () => Promise<{ error?: unknown } | void>,
    ) {
      const result = await operation();
      if (result && typeof result === "object" && "error" in result && result.error) {
        throw result.error;
      }
    }

    try {
      await keepAccountRecord(serviceClient, {
        userId,
        actorId: userId,
        reason: "Deleted their own account",
      });
      await runCleanupStep("organization_memberships", () =>
        Promise.resolve(
          serviceClient.from("organization_memberships").delete().eq("user_id", userId),
        ),
      );
      await runCleanupStep("employees", () =>
        Promise.resolve(
          serviceClient.from("employees").update({ user_id: null }).eq("user_id", userId),
        ),
      );
      await runCleanupStep("profiles", () =>
        Promise.resolve(serviceClient.from("profiles").delete().eq("id", userId)),
      );
      await runCleanupStep("notification_preferences", () =>
        Promise.resolve(
          serviceClient.from("notification_preferences").delete().eq("user_id", userId),
        ),
      );
      await runCleanupStep("user_sessions", () =>
        Promise.resolve(serviceClient.from("user_sessions").delete().eq("user_id", userId)),
      );
      await runCleanupStep("cookie_consents", () =>
        Promise.resolve(serviceClient.from("cookie_consents").delete().eq("user_id", userId)),
      );
      await runCleanupStep("terms_acceptances", () =>
        Promise.resolve(serviceClient.from("terms_acceptances").delete().eq("user_id", userId)),
      );
    } catch (cleanupError) {
      Sentry.captureException(cleanupError, {
        extra: { userId, context: "account-deletion-cleanup" },
      });
      logger.error(
        { error: cleanupError, userId },
        "Account deletion cleanup failed; auth user preserved",
      );
      return NextResponse.json(
        { error: "Couldn't delete that account. Try again." },
        { status: 500 },
      );
    }

    const { error: deleteError } = await serviceClient.auth.admin.deleteUser(userId);
    if (deleteError) {
      Sentry.captureException(deleteError, {
        extra: { userId, context: "auth-delete-after-cleanup" },
      });
      logger.error(
        { error: deleteError, userId },
        "Auth delete failed after successful cleanup; user has no profile",
      );
      return NextResponse.json(
        { error: "Couldn't delete that account. Try again." },
        { status: 500 },
      );
    }
    await rejectDeletedAccountTokens(userId, "self-deletion-token-revocation");
    await forgetEmail(serviceClient, user.email, "self-deletion");
    scheduleAccountDeletedNotice(user.email);

    const staffIn = (id: string | null) => (staffRecords ?? []).find((row) => row.org_id === id);
    const nameIn = (id: string | null) =>
      [staffIn(id)?.first_name, staffIn(id)?.last_name].filter(Boolean).join(" ") || null;

    // One entry per organization, so each one's Activity Log shows it.
    const { error: auditError } = await serviceClient.from("audit_log").insert(
      (orgIds.length > 0 ? orgIds : [null]).map((auditOrgId) => ({
        org_id: auditOrgId,
        actor_id: userId,
        actor_email: user.email,
        action: DELETE_ACCOUNT_AUDIT_ACTION,
        resource_type: "user",
        resource_id: userId,
        details: { name: nameIn(auditOrgId), email: user.email, reason: "self_deleted" },
      })),
    );
    if (auditError) {
      logger.error({ error: auditError, userId }, "Failed to write account deletion audit log");
    }

    for (const alertOrgId of orgIds) {
      dispatchNotificationEventAfterResponse(userId, {
        action: "member_deleted_account",
        orgId: alertOrgId,
        name: nameIn(alertOrgId) ?? user.email ?? "A member",
        stillActiveStaff: staffIn(alertOrgId)?.status === "active",
      });
    }

    logger.info({ userId }, "User account deleted");

    return NextResponse.json({ success: true });
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "account-deletion" } });
    logger.error({ error: err }, "Account deletion failed");
    return NextResponse.json(
      { error: "Couldn't delete your account. Try again." },
      { status: 500 },
    );
  }
}
