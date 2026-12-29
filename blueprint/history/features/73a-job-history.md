# 73a. Job history

Shipped 2026-12-28. Migration 195.

- Every background job is wrapped in `recordedJob`, which writes one row to
  `platform_job_runs`: when it ran, whether it worked, what it did, and what
  went wrong. Keeping the record never stops a job.
- A failed step inside a job calls `noteJobProblem`, so a job that carries on
  past it still reads as failed.
- After each run the other jobs are checked. One that was due and never started
  is recorded as missed, and one still open after 15 minutes as stopped. An
  hourly job gets 4 hours and a daily one 28. The daily jobs (Vercel) and the
  hourly ones (GitHub Actions) are started by different services, so each
  notices when the other stops. If both stop, nothing notices.
- Owners and Engineering are told once, when a job starts failing or is missed.
- Features and jobs shows each job's last run and opens its last 50. Home lists
  a failed or missed job under Needs attention. Rows are kept 90 days.
- No cron schedule changed.
