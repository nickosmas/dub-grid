/** The background jobs, how often each is due, and how a run reads in Gridmaster. */

const HOUR_MS = 3_600_000;

export interface PlatformJob {
  key: string;
  label: string;
  every: "hour" | "day";
  /** The switch that turns it off, or null for a job that is always on. */
  switchKey: string | null;
  /** When a job added later was first due to exist, so it isn't missed before its first run. */
  since?: string;
}

export const PLATFORM_JOBS = [
  {
    key: "trial-expiry",
    label: "Trial Expiry Reminders",
    every: "day",
    switchKey: "cron_trial_expiry",
  },
  {
    key: "expire-requests",
    label: "Expired Requests and Invitations",
    every: "hour",
    switchKey: "cron_expire_requests",
  },
  {
    key: "return-from-away",
    label: "Planned Status Changes",
    every: "day",
    switchKey: "cron_return_from_away",
  },
  {
    key: "purge-archived-organizations",
    label: "Archived Organization Deletion",
    every: "day",
    switchKey: "cron_purge_archived_orgs",
  },
  {
    key: "delete-unused-accounts",
    label: "Unused Account Deletion",
    every: "day",
    switchKey: "cron_unused_accounts",
    since: "2026-12-31T00:00:00Z",
  },
  {
    key: "sandbox-cleanup",
    label: "Practice Mode Cleanup",
    every: "day",
    switchKey: "cron_sandbox_cleanup",
  },
  {
    key: "prune-notifications",
    label: "Old Alert Cleanup",
    every: "day",
    switchKey: "cron_prune_notifications",
  },
  {
    key: "remove-old-details",
    label: "Old Personal Detail Removal",
    every: "day",
    switchKey: "cron_remove_old_details",
    since: "2026-12-31T00:00:00Z",
  },
  { key: "push-receipts", label: "Phone Alert Delivery Check", every: "hour", switchKey: null },
] as const satisfies readonly PlatformJob[];

export type PlatformJobKey = (typeof PLATFORM_JOBS)[number]["key"];

/** GitHub often starts an hourly job late or skips one, so it gets several hours. */
const ALLOWED_GAP_MS = { hour: 4 * HOUR_MS, day: 28 * HOUR_MS } as const;

/** When a job counts as missed, given when it last started. */
export function jobDueBy(job: PlatformJob, lastStartedAt: string): Date {
  return new Date(Date.parse(lastStartedAt) + ALLOWED_GAP_MS[job.every]);
}

export type JobOutcome = "running" | "worked" | "failed" | "skipped" | "missed";

export interface PlatformJobRun {
  id: number;
  job: string;
  startedAt: string;
  finishedAt: string | null;
  outcome: JobOutcome;
  counts: Record<string, number>;
  problem: string | null;
}

export interface PlatformJobStatus {
  key: string;
  latest: PlatformJobRun | null;
}

export const JOB_OUTCOMES: Record<
  JobOutcome,
  { label: string; tone: "success" | "danger" | "neutral" }
> = {
  worked: { label: "Worked", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  missed: { label: "Didn't run", tone: "danger" },
  running: { label: "Running", tone: "neutral" },
  skipped: { label: "Skipped", tone: "neutral" },
};

export const jobNeedsAttention = (run: Pick<PlatformJobRun, "outcome"> | null): boolean =>
  run?.outcome === "failed" || run?.outcome === "missed";

/** "shiftRequestsExpired" as "Shift requests expired". */
function countLabel(key: string): string {
  const words = key.replace(/([A-Z])/g, " $1").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What a run got done, leaving out everything it had none of. */
export function describeJobCounts(counts: Record<string, number>): string {
  const lines = Object.entries(counts)
    .filter(([, value]) => value > 0)
    .map(([key, value]) => `${countLabel(key)}: ${value.toLocaleString("en-US")}`);
  return lines.join(", ") || "Nothing to do";
}
