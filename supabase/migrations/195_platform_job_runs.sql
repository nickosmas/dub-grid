-- 195: what each background job did, every time it ran.
--
-- A job that failed or never ran used to be visible only in server logs. Each
-- run now leaves a row, and so does each run that should have happened and
-- didn't, so the DubGrid team can see it and is told once. The server alone
-- reads and writes it, and rows go after 90 days.

CREATE TABLE IF NOT EXISTS public.platform_job_runs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job TEXT NOT NULL CHECK (job ~ '^[a-z][a-z0-9-]{1,62}$'),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  outcome TEXT NOT NULL DEFAULT 'running'
    CHECK (outcome IN ('running', 'worked', 'failed', 'skipped', 'missed')),
  counts JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(counts) = 'object'),
  problem TEXT CHECK (char_length(problem) <= 1000)
);
CREATE INDEX IF NOT EXISTS idx_platform_job_runs_job_started
  ON public.platform_job_runs (job, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_job_runs_started
  ON public.platform_job_runs (started_at);
-- A missed run is recorded at the moment it was due, so two checks at once
-- can't both record it, and only the one that did sends the alert.
CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_job_runs_missed_once
  ON public.platform_job_runs (job, started_at) WHERE outcome = 'missed';

ALTER TABLE public.platform_job_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_job_runs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_job_runs TO service_role;
COMMENT ON TABLE public.platform_job_runs IS
  'One row for each run of a background job, and for each run that was due and did not happen.';

-- From 185, with the alert for a job that failed or did not run.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'impersonation_start', 'impersonation_end', 'system',
  'shift_change', 'schedule_published', 'shift_request_new',
  'shift_request_approved', 'shift_request_rejected', 'shift_request_expired',
  'recurring_shift_updated', 'shift_series_updated',
  'schedule_note_published', 'recurring_schedules_applied',
  'invitation_received', 'invitation_accepted', 'invitation_revoked',
  'invitation_resent', 'invitation_expired',
  'membership_removed', 'admin_permissions_changed', 'member_dept_changed',
  'employee_created', 'employee_status_changed', 'employee_profile_changed',
  'org_settings_changed', 'org_suspended', 'org_unsuspended',
  'billing_subscription_changed', 'billing_payment_failed',
  'billing_payment_succeeded',
  'billing_trial_ending_soon', 'billing_trial_expired',
  'billing_access_locked',
  'security_email_changed', 'security_password_changed',
  'security_mfa_changed', 'security_new_device', 'security_session_revoked',
  'security_team_changed', 'platform_weekly_summary', 'platform_job_problem',
  'org_created', 'org_trial_started', 'org_archived', 'org_restored',
  'org_subscription_converted', 'org_subscription_canceled', 'org_payment_failed'
)) NOT VALID;
ALTER TABLE public.notifications VALIDATE CONSTRAINT notifications_type_check;
