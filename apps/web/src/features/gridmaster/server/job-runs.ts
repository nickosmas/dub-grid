import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import type { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bearerMatchesSecret } from "@/lib/cron-auth";
import { serverEnv } from "@/lib/env.server";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";
import {
  PLATFORM_JOBS,
  jobDueBy,
  jobNeedsAttention,
  type JobOutcome,
  type PlatformJob,
  type PlatformJobKey,
  type PlatformJobRun,
} from "../platform-jobs";
import { notifyPlatformTeam } from "./owner-alerts";

const MINUTE_MS = 60_000;
/** Longer than any job is allowed to run, so a row still open has stopped. */
const STOPPED_AFTER_MS = 15 * MINUTE_MS;
const KEPT_MS = 90 * 24 * 60 * MINUTE_MS;
const PROBLEM_LENGTH = 1000;
const UNIQUE_VIOLATION = "23505";
export const JOB_RUN_COLUMNS = "id, job, started_at, finished_at, outcome, counts, problem";

const problemsOfRun = new AsyncLocalStorage<string[]>();

/**
 * Says that part of the running job failed. A job carries on past a failed
 * step, and without this its run would read as if everything had worked.
 */
export function noteJobProblem(problem: string): void {
  const problems = problemsOfRun.getStore();
  if (problems && !problems.includes(problem)) problems.push(problem);
}

export function toJobRun(row: Record<string, unknown>): PlatformJobRun {
  return {
    id: Number(row.id),
    job: row.job as string,
    startedAt: row.started_at as string,
    finishedAt: (row.finished_at as string | null) ?? null,
    outcome: row.outcome as JobOutcome,
    counts: (row.counts as Record<string, number> | null) ?? {},
    problem: (row.problem as string | null) ?? null,
  };
}

/** What a job's answer says about its run. */
export function readJobAnswer(
  status: number,
  body: unknown,
  problems: readonly string[],
): Pick<PlatformJobRun, "outcome" | "counts" | "problem"> {
  const answer = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const counts = Object.fromEntries(
    Object.entries(answer).filter(
      (entry): entry is [string, number] => typeof entry[1] === "number",
    ),
  );
  if (problems.length > 0 || status >= 400) {
    const problem = problems.join(" ") || `It answered with error ${status}.`;
    return { outcome: "failed", counts, problem: problem.slice(0, PROBLEM_LENGTH) };
  }
  return { outcome: answer.skipped === true ? "skipped" : "worked", counts, problem: null };
}

async function latestRun(
  db: SupabaseClient,
  job: string,
  beforeId?: number,
): Promise<PlatformJobRun | null> {
  let query = db.from("platform_job_runs").select(JOB_RUN_COLUMNS).eq("job", job);
  if (beforeId !== undefined) query = query.neq("id", beforeId);
  const { data, error } = await query
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? toJobRun(data) : null;
}

/** The last run of every job. */
export async function latestJobRuns(db: SupabaseClient) {
  return Promise.all(
    PLATFORM_JOBS.map(async ({ key }) => ({ key, latest: await latestRun(db, key) })),
  );
}

async function alertJobProblem(db: SupabaseClient, job: PlatformJob, message: string) {
  const { label } = job;
  await notifyPlatformTeam(db, "engineering", {
    type: "platform_job_problem",
    title: `${label} needs attention`,
    message,
    metadata: { job: job.key, actionUrl: "/gridmaster?page=platform", actionLabel: "Open jobs" },
    email: { intro: message, closing: "Open Features and jobs in Gridmaster to see its runs." },
  });
}

async function closeStoppedRuns(db: SupabaseClient, now: Date): Promise<void> {
  const { data, error } = await db
    .from("platform_job_runs")
    .update({
      outcome: "failed",
      finished_at: now.toISOString(),
      problem: "It stopped before it finished.",
    })
    .eq("outcome", "running")
    .lt("started_at", new Date(now.getTime() - STOPPED_AFTER_MS).toISOString())
    .select("job");
  if (error) throw error;
  for (const key of new Set((data ?? []).map((row) => row.job as string))) {
    const job = PLATFORM_JOBS.find((entry) => entry.key === key);
    if (job) await alertJobProblem(db, job, `${job.label} stopped before it finished.`);
  }
}

/** A job added after recording began is due from its own first day. */
const firstDay = ({ since }: PlatformJob, recordingBegan: string): string =>
  since && Date.parse(since) > Date.parse(recordingBegan) ? since : recordingBegan;

async function recordMissedRuns(
  db: SupabaseClient,
  running: PlatformJobKey,
  now: Date,
): Promise<void> {
  const { data: first, error } = await db
    .from("platform_job_runs")
    .select("started_at")
    .order("started_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!first) return;

  for (const job of PLATFORM_JOBS) {
    if (job.key === running) continue;
    const last = await latestRun(db, job.key);
    if (last?.outcome === "missed") continue;
    // A job nothing has recorded yet is due from when recording began.
    const due = jobDueBy(job, last?.startedAt ?? firstDay(job, first.started_at as string));
    if (due > now) continue;
    const { error: insertError } = await db.from("platform_job_runs").insert({
      job: job.key,
      started_at: due.toISOString(),
      outcome: "missed",
      problem: "It was due and never started.",
    });
    if (insertError?.code === UNIQUE_VIOLATION) continue;
    if (insertError) throw insertError;
    await alertJobProblem(db, job, `${job.label} was due and never started.`);
  }
}

/**
 * Looks at every other job after one has run. Vercel starts them all, and a
 * GitHub workflow runs the hourly ones a few times a day, so each service
 * notices when the other stops.
 */
export async function checkJobs(
  db: SupabaseClient,
  running: PlatformJobKey,
  now = new Date(),
): Promise<void> {
  await closeStoppedRuns(db, now);
  await recordMissedRuns(db, running, now);
  const { error } = await db
    .from("platform_job_runs")
    .delete()
    .lt("started_at", new Date(now.getTime() - KEPT_MS).toISOString());
  if (error) throw error;
}

/** Keeping the record never stops a job from doing its work. */
async function quietly<T>(job: string, step: () => Promise<T>): Promise<T | null> {
  try {
    return await step();
  } catch (error) {
    logger.error({ error, job }, "recording a job run failed");
    return null;
  }
}

/** Wraps a job's handler so each run it is allowed to make is recorded. */
export function recordedJob(
  key: PlatformJobKey,
  handler: (req: NextRequest) => Promise<NextResponse>,
): (req: NextRequest) => Promise<NextResponse> {
  return async (req) => {
    const secret = serverEnv?.CRON_SECRET;
    // The handler turns these away itself; a refused call is not a run.
    if (!secret || !bearerMatchesSecret(req.headers.get("authorization"), secret)) {
      return handler(req);
    }

    const db = getServiceClient();
    const id = await quietly(key, async () => {
      const { data, error } = await db
        .from("platform_job_runs")
        .insert({ job: key })
        .select("id")
        .single();
      if (error) throw error;
      return Number(data.id);
    });

    const problems: string[] = [];
    const finish = (result: Pick<PlatformJobRun, "outcome" | "counts" | "problem">) =>
      quietly(key, async () => {
        if (id === null) return;
        const { error } = await db
          .from("platform_job_runs")
          .update({ ...result, finished_at: new Date().toISOString() })
          .eq("id", id);
        if (error) throw error;
        if (result.outcome === "failed") {
          // Told once, not every hour until it is fixed.
          const before = await latestRun(db, key, id);
          const job = PLATFORM_JOBS.find((entry) => entry.key === key);
          if (job && !jobNeedsAttention(before)) {
            await alertJobProblem(db, job, `${job.label} failed. ${result.problem}`);
          }
        }
        await checkJobs(db, key);
      });

    let response: NextResponse;
    try {
      response = await problemsOfRun.run(problems, () => handler(req));
    } catch (error) {
      await finish(readJobAnswer(500, null, [...problems, "It stopped on an unexpected error."]));
      throw error;
    }
    const body = await response
      .clone()
      .json()
      .catch(() => null);
    await finish(readJobAnswer(response.status, body, problems));
    return response;
  };
}
