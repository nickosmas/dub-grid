-- 156: When each person last looked at what changed in their schedule
-- (item 62, owner 2026-12-05).
--
-- After a publish that changes someone's shifts, Home on the phone and the web
-- opens with one line, "Your schedule changed", until they open What changed.
-- One row per person per organization records how far they have read, so
-- reading on one device clears the line on the other. The route handlers read
-- and write it with the service client through the effective organization,
-- which keeps Test Sandbox in its cloned organization; nobody reads it
-- directly, so it has row level security with no policies.
--
-- It is a table of its own rather than a column on organization_memberships:
-- a write there moves the membership row, and 140's broadcast tells every
-- member about it.

CREATE TABLE IF NOT EXISTS public.schedule_change_views (
  org_id   UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_schedule_change_views_user
  ON public.schedule_change_views (user_id);

-- A row never moves to another organization (124).
DROP TRIGGER IF EXISTS trg_refuse_org_id_change ON public.schedule_change_views;
CREATE TRIGGER trg_refuse_org_id_change BEFORE UPDATE OF org_id ON public.schedule_change_views
  FOR EACH ROW EXECUTE FUNCTION public.refuse_org_id_change();

ALTER TABLE public.schedule_change_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schedule_change_views FROM anon, authenticated;

COMMENT ON TABLE public.schedule_change_views IS
  'How far each person has read what changed in their schedule (item 62). Service role only.';

-- Moves a person's mark forward to what they were shown, never back: two
-- devices marking at once keep the later one.
CREATE OR REPLACE FUNCTION public.mark_schedule_changes_seen(
  p_org_id UUID,
  p_user_id UUID,
  p_seen_at TIMESTAMPTZ
)
RETURNS TIMESTAMPTZ
LANGUAGE SQL
SECURITY INVOKER
SET search_path = 'public'
AS $$
  INSERT INTO public.schedule_change_views AS v (org_id, user_id, seen_at)
  VALUES (p_org_id, p_user_id, LEAST(p_seen_at, now()))
  ON CONFLICT (org_id, user_id)
  DO UPDATE SET seen_at = GREATEST(v.seen_at, EXCLUDED.seen_at)
  RETURNING seen_at;
$$;

REVOKE ALL ON FUNCTION public.mark_schedule_changes_seen(UUID, UUID, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_schedule_changes_seen(UUID, UUID, TIMESTAMPTZ)
  TO service_role;
