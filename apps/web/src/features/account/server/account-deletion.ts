import { isPlatformTeamAccount } from "@/lib/platform-team";
import { orgDb } from "@/lib/db/org-db";
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { revokeAllUserSessions } from "@/lib/auth/revocation";
import { forgetEmail } from "./forget-email";
import { scheduleAccountDeletedNotice } from "./account-deleted-notice";

/**
 * Deletions that keep a record of who the person was, so an organization still
 * sees who published and approved. Someone who asked to be deleted keeps none.
 */
const KEPT_REASONS: Partial<Record<DeleteUserAccountInput["reason"], string>> = {
  super_admin_deleted: "Deleted by their organization",
  gridmaster_deleted: "Not in use",
};

export interface DeleteUserAccountInput {
  serviceClient: SupabaseClient;
  userId: string;
  /** Null when no person made the change, as with the 90-day purge. */
  actorId: string | null;
  actorEmail: string | null;
  reason:
    | "self_service"
    | "admin_approved_request"
    | "super_admin_deleted"
    | "organization_purged"
    | "gridmaster_deleted";
  /** Why, in the words of whoever deleted it. Kept with the record. */
  explanation?: string;
  requestId?: string | null;
}

export interface DeleteUserAccountResult {
  success: true;
  cleanupPending: boolean;
  cleanupFailures: string[];
}

/**
 * Rejects a deleted account's access tokens, which web accepts until they
 * expire because it verifies them locally. It runs only after the deletion
 * succeeded, so a failed deletion keeps working tokens for its retry. A failed
 * watermark write or session-row delete is reported rather than failing the
 * deletion.
 */
export async function rejectDeletedAccountTokens(userId: string, context: string): Promise<void> {
  try {
    await revokeAllUserSessions(userId);
  } catch (error) {
    Sentry.captureException(error, { extra: { userId, context } });
    logger.error({ error, userId, context }, "Failed to reject a deleted account's tokens");
  }
}

export async function deleteUserAccountWithCleanup({
  serviceClient,
  userId,
  actorId,
  actorEmail,
  reason,
  explanation,
  requestId = null,
}: DeleteUserAccountInput): Promise<DeleteUserAccountResult> {
  if (await isPlatformTeamAccount(serviceClient, userId)) {
    throw new Error("Gridmaster accounts cannot be deleted through this flow.");
  }

  const { data: authUser } = await serviceClient.auth.admin.getUserById(userId);
  const targetEmail = authUser?.user?.email ?? null;

  // eslint-disable-next-line design/no-raw-tenant-query -- an account's memberships in every organization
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

    const orgId = (membership as Record<string, unknown>).org_id as string;
    const { count } = await orgDb(serviceClient, orgId)
      .query("organization_memberships", (rows) => rows.select("*", { count: "exact", head: true }))
      .eq("org_role", "super_admin")
      .is("archived_at", null);

    if ((count ?? 0) <= 1) {
      throw new Error(
        "They're the only Super Admin of an organization. Make someone else a Super Admin first.",
      );
    }
  }

  const keptReason = KEPT_REASONS[reason];
  if (keptReason) {
    // Nothing is deleted unless the record is saved.
    const { error: keepError } = await serviceClient.rpc("keep_deleted_account", {
      p_user_id: userId,
      p_actor_id: actorId,
      p_reason: explanation ?? keptReason,
    });
    if (keepError) throw keepError;
  }

  const { error: deleteError } = await serviceClient.auth.admin.deleteUser(userId);
  if (deleteError) {
    throw deleteError;
  }
  await rejectDeletedAccountTokens(userId, "account-deletion-token-revocation");
  scheduleAccountDeletedNotice(targetEmail);

  const cleanupFailures: string[] = [];
  async function runCleanupStep(
    step: string,
    operation: () => Promise<{ error?: unknown } | void>,
  ) {
    try {
      const result = await operation();
      if (result && typeof result === "object" && "error" in result && result.error) {
        throw result.error;
      }
    } catch (error) {
      cleanupFailures.push(step);
      Sentry.captureException(error, {
        extra: { userId, context: "account-deletion-cleanup", step },
      });
      logger.error({ error, userId, step }, "Account deletion cleanup step failed");
    }
  }

  await runCleanupStep("organization_memberships", () =>
    // eslint-disable-next-line design/no-raw-tenant-query -- the account leaves every organization
    Promise.resolve(serviceClient.from("organization_memberships").delete().eq("user_id", userId)),
  );
  await runCleanupStep("employees", () =>
    Promise.resolve(
      // eslint-disable-next-line design/no-raw-tenant-query -- every organization's staff record loses the account
      serviceClient.from("employees").update({ user_id: null }).eq("user_id", userId),
    ),
  );
  await runCleanupStep("profiles", () =>
    Promise.resolve(serviceClient.from("profiles").delete().eq("id", userId)),
  );
  await runCleanupStep("notification_preferences", () =>
    Promise.resolve(serviceClient.from("notification_preferences").delete().eq("user_id", userId)),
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

  if (!keptReason) {
    const { failed } = await forgetEmail(serviceClient, targetEmail, "account-deletion");
    if (failed) cleanupFailures.push("records_under_email");
  }

  try {
    await serviceClient.from("audit_log").insert({
      actor_id: actorId,
      actor_email: actorEmail,
      action: "account.deleted",
      resource_type: "user",
      resource_id: userId,
      details: {
        targetEmail,
        reason,
        ...(explanation ? { explanation } : {}),
        requestId,
        cleanupFailures,
      },
    });
  } catch (auditError) {
    logger.error({ error: auditError, userId }, "Failed to write account deletion audit log");
  }

  return {
    success: true,
    cleanupPending: cleanupFailures.length > 0,
    cleanupFailures,
  };
}
