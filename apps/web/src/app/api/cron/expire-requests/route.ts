import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { dispatchNotificationEvent } from "@/features/notifications/server/events";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { serverEnv } from "@/lib/env.server";
import { bearerMatchesSecret } from "@/lib/cron-auth";
import { noteJobProblem, recordedJob } from "@/features/gridmaster/server/job-runs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Hourly sweeper. Two passes:
//   1. shift_requests where expires_at < now AND status IN ('open','pending_approval')
//      → set status='expired', dispatch shift_request_expired to the requester
//   2. invitations where expires_at < now AND accepted_at IS NULL AND revoked_at IS NULL
//      → dispatch invitation_expired to inviter + org super_admins
//
// Status transition is the deduplication mechanism for shift_requests (next run
// won't pick the row up again). Invitations have no expired status column, so
// the dispatcher's hasExistingNotification guard prevents double-fires, and
// only invitations that lapsed within INVITATION_LOOKBACK_MS are read again.
//
// Auth: Vercel cron sends `Authorization: Bearer ${CRON_SECRET}`.

const BATCH_LIMIT = 500;
// The run is hourly from GitHub Actions, whose schedules can be late or
// skipped; six hours covers several missed runs, and dedupe makes repeats free.
const INVITATION_LOOKBACK_MS = 6 * 60 * 60 * 1000;

async function run(req: NextRequest) {
  const secret = serverEnv?.CRON_SECRET;
  if (!secret) {
    logger.error("CRON_SECRET not configured — refusing to run expire-requests");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!bearerMatchesSecret(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: API_ERRORS.UNAUTHORIZED }, { status: 401 });
  }
  if (!(await isFeatureEnabled("cron_expire_requests"))) {
    // 200, not 503 — this is an intentional gridmaster kill-switch flip, not a
    // misconfiguration, and a status-code-only monitor shouldn't treat it as one.
    return NextResponse.json({ ok: true, skipped: true, reason: "disabled" });
  }

  const db = getServiceClient();
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();

  // ── Pass 1: shift_requests ─────────────────────────────────────────────
  // Fetch first so we have request_id + type + org_id for dispatch; then UPDATE
  // status='expired' so the next run doesn't pick the same rows.
  const { data: staleRequests, error: srSelectError } = await db
    .from("shift_requests")
    .select("id, org_id, type")
    .lt("expires_at", now)
    .in("status", ["open", "pending_approval"])
    .limit(BATCH_LIMIT);
  if (srSelectError) {
    noteJobProblem("Couldn't read expired shift requests.");
    logger.error({ error: srSelectError }, "expire-requests: shift_requests select failed");
  }

  const closedOrgIds = await archivedOrganizationIds(db, [
    ...(staleRequests ?? []).map((row) => row.org_id as string),
  ]);

  // One statement per organization marks its batch; the status re-check skips
  // any request answered since the read, and only rows it changed are told.
  const staleIdsByOrg = new Map<string, string[]>();
  for (const row of staleRequests ?? []) {
    const orgId = row.org_id as string;
    staleIdsByOrg.set(orgId, [...(staleIdsByOrg.get(orgId) ?? []), row.id as string]);
  }
  const expiredRows: Array<{ id: string; org_id: string; type: string }> = [];
  for (const [orgId, ids] of staleIdsByOrg) {
    const { data: updated, error: updateError } = await db
      .from("shift_requests")
      .update({ status: "expired" })
      .eq("org_id", orgId)
      .in("id", ids)
      .in("status", ["open", "pending_approval"])
      .select("id, org_id, type");
    if (updateError) {
      noteJobProblem("Couldn't mark some shift requests expired.");
      logger.warn(
        { error: updateError, orgId },
        "expire-requests: failed to mark shift_requests expired",
      );
      continue;
    }
    expiredRows.push(...((updated ?? []) as typeof expiredRows));
  }

  const shiftRequestsExpired = expiredRows.length;
  for (const row of expiredRows) {
    // Expired all the same, but nobody in an archived organization is told (F-209).
    if (closedOrgIds.has(row.org_id)) continue;
    const type = row.type;
    if (type !== "pickup" && type !== "swap" && type !== "calloff") continue;
    await dispatchNotificationEvent("expire-requests-cron", {
      action: "shift_request_expired",
      orgId: row.org_id,
      requestId: row.id,
      requestType: type,
    });
  }

  // ── Pass 2: invitations ────────────────────────────────────────────────
  // No status column — pending = neither accepted nor revoked. Re-dispatch is
  // idempotent because the dispatcher dedupes on invitationId metadata, and the
  // lookback keeps long-lapsed invitations out of every later run.
  const { data: staleInvites, error: invSelectError } = await db
    .from("invitations")
    .select("id, org_id, email")
    .lt("expires_at", now)
    .gt("expires_at", new Date(nowMs - INVITATION_LOOKBACK_MS).toISOString())
    .is("accepted_at", null)
    .is("revoked_at", null)
    .order("expires_at", { ascending: true })
    .limit(BATCH_LIMIT);
  if (invSelectError) {
    noteJobProblem("Couldn't read expired invitations.");
    logger.error({ error: invSelectError }, "expire-requests: invitations select failed");
  }

  const closedInviteOrgIds = await archivedOrganizationIds(db, [
    ...(staleInvites ?? []).map((row) => row.org_id as string),
  ]);

  let invitationsExpired = 0;
  for (const row of staleInvites ?? []) {
    if (closedInviteOrgIds.has(row.org_id as string)) continue;
    await dispatchNotificationEvent("expire-requests-cron", {
      action: "invitation_expired",
      orgId: row.org_id as string,
      invitationId: row.id as string,
      inviteeEmail: row.email as string,
    });
    invitationsExpired += 1;
  }

  return NextResponse.json({
    ok: true,
    shiftRequestsExpired,
    invitationsExpired,
  });
}

/** The organizations among `orgIds` that are archived; none when the read fails. */
async function archivedOrganizationIds(
  db: ReturnType<typeof getServiceClient>,
  orgIds: string[],
): Promise<Set<string>> {
  const ids = [...new Set(orgIds)];
  if (ids.length === 0) return new Set();
  const { data, error } = await db
    .from("organizations")
    .select("id")
    .in("id", ids)
    .not("archived_at", "is", null);
  if (error) {
    noteJobProblem("Couldn't check which organizations are archived.");
    logger.warn({ error }, "expire-requests: archived organization read failed");
    return new Set();
  }
  return new Set((data ?? []).map((row) => row.id as string));
}

export const GET = recordedJob("expire-requests", run);
