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
  -- Every organization they belonged to: role, dates and staff record.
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

-- Support sessions are security history, for the person viewed and for whoever
-- on the team viewed them. They stay with a saved record and go without one.
ALTER TABLE public.impersonation_sessions
  DROP CONSTRAINT IF EXISTS impersonation_sessions_gridmaster_id_fkey,
  DROP CONSTRAINT IF EXISTS impersonation_sessions_target_user_id_fkey;
ALTER TABLE public.organization_view_sessions
  DROP CONSTRAINT IF EXISTS organization_view_sessions_viewer_id_fkey,
  DROP CONSTRAINT IF EXISTS organization_view_sessions_target_user_id_fkey;

CREATE OR REPLACE FUNCTION public.settle_support_sessions_of_deleted_account()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.deleted_accounts WHERE user_id = OLD.id) THEN
    UPDATE public.impersonation_sessions SET ended_at = now(), end_reason = 'expired'
     WHERE OLD.id IN (gridmaster_id, target_user_id) AND ended_at IS NULL;
    UPDATE public.organization_view_sessions SET ended_at = now()
     WHERE (viewer_id = OLD.id OR target_user_id = OLD.id) AND ended_at IS NULL;
  ELSE
    DELETE FROM public.impersonation_sessions WHERE OLD.id IN (gridmaster_id, target_user_id);
    DELETE FROM public.organization_view_sessions
     WHERE viewer_id = OLD.id OR target_user_id = OLD.id;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.settle_support_sessions_of_deleted_account()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS settle_support_sessions ON public.profiles;
CREATE TRIGGER settle_support_sessions
  AFTER DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.settle_support_sessions_of_deleted_account();

-- Accounts nobody can use: in no organization, not on the DubGrid team, and
-- with nothing open that could still bring them in. `due_on` is when each may be
-- deleted without anyone asking; a terminated account never is.
CREATE OR REPLACE FUNCTION public.list_unused_accounts(p_user_id UUID DEFAULT NULL)
RETURNS TABLE (user_id UUID, kind TEXT, unused_since TIMESTAMPTZ, due_on TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH account AS (
    SELECT u.id, lower(u.email::TEXT) AS email, u.created_at, p.terminated_at,
      (SELECT max(m.archived_at)
         FROM public.organization_memberships m
         JOIN public.organizations o ON o.id = m.org_id AND o.workspace_kind = 'real'
        WHERE m.user_id = u.id) AS left_at,
      GREATEST(
        (SELECT max(t.revoked_at) FROM public.platform_role_assignments t WHERE t.user_id = u.id),
        -- An Owner or Administrator who left has no assignment, only this.
        (SELECT max(a.created_at) FROM public.audit_log a
          WHERE a.resource_id = u.id::TEXT
            AND a.action IN ('gridmaster_team.removed', 'gridmaster_account.demoted'))
      ) AS left_team_at
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
    WHERE (p_user_id IS NULL OR u.id = p_user_id)
      AND NOT p.is_internal
      AND NOT public.is_platform_lead(u.id)
      AND NOT EXISTS (
        SELECT 1 FROM public.platform_role_assignments t
         WHERE t.user_id = u.id AND t.revoked_at IS NULL)
      AND NOT EXISTS (
        SELECT 1 FROM public.organization_memberships m
          JOIN public.organizations o ON o.id = m.org_id AND o.workspace_kind = 'real'
         WHERE m.user_id = u.id AND m.archived_at IS NULL)
      AND NOT EXISTS (
        SELECT 1 FROM public.employees e
          JOIN public.organizations o ON o.id = e.org_id AND o.workspace_kind = 'real'
         WHERE e.user_id = u.id AND e.archived_at IS NULL AND e.status <> 'removed')
      AND NOT EXISTS (
        SELECT 1 FROM public.invitations i
         WHERE lower(i.email) = lower(u.email::TEXT)
           AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now())
      AND NOT EXISTS (
        SELECT 1 FROM public.platform_team_invitations i
         WHERE (i.user_id = u.id OR lower(i.email) = lower(u.email::TEXT))
           AND i.expires_at > now())
  )
  SELECT id,
    CASE
      WHEN terminated_at IS NOT NULL THEN 'terminated'
      WHEN left_at IS NOT NULL THEN 'left'
      WHEN left_team_at IS NOT NULL THEN 'former-team'
      ELSE 'never-joined'
    END,
    COALESCE(terminated_at, GREATEST(left_at, left_team_at), created_at),
    CASE
      WHEN terminated_at IS NOT NULL THEN NULL
      WHEN left_at IS NOT NULL OR left_team_at IS NOT NULL
        THEN GREATEST(left_at, left_team_at) + INTERVAL '90 days'
      ELSE created_at + INTERVAL '30 days'
    END
  FROM account
  ORDER BY 4 NULLS LAST, 1;
$$;
REVOKE ALL ON FUNCTION public.list_unused_accounts(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_unused_accounts(UUID) TO service_role;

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

  -- An organization finds past people by their staff record, so one who had
  -- access without a record gets one before the membership goes. A terminated
  -- account can't be linked to a new one, so its record starts without the link.
  INSERT INTO public.employees (org_id, user_id, first_name, last_name, email, seniority, status, archived_at)
  SELECT m.org_id, CASE WHEN p.terminated_at IS NULL THEN m.user_id END,
    COALESCE(NULLIF(btrim(p.first_name), ''), split_part(u.email::TEXT, '@', 1)),
    COALESCE(btrim(p.last_name), ''), lower(u.email::TEXT),
    COALESCE((SELECT max(e.seniority) FROM public.employees e WHERE e.org_id = m.org_id), 0) + 1,
    'removed', now()
  FROM public.organization_memberships m
  JOIN public.organizations o ON o.id = m.org_id AND o.workspace_kind = 'real'
  JOIN auth.users u ON u.id = m.user_id
  LEFT JOIN public.profiles p ON p.id = m.user_id
  WHERE m.user_id = p_user_id
    AND NOT EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.org_id = m.org_id
        AND (e.user_id = m.user_id
          -- Someone listed there under the same name or email is already their record.
          OR (e.user_id IS NULL
            AND (lower(btrim(e.email)) = lower(u.email::TEXT)
              OR (lower(btrim(e.first_name)) = lower(btrim(p.first_name))
                AND lower(btrim(e.last_name)) = lower(btrim(p.last_name)))))))
  ON CONFLICT DO NOTHING;

  INSERT INTO public.deleted_accounts (
    user_id, email, first_name, last_name, account_created_at, last_sign_in_at,
    organizations, team_roles, terminated_at, terminated_reason, deleted_by, reason
  )
  SELECT u.id, lower(u.email::TEXT), p.first_name, p.last_name, u.created_at, u.last_sign_in_at,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'orgId', o.id, 'orgName', o.name, 'orgRole', m.org_role,
        'joinedAt', m.joined_at, 'leftAt', m.archived_at,
        'employeeId', (
          SELECT e.id FROM public.employees e
           WHERE e.org_id = m.org_id
             AND (e.user_id = m.user_id
               OR (e.user_id IS NULL AND lower(e.email) = lower(u.email::TEXT)))
           ORDER BY (e.user_id IS NULL), e.archived_at NULLS FIRST LIMIT 1)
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
