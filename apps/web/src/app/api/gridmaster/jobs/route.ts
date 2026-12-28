import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { PLATFORM_JOBS } from "@/features/gridmaster/platform-jobs";
import { JOB_RUN_COLUMNS, latestJobRuns, toJobRun } from "@/features/gridmaster/server/job-runs";
import { requirePlatformPermission } from "@/lib/api-auth";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

const RUNS_SHOWN = 50;

/** GET: the last run of every job, or with `?job=` that job's runs, newest first. */
export async function GET(req: NextRequest) {
  const auth = await requirePlatformPermission(req, "health.read");
  if ("response" in auth) return auth.response;

  const job = req.nextUrl.searchParams.get("job");
  if (job !== null && !PLATFORM_JOBS.some(({ key }) => key === job)) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  try {
    const db = getServiceClient();
    if (job === null) return NextResponse.json({ jobs: await latestJobRuns(db) });

    const { data, error } = await db
      .from("platform_job_runs")
      .select(JOB_RUN_COLUMNS)
      .eq("job", job)
      .order("started_at", { ascending: false })
      .limit(RUNS_SHOWN);
    if (error) throw error;
    return NextResponse.json({ runs: (data ?? []).map(toJobRun) });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "gridmaster-jobs" } });
    logger.error({ error }, "Failed to load job runs");
    return NextResponse.json(
      { error: "Couldn't load the jobs. Refresh and try again." },
      { status: 500 },
    );
  }
}
