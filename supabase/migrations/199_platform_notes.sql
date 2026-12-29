-- 199: the DubGrid team's private notes on an organization or a person.
--
-- A note may be a follow-up: someone on the team has it, by a date. The server
-- alone reads and writes them, so no organization can. An organization's notes
-- go with it. A person's stay while DubGrid keeps a record of them, and go when
-- their data is erased.

CREATE TABLE IF NOT EXISTS public.platform_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- No link, because a note outlives an account whose record is kept.
  user_id UUID,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  assigned_to UUID,
  due_on DATE,
  done_at TIMESTAMPTZ,
  done_by UUID,
  CHECK (num_nonnulls(org_id, user_id) = 1),
  -- A follow-up needs both, or nobody does it.
  CHECK ((assigned_to IS NULL) = (due_on IS NULL)),
  CHECK ((done_at IS NULL) = (done_by IS NULL)),
  CHECK (done_at IS NULL OR due_on IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_platform_notes_org
  ON public.platform_notes (org_id, created_at DESC) WHERE org_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_platform_notes_user
  ON public.platform_notes (user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_platform_notes_open
  ON public.platform_notes (due_on) WHERE due_on IS NOT NULL AND done_at IS NULL;

ALTER TABLE public.platform_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_notes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_notes TO service_role;
COMMENT ON TABLE public.platform_notes IS
  'Private notes the DubGrid team keeps on an organization or a person, some with who follows up and when.';

-- However an account is deleted, the notes on it go unless a record of it was
-- kept, and then they go when that record is erased.
CREATE OR REPLACE FUNCTION public.forget_platform_notes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'deleted_accounts' THEN
    DELETE FROM public.platform_notes WHERE user_id = NEW.user_id;
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.deleted_accounts WHERE user_id = OLD.id AND erased_at IS NULL
  ) THEN
    DELETE FROM public.platform_notes WHERE user_id = OLD.id;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.forget_platform_notes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS forget_platform_notes ON public.profiles;
CREATE TRIGGER forget_platform_notes AFTER DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.forget_platform_notes();
DROP TRIGGER IF EXISTS forget_platform_notes ON public.deleted_accounts;
CREATE TRIGGER forget_platform_notes AFTER UPDATE OF erased_at ON public.deleted_accounts
  FOR EACH ROW WHEN (NEW.erased_at IS NOT NULL)
  EXECUTE FUNCTION public.forget_platform_notes();
