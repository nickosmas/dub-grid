-- 205: A legal hold also keeps alerts and the records of emails sent.
--
-- Owner decision, 2026-12-29. Read alerts go after 180 days and email records
-- after 90. While a hold is open, one about its person or organization is copied
-- here as it is deleted, whatever deletes it. The original still goes on time:
-- an alert that stayed in someone's list would tell them about the hold.

-- Whose address it was, so changing an email doesn't separate a person from
-- what was sent to the old one. Not a link: the record outlives the account.
ALTER TABLE public.email_deliveries ADD COLUMN user_id UUID;

CREATE FUNCTION public.name_email_recipient()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  -- The notice of a change goes to an address that is no longer anyone's.
  NEW.user_id := COALESCE(
    (SELECT id FROM auth.users WHERE email = NEW.recipient LIMIT 1),
    (SELECT earlier.user_id FROM public.email_deliveries AS earlier
      WHERE earlier.recipient = NEW.recipient AND earlier.user_id IS NOT NULL
      ORDER BY earlier.sent_at DESC LIMIT 1)
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.name_email_recipient() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER name_email_recipient
  BEFORE INSERT ON public.email_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.name_email_recipient();

UPDATE public.email_deliveries AS delivery SET user_id = account.id
  FROM auth.users AS account
 WHERE account.email = delivery.recipient;

CREATE TABLE public.legal_hold_records (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('notifications', 'email_deliveries')),
  user_id UUID,
  org_id UUID,
  record JSONB NOT NULL,
  kept_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(user_id, org_id) > 0)
);
CREATE INDEX idx_legal_hold_records_user ON public.legal_hold_records (user_id);
CREATE INDEX idx_legal_hold_records_org ON public.legal_hold_records (org_id);
ALTER TABLE public.legal_hold_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.legal_hold_records FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.legal_hold_records TO service_role;
COMMENT ON TABLE public.legal_hold_records IS
  'Alerts and email records an open legal hold kept when they were deleted. They go when it ends.';

CREATE FUNCTION public.keep_alerts_on_legal_hold()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.legal_holds WHERE ended_at IS NULL) THEN
    INSERT INTO public.legal_hold_records (source, user_id, org_id, record)
    SELECT 'notifications', gone.user_id, gone.org_id, to_jsonb(gone)
      FROM old_rows AS gone
     WHERE EXISTS (
       SELECT 1 FROM public.legal_holds AS hold
        WHERE hold.ended_at IS NULL
          AND (hold.user_id = gone.user_id OR hold.org_id = gone.org_id)
     );
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_alerts_on_legal_hold() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER keep_alerts_on_legal_hold
  AFTER DELETE ON public.notifications
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.keep_alerts_on_legal_hold();

CREATE FUNCTION public.keep_email_records_on_legal_hold()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.legal_holds WHERE ended_at IS NULL) THEN
    -- An invitation can go out before its reader has an account, so a held
    -- person's address counts as well.
    WITH named AS (
      SELECT gone.org_id, to_jsonb(gone) AS record,
             COALESCE(
               (SELECT hold.user_id
                  FROM public.legal_holds AS hold
                  JOIN auth.users AS account ON account.id = hold.user_id
                 WHERE hold.ended_at IS NULL AND account.email = gone.recipient
                 LIMIT 1),
               gone.user_id
             ) AS user_id
        FROM old_rows AS gone
    )
    INSERT INTO public.legal_hold_records (source, user_id, org_id, record)
    SELECT 'email_deliveries', named.user_id, named.org_id, named.record
      FROM named
     WHERE EXISTS (
       SELECT 1 FROM public.legal_holds AS hold
        WHERE hold.ended_at IS NULL
          AND (hold.user_id = named.user_id OR hold.org_id = named.org_id)
     );
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_email_records_on_legal_hold() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER keep_email_records_on_legal_hold
  AFTER DELETE ON public.email_deliveries
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.keep_email_records_on_legal_hold();

-- Each copy was already due when it was made, so it goes with the last hold on it.
CREATE FUNCTION public.release_legal_hold_records()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  DELETE FROM public.legal_hold_records AS kept
   WHERE (kept.user_id = NEW.user_id OR kept.org_id = NEW.org_id)
     AND NOT EXISTS (
       SELECT 1 FROM public.legal_holds AS hold
        WHERE hold.ended_at IS NULL
          AND (hold.user_id = kept.user_id OR hold.org_id = kept.org_id)
     );
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.release_legal_hold_records() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER release_legal_hold_records
  AFTER UPDATE OF ended_at ON public.legal_holds
  FOR EACH ROW WHEN (OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL)
  EXECUTE FUNCTION public.release_legal_hold_records();
