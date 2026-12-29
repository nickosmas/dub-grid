import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { getServiceClient } from "@/lib/supabase-service";
import { chunkIds } from "@/features/notifications/server/contact-eligibility";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { serverEnv } from "@/lib/env.server";
import { bearerMatchesSecret } from "@/lib/cron-auth";
import { noteJobProblem, recordedJob } from "@/features/gridmaster/server/job-runs";
import { runOwnerDigest } from "@/features/gridmaster/server/owner-digest";
import { REPEAT_GUARD_NOTIFICATION_TYPES } from "@/features/notifications/server/events";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DAY_MS = 24 * 60 * 60 * 1000;
export const ALERT_RETENTION_DAYS = 180;
export const EMAIL_RECORD_RETENTION_DAYS = 90;
const BATCH_SIZE = 500;
/** A run's share of work per kind, so one run stays inside its time limit. */
const MAX_BATCHES = 20;

type Db = ReturnType<typeof getServiceClient>;
type Kind = "alerts" | "emails";

const GUARDED = `(${REPEAT_GUARD_NOTIFICATION_TYPES.join(",")})`;

function dueIds(db: Db, kind: Kind, now: number) {
  const days = kind === "alerts" ? ALERT_RETENTION_DAYS : EMAIL_RECORD_RETENTION_DAYS;
  const cutoff = new Date(now - days * DAY_MS).toISOString();
  const query = db
    .from("notifications")
    .select("id")
    .eq("channel", kind === "alerts" ? "in_app" : "email")
    .lt("created_at", cutoff)
    .not("type", "in", GUARDED);
  // An unread alert is kept however old: nobody has seen it yet.
  return (kind === "alerts" ? query.or("read_at.not.is.null,archived_at.not.is.null") : query)
    .order("created_at", { ascending: true })
    .limit(BATCH_SIZE);
}

async function prune(db: Db, kind: Kind, now: number): Promise<number> {
  let deleted = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const { data, error } = await dueIds(db, kind, now);
    if (error) throw error;
    const ids = ((data ?? []) as Array<{ id: string }>).map((row) => row.id);
    if (ids.length === 0) break;
    for (const chunk of chunkIds(ids)) {
      const { error: deleteError } = await db.from("notifications").delete().in("id", chunk);
      if (deleteError) throw deleteError;
    }
    deleted += ids.length;
    if (ids.length < BATCH_SIZE) break;
  }
  return deleted;
}

/**
 * Runs daily via the vercel.json crons block (F-143). Read and archived
 * alerts go after 180 days and email records after 90; unread alerts and the
 * alerts that stop a repeat are kept. The activity log is the lasting record.
 * The database copies what a legal hold needs as it goes (migration 205).
 * It also sends the Owners' reminders and weekly summary, on the same schedule.
 */
async function run(req: NextRequest) {
  const secret = serverEnv?.CRON_SECRET;
  if (!secret) {
    logger.error("CRON_SECRET not configured; refusing to run prune-notifications");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!bearerMatchesSecret(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: API_ERRORS.UNAUTHORIZED }, { status: 401 });
  }
  const db = getServiceClient();
  // Before the switch below, which people under an Owner can turn off.
  try {
    await runOwnerDigest(db, new Date());
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "owner-digest" } });
    noteJobProblem("Couldn't send the Owners' summary.");
    logger.error({ error }, "prune-notifications: Owner digest failed");
  }

  if (!(await isFeatureEnabled("cron_prune_notifications"))) {
    return NextResponse.json({ ok: true, skipped: true, reason: "disabled" });
  }

  const now = Date.now();
  try {
    const alerts = await prune(db, "alerts", now);
    const emails = await prune(db, "emails", now);
    const { count, error } = await db
      .from("email_deliveries")
      .delete({ count: "exact" })
      .lt("sent_at", new Date(now - EMAIL_RECORD_RETENTION_DAYS * DAY_MS).toISOString());
    if (error) throw error;
    return NextResponse.json({ ok: true, alerts, emails, deliveries: count ?? 0 });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "prune-notifications" } });
    logger.error({ error }, "prune-notifications: failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}

export const GET = recordedJob("prune-notifications", run);
