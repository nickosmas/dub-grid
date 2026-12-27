-- 183: Viewing an organization without changing it (item 69d).
--
-- The Owner and Support can open the real app in an organization as a role, or
-- as one person sees it. The server refuses every change while they do. A
-- session is bound to the sign-in that started it and ends after 30 minutes.

CREATE TABLE public.organization_view_sessions (
  session_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  viewer_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  auth_session_id UUID NOT NULL,
  org_id          UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- The role shown when no person is named; a person's own role is read live.
  org_role        public.org_role NOT NULL,
  target_user_id  UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason          TEXT NOT NULL CHECK (char_length(trim(reason)) BETWEEN 10 AND 500),
  ip_address      INET,
  user_agent      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at      TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '30 minutes',
  ended_at        TIMESTAMPTZ,
  CONSTRAINT organization_view_not_self CHECK (target_user_id IS DISTINCT FROM viewer_id)
);
COMMENT ON TABLE public.organization_view_sessions IS
  'Read-only looks at an organization by the DubGrid team, current and past';

CREATE UNIQUE INDEX organization_view_sessions_one_open
  ON public.organization_view_sessions (auth_session_id) WHERE ended_at IS NULL;
CREATE INDEX organization_view_sessions_viewer ON public.organization_view_sessions (viewer_id);
CREATE INDEX organization_view_sessions_org ON public.organization_view_sessions (org_id);
CREATE INDEX organization_view_sessions_target
  ON public.organization_view_sessions (target_user_id) WHERE target_user_id IS NOT NULL;

-- A session never moves to another organization (124).
CREATE TRIGGER trg_refuse_org_id_change BEFORE UPDATE OF org_id ON public.organization_view_sessions
  FOR EACH ROW EXECUTE FUNCTION public.refuse_org_id_change();

ALTER TABLE public.organization_view_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_view_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.organization_view_sessions TO service_role;
