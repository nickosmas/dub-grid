-- A request runs until its shift starts (owner, 2026-12-24). It used to end 72
-- hours after it was asked, or at its shift's start if that came first, so
-- asking weeks ahead gave people three days to answer. A swap ends when the
-- earlier of its two shifts starts.

-- When a request about this shift ends: at its start, or, for a shift with no
-- set hours, at the end of its day where the organization is.
CREATE OR REPLACE FUNCTION public.shift_request_ends_at(
  p_org_id UUID,
  p_shift_date DATE,
  p_state JSONB
) RETURNS TIMESTAMPTZ
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT COALESCE(
    public.shift_request_starts_at(p_org_id, p_shift_date, p_state),
    (p_shift_date + 1)::TIMESTAMP AT TIME ZONE COALESCE(
      (SELECT timezone FROM public.organizations WHERE id = p_org_id), 'UTC'
    )
  );
$$;
REVOKE ALL ON FUNCTION public.shift_request_ends_at(UUID, DATE, JSONB)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.shift_request_expires_at_shift_start()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  -- LEAST skips a NULL: the other shift of a request that isn't a swap. The
  -- table requires expiry after creation.
  NEW.expires_at := GREATEST(
    LEAST(
      NEW.expires_at,
      public.shift_request_ends_at(NEW.org_id, NEW.requester_shift_date, NEW.requester_state),
      CASE WHEN NEW.type = 'swap' THEN
        public.shift_request_ends_at(NEW.org_id, NEW.target_shift_date, NEW.target_state)
      END
    ),
    NEW.created_at + INTERVAL '1 second'
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.shift_request_expires_at_shift_start()
  FROM PUBLIC, anon, authenticated;

-- No limit of its own: the trigger brings it down to the shift.
ALTER TABLE public.shift_requests ALTER COLUMN expires_at SET DEFAULT 'infinity';

-- Requests still waiting run until their shift too. One already out of time
-- stays that way for the sweeper to close.
UPDATE public.shift_requests
SET expires_at = GREATEST(
  LEAST(
    public.shift_request_ends_at(org_id, requester_shift_date, requester_state),
    CASE WHEN type = 'swap' THEN
      public.shift_request_ends_at(org_id, target_shift_date, target_state)
    END
  ),
  created_at + INTERVAL '1 second'
)
WHERE status IN ('open', 'pending_approval')
  AND expires_at > now();
