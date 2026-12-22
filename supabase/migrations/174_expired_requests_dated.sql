-- An expired request is dated when it lapsed.
--
-- The hourly sweeper marks a request expired without saying when, so it had
-- no answered time. Past requests read newest answer first, so every expired
-- one led the phone's list whatever its age, under the month it was asked,
-- and sank to the end of the web's. A request expires at its expires_at, so
-- that is now its answered time: set whenever it turns expired without one,
-- and filled in for those already expired.

CREATE OR REPLACE FUNCTION public.shift_request_expired_at()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SET search_path = 'public'
AS $$
BEGIN
  IF NEW.status = 'expired' AND NEW.resolved_at IS NULL THEN
    NEW.resolved_at := LEAST(NEW.expires_at, now());
  END IF;
  RETURN NEW;
END;
$$;

-- A trigger's function: nobody calls it directly.
REVOKE ALL ON FUNCTION public.shift_request_expired_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_shift_request_expired_at ON public.shift_requests;
CREATE TRIGGER trg_shift_request_expired_at
  BEFORE INSERT OR UPDATE OF status ON public.shift_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.shift_request_expired_at();

UPDATE public.shift_requests
SET resolved_at = LEAST(expires_at, now())
WHERE status = 'expired' AND resolved_at IS NULL;
