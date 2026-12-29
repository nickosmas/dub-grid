import { after, NextRequest, NextResponse } from "next/server";
import { auditOrigin } from "@/lib/audit/origin";
import { writeAuditLog } from "@/lib/audit/write";
import { z } from "zod";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import { fetchShiftChangeResolvers } from "@/app/api/shared/schedule";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { validateCsrfOrigin } from "@/lib/csrf";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import {
  fetchPendingNotePublishChanges,
  fetchScheduleDraftBreakdown,
  publishScheduleDirect,
  recordNotePublishChanges,
} from "@/lib/server/schedule-draft-safety";
import logger from "@/lib/logger";
import { notifyPublishedShiftChanges } from "@/features/notifications/server/publish-alerts";
import * as Sentry from "@/lib/sentry";
import { API_ERRORS } from "@dubgrid/client-errors";
import { addDaysToIsoDate } from "@dubgrid/schedule-core";
import { fetchOrgToday } from "@/features/employees/server/org-today";

export const dynamic = "force-dynamic";
// Past the database's own 55 seconds for a publish (F-310).
export const maxDuration = 60;

const PAST_PERIOD_ERROR =
  "These days have passed, so their drafts can't be published. Discard them, and use Correct this day to change a past day.";

const bodySchema = z.object({
  orgId: z.guid(),
  startDate: z.string(),
  endDate: z.string(),
});

/**
 * POST /api/shifts/publish
 * Server-side schedule publish with permission validation.
 */
export async function POST(req: NextRequest) {
  // ── CSRF: validate Origin header ──────────────────────────────────
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  // ── Auth check ────────────────────────────────────────────────────
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;
  const { user } = auth;

  // ── Rate limit by user ID ─────────────────────────────────────────
  const { limited, reset, misconfigured } = await checkRateLimit(apiLimiter, user.id);
  if (misconfigured) {
    return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
  }
  if (limited) {
    return NextResponse.json(
      { error: API_ERRORS.RATE_LIMITED },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds(reset)) } },
    );
  }

  // ── Input validation ──────────────────────────────────────────────
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const { orgId: requestedOrgId, startDate, endDate } = parsed.data;

  try {
    // ── Permission check ──────────────────────────────────────────────
    const orgAuth = await requireOrgPermissions(
      req,
      requestedOrgId,
      (permissions) =>
        permissions.isGridmaster || permissions.isSuperAdmin || permissions.canPublishSchedule,
      { actor: user, gridmasterNeedsImpersonation: true },
    );
    if ("response" in orgAuth) {
      return orgAuth.response;
    }
    const serviceClient = orgAuth.serviceClient;
    // Effective organization: a sandboxed caller publishes the sandbox.
    const orgId = orgAuth.orgId;

    // A day before today changes only through Correct this day (F-253):
    // publish_schedule refuses a wholly past period and, for one that starts
    // earlier, discards the drafts before today and publishes from today on.
    const today = await fetchOrgToday(serviceClient, orgId);
    if (endDate < today) {
      return NextResponse.json({ error: PAST_PERIOD_ERROR }, { status: 409 });
    }
    const publishStart = startDate < today ? today : startDate;
    const discardedPastChanges =
      startDate < today
        ? (
            await fetchScheduleDraftBreakdown({
              orgId,
              startDate,
              endDate: addDaysToIsoDate(today, -1),
              serviceClient,
            })
          ).totalChanges
        : 0;

    // Snapshot the breakdown about to be published, for the audit log + client
    // response. Must read BEFORE publishScheduleDirect: that RPC consumes the
    // draft snapshots, so a post-publish read would show ~zero changes.
    const publishedSummary = await fetchScheduleDraftBreakdown({
      orgId,
      startDate: publishStart,
      endDate,
      serviceClient,
    });

    // Same reason as the breakdown above: the RPC promotes draft notes and
    // deletes the removed ones, so the note history has to be read first.
    const pendingNoteChanges = await fetchPendingNotePublishChanges({
      orgId,
      startDate: publishStart,
      endDate,
      serviceClient,
    });

    // ── Execute publish ─────────────────────────────────────────────
    const publishHistoryId = await publishScheduleDirect({
      orgId,
      startDate: publishStart,
      endDate,
      actorId: user.id,
      client: serviceClient,
    });

    // Note history is written here rather than in publish_schedule: an RPC edit
    // never reaches a provisioned database without a full reset. A failure to
    // record it must not fail a publish that already committed.
    if (publishHistoryId) {
      try {
        await recordNotePublishChanges({
          orgId,
          publishHistoryId,
          changes: pendingNoteChanges,
          serviceClient,
        });
      } catch (noteHistoryError) {
        Sentry.captureException(noteHistoryError, {
          extra: { context: "shifts/publish/noteHistory", orgId },
        });
        logger.error({ error: noteHistoryError, orgId }, "Publishing note history failed");
      }
    }

    await writeAuditLog(serviceClient, {
      ...(await auditOrigin()),
      org_id: orgId,
      actor_id: user.id,
      actor_email: user.email ?? null,
      action: "schedule.published",
      resource_type: "schedule",
      resource_id: orgId,
      details: {
        startDate: publishStart,
        endDate,
        summary: publishedSummary,
        // The activity log reads each person's changed days through this.
        ...(publishHistoryId ? { publishHistoryId } : {}),
        ...(discardedPastChanges > 0 ? { discardedPastChanges } : {}),
      },
    });

    // Each changed person's alert is sent after the response, so a slow send
    // never holds up a publish that has already committed (item 46e).
    if (publishHistoryId) {
      after(() =>
        notifyPublishedShiftChanges({
          serviceClient,
          orgId,
          publishHistoryId,
          actorId: user.id,
          loadResolvers: () => fetchShiftChangeResolvers(serviceClient, orgId),
        }),
      );
    }

    return NextResponse.json({ success: true, summary: publishedSummary, discardedPastChanges });
  } catch (err) {
    Sentry.captureException(err, {
      extra: { context: "shifts/publish", orgId: requestedOrgId },
    });
    logger.error({ error: err, orgId: requestedOrgId }, "Schedule publish failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}
