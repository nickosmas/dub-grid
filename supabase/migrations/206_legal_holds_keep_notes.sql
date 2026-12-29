-- 206: A legal hold also keeps the team's private notes as they were.
--
-- Whoever may see a note can edit or delete it, so what it said before could be
-- lost during a case. While a hold is open, each earlier version of a note about
-- or written by its person, or about its organization, is copied to
-- legal_hold_records. Nobody is refused, since a refusal would tell them about
-- the hold.

ALTER TABLE public.legal_hold_records
  DROP CONSTRAINT legal_hold_records_source_check,
  ADD CONSTRAINT legal_hold_records_source_check
    CHECK (source IN ('notifications', 'email_deliveries', 'platform_notes'));
COMMENT ON TABLE public.legal_hold_records IS
  'Alerts, email records and team notes an open legal hold kept when they were deleted or changed. They go when it ends.';

CREATE FUNCTION public.keep_notes_on_legal_hold()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  -- One copy for each hold, so it goes with the hold that needed it.
  INSERT INTO public.legal_hold_records (source, user_id, org_id, record)
  SELECT 'platform_notes', hold.user_id, hold.org_id, to_jsonb(OLD)
    FROM public.legal_holds AS hold
   WHERE hold.ended_at IS NULL
     AND (hold.user_id IN (OLD.user_id, OLD.created_by) OR hold.org_id = OLD.org_id);
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_notes_on_legal_hold() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER keep_deleted_notes_on_legal_hold
  AFTER DELETE ON public.platform_notes
  FOR EACH ROW EXECUTE FUNCTION public.keep_notes_on_legal_hold();
CREATE TRIGGER keep_changed_notes_on_legal_hold
  AFTER UPDATE ON public.platform_notes
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
  EXECUTE FUNCTION public.keep_notes_on_legal_hold();
