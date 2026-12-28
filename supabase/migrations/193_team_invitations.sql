-- 193: an invitation to the DubGrid team that lasts.
--
-- A new teammate used to get a password reset link, which works for 15
-- minutes. This keeps an invitation instead: only a hash of its token, for one
-- account, until it is used or runs out. The server alone reads and writes it.

CREATE TABLE IF NOT EXISTS public.platform_team_invitations (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_platform_team_invitations_sent_by
  ON public.platform_team_invitations (sent_by);
ALTER TABLE public.platform_team_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_team_invitations FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_team_invitations TO service_role;
COMMENT ON TABLE public.platform_team_invitations IS
  'Invitations to the DubGrid team that wait for a password. The row goes once it is set.';
