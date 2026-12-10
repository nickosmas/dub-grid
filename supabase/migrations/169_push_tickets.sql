-- 169: Push tickets kept until Expo's receipt is read (F-273).
--
-- Expo answers a push with a ticket and reports whether it reached the device
-- later, in a receipt. Nothing read the receipts, so a token for an uninstalled
-- app was sent to forever and a failed delivery went unseen. Each ticket is
-- kept here until the hourly receipt check reads it, and for a day at most.
-- Only the server reads or writes it.

CREATE TABLE IF NOT EXISTS public.mobile_push_tickets (
  ticket_id text PRIMARY KEY,
  expo_push_token text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mobile_push_tickets_created_at_idx
  ON public.mobile_push_tickets (created_at);

ALTER TABLE public.mobile_push_tickets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.mobile_push_tickets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.mobile_push_tickets TO service_role;
