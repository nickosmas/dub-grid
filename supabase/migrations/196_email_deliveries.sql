-- 196: what became of each email the app sent.
--
-- An email that bounced or was blocked used to be visible only in the email
-- provider's own dashboard. Each send now leaves a row, and the provider's
-- webhook moves it on. The server alone reads and writes it, rows go after 90
-- days, and an organization's go with it.

CREATE UNIQUE INDEX IF NOT EXISTS invitations_org_id_id_key ON public.invitations (org_id, id);

CREATE TABLE IF NOT EXISTS public.email_deliveries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- The provider's own id. Null when it refused the email outright.
  provider_id TEXT UNIQUE,
  recipient TEXT NOT NULL CHECK (recipient = lower(recipient)),
  subject TEXT NOT NULL,
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  invitation_id UUID,
  status TEXT NOT NULL CHECK (status IN (
    'sent', 'delayed', 'delivered', 'failed', 'bounced', 'blocked', 'complained'
  )),
  status_at TIMESTAMPTZ NOT NULL,
  problem TEXT CHECK (char_length(problem) <= 1000),
  sent_at TIMESTAMPTZ NOT NULL,
  -- An invitation's email belongs to the organization that sent it.
  CHECK (invitation_id IS NULL OR org_id IS NOT NULL),
  CONSTRAINT email_deliveries_invitation_id_fkey FOREIGN KEY (org_id, invitation_id)
    REFERENCES public.invitations (org_id, id) ON DELETE SET NULL (invitation_id)
);
CREATE INDEX IF NOT EXISTS idx_email_deliveries_sent
  ON public.email_deliveries (sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_deliveries_org_sent
  ON public.email_deliveries (org_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_deliveries_recipient
  ON public.email_deliveries (recipient, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_deliveries_invitation
  ON public.email_deliveries (invitation_id, sent_at DESC) WHERE invitation_id IS NOT NULL;

ALTER TABLE public.email_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_deliveries FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_deliveries TO service_role;
COMMENT ON TABLE public.email_deliveries IS
  'One row for each email the app sent, with the last thing the email provider said about it.';

-- The provider repeats events and may send them out of order, and one can
-- arrive before the send itself is recorded. So a row only ever moves forward,
-- and whichever call comes first makes it.
CREATE OR REPLACE FUNCTION public.record_email_delivery(
  p_provider_id TEXT,
  p_recipient TEXT,
  p_subject TEXT,
  p_status TEXT,
  p_status_at TIMESTAMPTZ,
  p_sent_at TIMESTAMPTZ,
  p_problem TEXT DEFAULT NULL,
  p_org_id UUID DEFAULT NULL,
  p_invitation_id UUID DEFAULT NULL
) RETURNS VOID
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  INSERT INTO public.email_deliveries AS kept (
    provider_id, recipient, subject, status, status_at, sent_at, problem, org_id, invitation_id
  ) VALUES (
    p_provider_id, lower(p_recipient), p_subject, p_status, p_status_at, p_sent_at,
    left(p_problem, 1000), p_org_id, p_invitation_id
  )
  ON CONFLICT (provider_id) DO UPDATE SET
    org_id = COALESCE(kept.org_id, EXCLUDED.org_id),
    invitation_id = COALESCE(kept.invitation_id, EXCLUDED.invitation_id);

  WITH steps AS (
    SELECT ARRAY[
      'sent', 'delayed', 'delivered', 'failed', 'bounced', 'blocked', 'complained'
    ] AS list
  )
  UPDATE public.email_deliveries AS kept
  SET status = p_status, status_at = p_status_at, problem = left(p_problem, 1000)
  FROM steps
  WHERE kept.provider_id = p_provider_id
    AND array_position(steps.list, p_status) > array_position(steps.list, kept.status);
$$;
REVOKE ALL ON FUNCTION public.record_email_delivery(
  TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, UUID, UUID
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_email_delivery(
  TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, UUID, UUID
) TO service_role;
