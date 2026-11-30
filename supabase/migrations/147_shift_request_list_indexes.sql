-- 147: Index the shift-request list (F-172).
--
-- The list reads an organization's requests newest first, often narrowed to a
-- shift-date window that matches either the requester's or the target's day.
-- Only (org_id, status) and per-person indexes existed, so the sort and the
-- date window read every request the organization ever made.

CREATE INDEX IF NOT EXISTS idx_shift_requests_org_created
  ON public.shift_requests (org_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_shift_requests_org_requester_date
  ON public.shift_requests (org_id, requester_shift_date);

CREATE INDEX IF NOT EXISTS idx_shift_requests_org_target_date
  ON public.shift_requests (org_id, target_shift_date)
  WHERE target_shift_date IS NOT NULL;
