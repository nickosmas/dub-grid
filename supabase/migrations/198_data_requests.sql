-- 198: a person's request for a copy of their data, or for its deletion.
--
-- The Privacy Policy lets anyone ask for either. Each request is now a row with
-- the day it is due, so none is forgotten. A request outlives the account, so
-- it names one without a link. The server alone reads and writes it.
--
-- Deleting someone's data never changes history (owner, 2026-12-28). Schedules,
-- requests, past staff and activity logs keep their names; what goes is the
-- account, what only it used, and how to contact the person.

CREATE TABLE IF NOT EXISTS public.data_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('copy', 'erase')),
  user_id UUID NOT NULL,
  email TEXT CHECK (email = lower(email)),
  name TEXT,
  requested_on DATE NOT NULL,
  -- Within a month suits every privacy law our customers' staff can rely on.
  due_on DATE GENERATED ALWAYS AS (requested_on + 30) STORED,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  opened_by UUID NOT NULL,
  -- When someone last downloaded the copy.
  copied_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'refused')),
  closed_at TIMESTAMPTZ,
  closed_by UUID,
  note TEXT CHECK (char_length(note) <= 500),
  CHECK ((status = 'open') = (closed_at IS NULL)),
  CHECK (status <> 'refused' OR note IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_data_requests_one_open
  ON public.data_requests (user_id, kind) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_data_requests_user
  ON public.data_requests (user_id, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_requests_due
  ON public.data_requests (due_on) WHERE status = 'open';

ALTER TABLE public.data_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_requests FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.data_requests TO service_role;
COMMENT ON TABLE public.data_requests IS
  'One row for each request for a copy of a person''s data or its deletion, with the day it is due.';

-- Every deletion saves this record first, so a second attempt can't empty it.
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
  -- A deletion that failed partway is tried again, by when the profile and the
  -- memberships may be gone. What was saved the first time stays.
  ON CONFLICT (user_id) DO UPDATE SET
    email = EXCLUDED.email,
    first_name = COALESCE(EXCLUDED.first_name, deleted_accounts.first_name),
    last_name = COALESCE(EXCLUDED.last_name, deleted_accounts.last_name),
    last_sign_in_at = EXCLUDED.last_sign_in_at,
    organizations = CASE WHEN EXCLUDED.organizations = '[]'::JSONB
      THEN deleted_accounts.organizations ELSE EXCLUDED.organizations END,
    team_roles = CASE WHEN EXCLUDED.team_roles = '[]'::JSONB
      THEN deleted_accounts.team_roles ELSE EXCLUDED.team_roles END,
    terminated_at = COALESCE(EXCLUDED.terminated_at, deleted_accounts.terminated_at),
    terminated_reason = COALESCE(EXCLUDED.terminated_reason, deleted_accounts.terminated_reason),
    deleted_at = now(),
    deleted_by = COALESCE(EXCLUDED.deleted_by, deleted_accounts.deleted_by),
    reason = EXCLUDED.reason;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account not found';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_deleted_account(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.keep_deleted_account(UUID, UUID, TEXT) TO service_role;

-- Clears what only the account used and how to contact the person. It used to
-- rename them "Deleted User" and blank the activity log and role history.
CREATE OR REPLACE FUNCTION public.gdpr_erase_user_data(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  staff_count BIGINT;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() != p_user_id AND NOT public.is_gridmaster() THEN
    RAISE EXCEPTION 'unauthorized: caller must be the target user or a gridmaster';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.deleted_accounts WHERE user_id = p_user_id) THEN
    PERFORM public.keep_deleted_account(
      p_user_id, auth.uid(), 'Asked for their data to be deleted');
  END IF;

  UPDATE public.employees
  SET email = '', phone = '', contact_notes = '', user_id = NULL
  WHERE user_id = p_user_id;
  GET DIAGNOSTICS staff_count = ROW_COUNT;

  UPDATE public.profiles SET mfa_enabled = false WHERE id = p_user_id;
  DELETE FROM public.organization_memberships WHERE user_id = p_user_id;
  DELETE FROM public.notifications WHERE user_id = p_user_id;
  DELETE FROM public.notification_preferences WHERE user_id = p_user_id;
  DELETE FROM public.user_sessions WHERE user_id = p_user_id;
  DELETE FROM public.terms_acceptances WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'user_id', p_user_id, 'staff_records', staff_count, 'status', 'erased');
END;
$$;
REVOKE ALL ON FUNCTION public.gdpr_erase_user_data(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gdpr_erase_user_data(UUID) TO service_role;
COMMENT ON FUNCTION public.gdpr_erase_user_data IS
  'Deletes what only an account used and how to contact the person. History keeps their name.';

-- The same for someone whose account is already gone. A staff record that
-- someone has signed in with again belongs to their new account, which is erased
-- on its own. A terminated account keeps its email, which is what blocks it.
CREATE OR REPLACE FUNCTION public.erase_deleted_account(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.employees AS staff
  SET email = '', phone = '', contact_notes = ''
  FROM public.deleted_accounts AS gone
  CROSS JOIN LATERAL jsonb_to_recordset(gone.organizations) AS place("orgId" UUID, "employeeId" UUID)
  WHERE gone.user_id = p_user_id
    AND staff.id = place."employeeId"
    AND staff.org_id = place."orgId"
    AND staff.user_id IS NULL;

  UPDATE public.deleted_accounts
  SET email = CASE WHEN terminated_at IS NULL THEN NULL ELSE email END,
      erased_at = now()
  WHERE user_id = p_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.erase_deleted_account(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erase_deleted_account(UUID) TO service_role;

-- Nothing ran this. It would have deleted past staff, schedules, requests and
-- the activity log once they were older than an organization's retention days.
DROP FUNCTION IF EXISTS public.purge_expired_data();
