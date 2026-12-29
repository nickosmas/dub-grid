import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { recordedJob } from "@/features/gridmaster/server/job-runs";
import { bearerMatchesSecret } from "@/lib/cron-auth";
import { serverEnv } from "@/lib/env.server";
import { isFeatureEnabled } from "@/lib/feature-flags";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** When a run asks for no more, which leaves the last batch time to finish. */
const STOP_AFTER_MS = 40_000;

/**
 * Runs daily via the vercel.json crons block. Removes IP addresses, browsers and
 * DubGrid team details from old records once they are due. What is due, and what
 * a legal hold keeps, is decided in the database (migration 204).
 */
async function run(req: NextRequest) {
  const secret = serverEnv?.CRON_SECRET;
  if (!secret) {
    logger.error("CRON_SECRET not configured; refusing to run remove-old-details");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!bearerMatchesSecret(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: API_ERRORS.UNAUTHORIZED }, { status: 401 });
  }
  if (!(await isFeatureEnabled("cron_remove_old_details"))) {
    return NextResponse.json({ ok: true, skipped: true, reason: "disabled" });
  }

  const started = Date.now();
  const totals: Record<string, number> = {};
  try {
    const db = getServiceClient();
    for (;;) {
      const { data, error } = await db.rpc("remove_due_personal_details");
      if (error) throw error;
      const { more, ...counts } = data as { more: boolean } & Record<string, number>;
      for (const [key, count] of Object.entries(counts)) totals[key] = (totals[key] ?? 0) + count;
      // What is left waits for tomorrow's run.
      if (!more || Date.now() - started > STOP_AFTER_MS) break;
    }
    return NextResponse.json({ ok: true, ...totals });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "remove-old-details" } });
    logger.error({ error, totals }, "remove-old-details: failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED, ...totals }, { status: 500 });
  }
}

export const GET = recordedJob("remove-old-details", run);
