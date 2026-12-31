-- 217: open pages follow DubGrid's switches and messages without a refresh.
--
-- One private topic, `everyone`, that anyone signed in may listen to. It says
-- only which of the two changed, never which switch or what a message says, so
-- it tells nobody more than the reads it leads to already allow.
--
-- The server announces a change itself rather than a trigger, because the
-- switches are cached: a page told at commit would read the old answer back.

CREATE OR REPLACE FUNCTION public.announce_platform_change(p_table TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_table IS NULL OR p_table NOT IN ('platform_feature_flags', 'platform_messages') THEN
    RAISE EXCEPTION 'Unknown platform change';
  END IF;
  PERFORM realtime.send(
    jsonb_build_object('table', p_table, 'op', 'UPDATE', 'scope', 'everyone'),
    'change',
    'everyone',
    TRUE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.announce_platform_change(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.announce_platform_change(TEXT) TO service_role;

DROP POLICY IF EXISTS "everyone_receives_platform_changes" ON realtime.messages;
CREATE POLICY "everyone_receives_platform_changes"
  ON realtime.messages FOR SELECT TO authenticated
  USING (
    realtime.messages.extension = 'broadcast'
    AND (SELECT realtime.topic()) = 'everyone'
  );
