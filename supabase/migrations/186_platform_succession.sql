-- 186: a successor, so a missing Owner never locks DubGrid out (item 69g).
--
-- An Owner names one Administrator. That person can ask to become an Owner;
-- every Owner is told, again each day, and any of them can refuse. With no
-- refusal in seven days the successor may take over, by signing in and saying
-- so. The Owners there already keep their access.
--
-- Only the server runs these, never a signed-in browser: it checks who is
-- asking and tells the Owners, and a direct call would skip telling them.

CREATE TABLE public.platform_succession (
  only_row BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (only_row),
  successor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  named_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  named_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  requested_at TIMESTAMPTZ
);
COMMENT ON TABLE public.platform_succession IS
  'The Administrator an Owner named to take over, and when they asked to. Past ones are in the activity log.';
ALTER TABLE public.platform_succession ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_succession FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.platform_succession FROM service_role;
GRANT SELECT ON public.platform_succession TO service_role;

CREATE OR REPLACE FUNCTION public.platform_succession_wait()
RETURNS INTERVAL
LANGUAGE SQL IMMUTABLE
SET search_path = 'public'
AS $$ SELECT INTERVAL '7 days' $$;
REVOKE ALL ON FUNCTION public.platform_succession_wait() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_active_platform_account(p_user_id UUID, p_owner BOOLEAN)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
     WHERE id = p_user_id AND platform_role = 'gridmaster'
       AND is_platform_owner = p_owner AND deactivated_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION public.is_active_platform_account(UUID, BOOLEAN)
  FROM PUBLIC, anon, authenticated;

-- Losing the Administrator role, or being deactivated, ends the arrangement, so
-- an old request can't come back to life with the role.
CREATE OR REPLACE FUNCTION public.end_succession_with_role()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NEW.platform_role IS DISTINCT FROM 'gridmaster' OR NEW.is_platform_owner
     OR NEW.deactivated_at IS NOT NULL THEN
    DELETE FROM public.platform_succession WHERE successor_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.end_succession_with_role() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER end_succession_with_role
  AFTER UPDATE OF platform_role, is_platform_owner, deactivated_at ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.end_succession_with_role();

-- Names the successor, or nobody. Naming someone else ends a waiting request.
CREATE OR REPLACE FUNCTION public.name_platform_successor(p_actor_id UUID, p_successor_id UUID)
RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NOT public.is_active_platform_account(p_actor_id, TRUE) THEN
    RAISE EXCEPTION 'SUCCESSION_NOT_OWNER';
  END IF;
  IF p_successor_id IS NULL THEN
    DELETE FROM public.platform_succession;
    RETURN;
  END IF;
  PERFORM 1 FROM public.profiles WHERE id = p_successor_id FOR SHARE;
  IF NOT public.is_active_platform_account(p_successor_id, FALSE) THEN
    RAISE EXCEPTION 'SUCCESSION_NEEDS_ADMINISTRATOR';
  END IF;
  INSERT INTO public.platform_succession (successor_id, named_by)
  VALUES (p_successor_id, p_actor_id)
  ON CONFLICT (only_row) DO UPDATE
    SET successor_id = EXCLUDED.successor_id, named_by = EXCLUDED.named_by,
        named_at = now(), requested_at = NULL
    WHERE platform_succession.successor_id <> EXCLUDED.successor_id;
END;
$$;

-- The successor's own steps. "request" starts the wait and returns when it
-- ends, "withdraw" ends the request, "complete" makes them an Owner.
CREATE OR REPLACE FUNCTION public.advance_platform_succession(p_actor_id UUID, p_step TEXT)
RETURNS TIMESTAMPTZ
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_requested TIMESTAMPTZ;
BEGIN
  SELECT requested_at INTO v_requested
    FROM public.platform_succession WHERE successor_id = p_actor_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_active_platform_account(p_actor_id, FALSE) THEN
    RAISE EXCEPTION 'SUCCESSION_NOT_SUCCESSOR';
  END IF;

  IF p_step = 'request' THEN
    IF v_requested IS NOT NULL THEN RAISE EXCEPTION 'SUCCESSION_ALREADY_REQUESTED'; END IF;
    UPDATE public.platform_succession SET requested_at = now();
    RETURN now() + public.platform_succession_wait();
  END IF;

  IF v_requested IS NULL THEN RAISE EXCEPTION 'SUCCESSION_NOT_REQUESTED'; END IF;
  IF p_step = 'withdraw' THEN
    UPDATE public.platform_succession SET requested_at = NULL;
    RETURN NULL;
  ELSIF p_step = 'complete' THEN
    IF now() < v_requested + public.platform_succession_wait() THEN
      RAISE EXCEPTION 'SUCCESSION_TOO_EARLY';
    END IF;
    -- The trigger above clears the arrangement: there is a new Owner now.
    UPDATE public.profiles SET is_platform_owner = TRUE, updated_at = now() WHERE id = p_actor_id;
    PERFORM public.end_sessions_for_team_change(p_actor_id);
    RETURN now();
  END IF;
  RAISE EXCEPTION 'Unknown succession step';
END;
$$;

-- An Owner's no. The successor stays named and may ask again another time.
-- Returns the successor.
CREATE OR REPLACE FUNCTION public.refuse_platform_succession(p_actor_id UUID)
RETURNS UUID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_successor UUID;
BEGIN
  IF NOT public.is_active_platform_account(p_actor_id, TRUE) THEN
    RAISE EXCEPTION 'SUCCESSION_NOT_OWNER';
  END IF;
  UPDATE public.platform_succession SET requested_at = NULL
   WHERE requested_at IS NOT NULL RETURNING successor_id INTO v_successor;
  IF v_successor IS NULL THEN RAISE EXCEPTION 'SUCCESSION_NOT_REQUESTED'; END IF;
  RETURN v_successor;
END;
$$;

REVOKE ALL ON FUNCTION public.name_platform_successor(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.advance_platform_succession(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refuse_platform_succession(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.name_platform_successor(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.advance_platform_succession(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.refuse_platform_succession(UUID) TO service_role;
