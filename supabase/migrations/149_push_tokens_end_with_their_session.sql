-- 149: A phone's push token ends with the session that registered it (F-205).
--
-- Turning push off was left to the app, which needs a live token to ask. A
-- session ended from elsewhere (a device revoked from another one, suspension,
-- a Gridmaster sign-out, an account deleted) left the phone receiving the
-- organization's alerts, with coworkers' names on the lock screen, until the
-- next sign-in moved the token. Every way a session ends deletes its row from
-- auth.sessions, so the token is turned off there. Registration records the
-- session; rows registered before this have none and keep today's behavior
-- until the app registers again at its next sign-in.

ALTER TABLE public.mobile_device_tokens ADD COLUMN session_id UUID;

COMMENT ON COLUMN public.mobile_device_tokens.session_id IS
  'Supabase auth session that registered this token; the token is turned off when that session ends';

CREATE INDEX idx_mobile_device_tokens_session_id
  ON public.mobile_device_tokens (session_id)
  WHERE session_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.disable_push_tokens_for_ended_session()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.mobile_device_tokens
     SET disabled_at = now(),
         updated_at = now()
   WHERE session_id = OLD.id
     AND disabled_at IS NULL;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.disable_push_tokens_for_ended_session() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER on_auth_session_ended_disable_push
  AFTER DELETE ON auth.sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.disable_push_tokens_for_ended_session();
