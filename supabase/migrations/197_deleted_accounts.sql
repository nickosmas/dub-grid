-- 197: an account can be deleted without its history.
--
-- Deleting an account used to blank who published, edited, corrected or
-- approved in every organization the person had worked in. Those columns now
-- keep the account's id, and the name is read from a permanent record saved
-- before the account goes. Only the server reads that record.

CREATE TABLE IF NOT EXISTS public.deleted_accounts (
  user_id UUID PRIMARY KEY,
  -- Null once the person asked for their data to be erased.
  email TEXT CHECK (email = lower(email)),
  first_name TEXT,
  last_name TEXT,
  account_created_at TIMESTAMPTZ,
  last_sign_in_at TIMESTAMPTZ,
  -- Every organization they belonged to, with the role and dates.
  organizations JSONB NOT NULL DEFAULT '[]'::JSONB
    CHECK (jsonb_typeof(organizations) = 'array'),
  -- Roles on the DubGrid team, with their dates.
  team_roles JSONB NOT NULL DEFAULT '[]'::JSONB
    CHECK (jsonb_typeof(team_roles) = 'array'),
  -- Set when the account was terminated: its email stays blocked.
  terminated_at TIMESTAMPTZ,
  terminated_reason TEXT,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Null when the cleanup job did it.
  deleted_by UUID,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  erased_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_deleted_accounts_deleted
  ON public.deleted_accounts (deleted_at DESC);
CREATE INDEX IF NOT EXISTS idx_deleted_accounts_email
  ON public.deleted_accounts (email) WHERE email IS NOT NULL;

ALTER TABLE public.deleted_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.deleted_accounts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.deleted_accounts TO service_role;
COMMENT ON TABLE public.deleted_accounts IS
  'What is kept of an account after it is deleted, so its history still has a name.';

-- These columns name who did something. They keep the id after the account goes.
-- The first three can't be null, so the keys that blanked them made deleting
-- anyone who had ever published or saved a draft fail.
ALTER TABLE public.publish_history DROP CONSTRAINT IF EXISTS publish_history_user_fkey;
ALTER TABLE public.schedule_draft_sessions
  DROP CONSTRAINT IF EXISTS schedule_draft_sessions_saved_by_fkey;
ALTER TABLE public.recurring_shifts_draft_sessions
  DROP CONSTRAINT IF EXISTS recurring_shifts_draft_user_fkey;
ALTER TABLE public.shift_requests DROP CONSTRAINT IF EXISTS shift_requests_admin_user_id_fkey;
ALTER TABLE public.schedule_cells
  DROP CONSTRAINT IF EXISTS schedule_cells_created_by_fkey,
  DROP CONSTRAINT IF EXISTS schedule_cells_updated_by_fkey;
ALTER TABLE public.schedule_notes
  DROP CONSTRAINT IF EXISTS schedule_notes_created_by_fkey,
  DROP CONSTRAINT IF EXISTS schedule_notes_updated_by_fkey;
ALTER TABLE public.schedule_cell_corrections
  DROP CONSTRAINT IF EXISTS schedule_cell_corrections_corrected_by_fkey;
ALTER TABLE public.invitations DROP CONSTRAINT IF EXISTS invitations_invited_by_fkey;
ALTER TABLE public.role_change_log
  DROP CONSTRAINT IF EXISTS role_change_log_changed_by_id_fkey,
  DROP CONSTRAINT IF EXISTS role_change_log_target_user_id_fkey;

-- Saves the record. The caller deletes the account only once this succeeds.
CREATE OR REPLACE FUNCTION public.keep_deleted_account(
  p_user_id UUID,
  p_actor_id UUID,
  p_reason TEXT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_platform_lead(p_user_id) THEN
    RAISE EXCEPTION 'An Owner or Administrator leaves the team before their account is deleted';
  END IF;

  INSERT INTO public.deleted_accounts AS kept (
    user_id, email, first_name, last_name, account_created_at, last_sign_in_at,
    organizations, team_roles, terminated_at, terminated_reason, deleted_by, reason
  )
  SELECT u.id, lower(u.email::TEXT), p.first_name, p.last_name, u.created_at, u.last_sign_in_at,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'orgId', o.id, 'orgName', o.name, 'orgRole', m.org_role,
        'joinedAt', m.joined_at, 'leftAt', m.archived_at
      ) ORDER BY m.joined_at)
      FROM public.organization_memberships m
      JOIN public.organizations o ON o.id = m.org_id AND o.workspace_kind = 'real'
      WHERE m.user_id = u.id
    ), '[]'::JSONB),
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'role', t.role, 'from', t.assigned_at, 'to', t.revoked_at
      ) ORDER BY t.assigned_at)
      FROM public.platform_role_assignments t
      WHERE t.user_id = u.id
    ), '[]'::JSONB),
    p.terminated_at, p.terminated_reason, p_actor_id, btrim(p_reason)
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  WHERE u.id = p_user_id
  -- A deletion that failed after this point is tried again.
  ON CONFLICT (user_id) DO UPDATE SET
    email = EXCLUDED.email, first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name,
    last_sign_in_at = EXCLUDED.last_sign_in_at, organizations = EXCLUDED.organizations,
    team_roles = EXCLUDED.team_roles, terminated_at = EXCLUDED.terminated_at,
    terminated_reason = EXCLUDED.terminated_reason, deleted_at = now(),
    deleted_by = EXCLUDED.deleted_by, reason = EXCLUDED.reason;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account not found';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_deleted_account(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.keep_deleted_account(UUID, UUID, TEXT) TO service_role;

-- A terminated person's email stays blocked after their account is deleted.
CREATE OR REPLACE FUNCTION public.guard_terminated_invitation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM auth.users u
      JOIN public.profiles p ON p.id = u.id
     WHERE lower(u.email::TEXT) = lower(NEW.email)
       AND p.terminated_at IS NOT NULL
  ) OR EXISTS (
    SELECT 1 FROM public.deleted_accounts d
     WHERE d.email = lower(NEW.email) AND d.terminated_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_TERMINATED: this account was terminated by the platform team and cannot be invited until a gridmaster reinstates it';
  END IF;
  RETURN NEW;
END;
$$;
