-- 198: a person's request for a copy of their data, or for its deletion.
--
-- The Privacy Policy lets anyone ask for either. Each request is now a row with
-- the day it is due, so none is forgotten. A request outlives the account, so
-- it names one without a link, and an erasure blanks the name and email here
-- too. The server alone reads and writes it.

CREATE TABLE IF NOT EXISTS public.data_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('copy', 'erase')),
  user_id UUID NOT NULL,
  email TEXT CHECK (email = lower(email)),
  name TEXT,
  requested_on DATE NOT NULL,
  -- Within a month suits every privacy law our customers' staff can rely on.
  due_on DATE GENERATED ALWAYS AS (requested_on + 30) STORED,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  opened_by UUID NOT NULL,
  -- When someone last downloaded the copy.
  copied_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'refused')),
  closed_at TIMESTAMPTZ,
  closed_by UUID,
  note TEXT CHECK (char_length(note) <= 500),
  CHECK ((status = 'open') = (closed_at IS NULL)),
  CHECK (status <> 'refused' OR note IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_data_requests_one_open
  ON public.data_requests (user_id, kind) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_data_requests_user
  ON public.data_requests (user_id, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_requests_due
  ON public.data_requests (due_on) WHERE status = 'open';

ALTER TABLE public.data_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_requests FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.data_requests TO service_role;
COMMENT ON TABLE public.data_requests IS
  'One row for each request for a copy of a person''s data or its deletion, with the day it is due.';

-- Erases what is left of someone whose account is already gone: the names on the
-- staff records it had, and the record kept of it. A staff record that someone
-- has signed in with again belongs to their new account, which is erased on its
-- own. A terminated account keeps its email, which is what blocks it.
CREATE OR REPLACE FUNCTION public.erase_deleted_account(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.employees AS staff
  SET first_name = 'Deleted', last_name = 'User', email = '', phone = '', contact_notes = ''
  FROM public.deleted_accounts AS gone
  CROSS JOIN LATERAL jsonb_to_recordset(gone.organizations) AS place("orgId" UUID, "employeeId" UUID)
  WHERE gone.user_id = p_user_id
    AND staff.id = place."employeeId"
    AND staff.org_id = place."orgId"
    AND staff.user_id IS NULL;

  UPDATE public.audit_log
  SET actor_email = NULL, ip_address = NULL, user_agent = NULL
  WHERE actor_id = p_user_id;
  UPDATE public.audit_log_private
  SET actor_email = NULL, ip_address = NULL, user_agent = NULL
  WHERE actor_id = p_user_id;

  UPDATE public.deleted_accounts
  SET first_name = NULL,
      last_name = NULL,
      email = CASE WHEN terminated_at IS NULL THEN NULL ELSE email END,
      erased_at = now()
  WHERE user_id = p_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.erase_deleted_account(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erase_deleted_account(UUID) TO service_role;
