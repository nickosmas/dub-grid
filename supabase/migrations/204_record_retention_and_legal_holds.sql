-- 204: Personal details leave old records on a schedule, unless a legal hold keeps them.
--
-- Owner decisions, 2026-12-29. An activity log entry stays for good, but the
-- address and browser recorded with it go after 12 months. What identifies a
-- DubGrid team member goes from log entries, visits and role history after 7
-- years, and what their sign-ins recorded after 12 months. An open legal case or
-- investigation keeps all of it for the person or organization it is about.

CREATE TABLE public.legal_holds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- One of the two. Neither is a link: a hold outlives a deleted account.
  user_id UUID,
  org_id UUID,
  reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_by UUID NOT NULL,
  ended_at TIMESTAMPTZ,
  ended_by UUID,
  CONSTRAINT legal_holds_one_subject CHECK (num_nonnulls(user_id, org_id) = 1),
  CONSTRAINT legal_holds_ended_by_someone CHECK ((ended_at IS NULL) = (ended_by IS NULL))
);
CREATE UNIQUE INDEX legal_holds_one_open_person
  ON public.legal_holds (user_id) WHERE ended_at IS NULL AND user_id IS NOT NULL;
CREATE UNIQUE INDEX legal_holds_one_open_organization
  ON public.legal_holds (org_id) WHERE ended_at IS NULL AND org_id IS NOT NULL;
ALTER TABLE public.legal_holds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.legal_holds FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.legal_holds TO service_role;
COMMENT ON TABLE public.legal_holds IS
  'Open legal cases and investigations, each keeping one person''s or organization''s records.';

-- Every organization whose records an open hold needs: its own, or one where a
-- held person appears. Deleting it would take those entries with it.
CREATE FUNCTION public.organizations_on_legal_hold()
RETURNS SETOF UUID
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT org_id FROM public.legal_holds WHERE ended_at IS NULL AND org_id IS NOT NULL
  UNION
  SELECT member.org_id
    FROM public.legal_holds AS hold
    JOIN public.organization_memberships AS member ON member.user_id = hold.user_id
   WHERE hold.ended_at IS NULL
  UNION
  SELECT audit.org_id
    FROM public.legal_holds AS hold
    JOIN public.audit_log AS audit ON audit.actor_id = hold.user_id
   WHERE hold.ended_at IS NULL AND audit.org_id IS NOT NULL
  UNION
  SELECT audit.org_id
    FROM public.legal_holds AS hold
    JOIN public.audit_log_private AS private ON private.actor_id = hold.user_id
    JOIN public.audit_log AS audit ON audit.id = private.audit_id
   WHERE hold.ended_at IS NULL AND audit.org_id IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.organizations_on_legal_hold() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.organizations_on_legal_hold() TO service_role;

-- The app checks first and says why. These stop any path that doesn't.
CREATE FUNCTION public.refuse_deletion_on_legal_hold()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF TG_TABLE_NAME = 'organizations' THEN
    -- A test sandbox is a copy, so nothing in it is evidence.
    IF OLD.workspace_kind = 'real'
       AND EXISTS (SELECT 1 FROM public.legal_holds WHERE ended_at IS NULL)
       AND OLD.id IN (SELECT public.organizations_on_legal_hold()) THEN
      RAISE EXCEPTION 'ON_LEGAL_HOLD' USING ERRCODE = '55000';
    END IF;
  ELSIF EXISTS (
    SELECT 1 FROM public.legal_holds WHERE user_id = OLD.id AND ended_at IS NULL
  ) THEN
    RAISE EXCEPTION 'ON_LEGAL_HOLD' USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.refuse_deletion_on_legal_hold() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER refuse_deletion_on_legal_hold
  BEFORE DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.refuse_deletion_on_legal_hold();
CREATE TRIGGER refuse_deletion_on_legal_hold
  BEFORE DELETE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.refuse_deletion_on_legal_hold();

-- A visit still has to name who made it and why until its details are removed.
ALTER TABLE public.impersonation_sessions
  ADD COLUMN details_removed_at TIMESTAMPTZ,
  ALTER COLUMN gridmaster_id DROP NOT NULL,
  ALTER COLUMN justification DROP NOT NULL,
  ADD CONSTRAINT impersonation_sessions_named CHECK (
    details_removed_at IS NOT NULL OR (gridmaster_id IS NOT NULL AND justification IS NOT NULL)
  );
ALTER TABLE public.organization_view_sessions
  ADD COLUMN details_removed_at TIMESTAMPTZ,
  ALTER COLUMN viewer_id DROP NOT NULL,
  ALTER COLUMN reason DROP NOT NULL,
  ALTER COLUMN auth_session_id DROP NOT NULL,
  ADD CONSTRAINT organization_view_sessions_named CHECK (
    details_removed_at IS NOT NULL
    OR (viewer_id IS NOT NULL AND reason IS NOT NULL AND auth_session_id IS NOT NULL)
  );

ALTER TABLE public.role_change_log ADD COLUMN by_dubgrid BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN public.role_change_log.by_dubgrid IS
  'The DubGrid team did this. Set once who it was is removed.';

CREATE INDEX idx_audit_log_origin ON public.audit_log (created_at)
  WHERE ip_address IS NOT NULL OR user_agent IS NOT NULL;

-- An entry whose private half is gone still says that DubGrid did it.
CREATE OR REPLACE VIEW public.audit_log_full WITH (security_invoker = true) AS
SELECT audit.id, audit.org_id,
       COALESCE(private.actor_id, audit.actor_id) AS actor_id,
       COALESCE(private.actor_email, audit.actor_email) AS actor_email,
       audit.action, audit.resource_type, audit.resource_id,
       CASE WHEN private.audit_id IS NULL THEN audit.details
            ELSE COALESCE(audit.details, '{}'::jsonb) || private.details END AS details,
       COALESCE(private.ip_address, audit.ip_address) AS ip_address,
       COALESCE(private.user_agent, audit.user_agent) AS user_agent,
       COALESCE(private.impersonation_session_id, audit.impersonation_session_id)
         AS impersonation_session_id,
       audit.created_at,
       audit.by_dubgrid
  FROM public.audit_log AS audit
  LEFT JOIN public.audit_log_private AS private ON private.audit_id = audit.id;

-- A visit stays listed when who made it, or whose account it was, is gone.
CREATE OR REPLACE FUNCTION public.get_impersonation_history(
  p_limit  INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  session_id       UUID,
  gridmaster_id    UUID,
  gridmaster_email TEXT,
  target_user_id   UUID,
  target_email     TEXT,
  target_org_id    UUID,
  target_org_name  TEXT,
  justification    TEXT,
  ip_address       INET,
  user_agent       TEXT,
  created_at       TIMESTAMPTZ,
  ended_at         TIMESTAMPTZ,
  end_reason       TEXT,
  expires_at       TIMESTAMPTZ
)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NOT (public.is_gridmaster() OR public.caller_is_platform_backend()) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  -- Lazy cleanup: mark expired-but-unclosed sessions
  UPDATE impersonation_sessions imp
     SET ended_at = imp.expires_at,
         end_reason = 'expired'
   WHERE imp.ended_at IS NULL
     AND imp.expires_at < now();

  RETURN QUERY
  SELECT s.session_id, s.gridmaster_id, COALESCE(gm.email::TEXT, gone_gm.email),
         s.target_user_id, COALESCE(tu.email::TEXT, gone_tu.email),
         s.target_org_id, o.name,
         s.justification, s.ip_address, s.user_agent,
         s.created_at, s.ended_at, s.end_reason, s.expires_at
  FROM impersonation_sessions s
  LEFT JOIN auth.users gm ON gm.id = s.gridmaster_id
  LEFT JOIN auth.users tu ON tu.id = s.target_user_id
  LEFT JOIN deleted_accounts gone_gm ON gone_gm.user_id = s.gridmaster_id
  LEFT JOIN deleted_accounts gone_tu ON gone_tu.user_id = s.target_user_id
  LEFT JOIN organizations o ON o.id = s.target_org_id
  ORDER BY s.created_at DESC, s.session_id
  LIMIT p_limit OFFSET p_offset;
END;
$$;

-- The only thing that may change a log entry once it is written, besides the
-- deletion of a whole organization. The periods are fixed here, so no caller can
-- shorten them, and holds can't start halfway through a run. Each call does up to
-- p_limit rows of each kind; `more` says whether to call again.
CREATE FUNCTION public.remove_due_personal_details(p_limit INTEGER DEFAULT 1000)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_year TIMESTAMPTZ := now() - INTERVAL '12 months';
  v_seven TIMESTAMPTZ := now() - INTERVAL '7 years';
  v_people UUID[];
  v_people_text TEXT[];
  v_orgs UUID[];
  -- What in an entry's details says who on the team acted, or whom it was about.
  v_typed CONSTANT TEXT[] := ARRAY['reason', 'justification', 'explanation', 'note', 'sessionHash'];
  v_named CONSTANT TEXT[] := ARRAY[
    'targetUserId', 'target_user_id', 'targetEmail', 'target_email', 'targetName', 'email', 'name',
    'firstName', 'lastName', 'first_name', 'last_name', 'previousEmail', 'newEmail',
    'previous', 'next', 'reason', 'explanation', 'note'
  ];
  v_addresses INTEGER;
  v_sign_ins INTEGER;
  v_sessions INTEGER;
  v_entries INTEGER;
  v_about INTEGER;
  v_visits INTEGER;
  v_views INTEGER;
  v_changes INTEGER;
  v_roles INTEGER := 0;
  v_records INTEGER := 0;
  v_more BOOLEAN;
BEGIN
  IF p_limit NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'A run removes between 1 and 5000 rows of each kind';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('remove_due_personal_details', 0));
  LOCK TABLE public.legal_holds IN SHARE ROW EXCLUSIVE MODE;
  SELECT COALESCE(array_agg(user_id) FILTER (WHERE user_id IS NOT NULL), '{}'),
         COALESCE(array_agg(user_id::TEXT) FILTER (WHERE user_id IS NOT NULL), '{}'),
         COALESCE(array_agg(org_id) FILTER (WHERE org_id IS NOT NULL), '{}')
    INTO v_people, v_people_text, v_orgs
    FROM public.legal_holds
   WHERE ended_at IS NULL;

  -- Customers' own entries: the address and browser go, the rest stays.
  WITH due AS (
    SELECT id FROM public.audit_log
     WHERE created_at < v_year
       AND (ip_address IS NOT NULL OR user_agent IS NOT NULL)
       AND NOT by_dubgrid
       AND (org_id = ANY (v_orgs)) IS NOT TRUE
       AND (actor_id = ANY (v_people)) IS NOT TRUE
       AND (resource_id = ANY (v_people_text)) IS NOT TRUE
       AND (details ->> 'targetUserId' = ANY (v_people_text)) IS NOT TRUE
     ORDER BY created_at
     LIMIT p_limit
  )
  UPDATE public.audit_log AS audit SET ip_address = NULL, user_agent = NULL
    FROM due WHERE audit.id = due.id;
  GET DIAGNOSTICS v_addresses = ROW_COUNT;

  -- The team's sign-ins. DubGrid's own entries keep a second copy in the log.
  WITH due AS (
    SELECT audit.id
      FROM public.audit_log_private AS private
      JOIN public.audit_log AS audit ON audit.id = private.audit_id
     WHERE audit.created_at < v_year
       AND audit.action LIKE 'security.auth.%'
       AND (private.ip_address IS NOT NULL OR private.user_agent IS NOT NULL)
       AND (audit.org_id = ANY (v_orgs)) IS NOT TRUE
       AND (private.actor_id = ANY (v_people)) IS NOT TRUE
     ORDER BY audit.id
     LIMIT p_limit
  ), private_half AS (
    UPDATE public.audit_log_private AS private SET ip_address = NULL, user_agent = NULL
      FROM due WHERE private.audit_id = due.id
  )
  UPDATE public.audit_log AS audit SET ip_address = NULL, user_agent = NULL
    FROM due WHERE audit.id = due.id;
  GET DIAGNOSTICS v_sign_ins = ROW_COUNT;

  WITH due AS (
    SELECT id FROM public.user_sessions
     WHERE last_active_at < v_year
       AND public.is_dubgrid_team_account(user_id)
       AND (user_id = ANY (v_people)) IS NOT TRUE
     ORDER BY last_active_at
     LIMIT p_limit
  )
  DELETE FROM public.user_sessions AS session USING due WHERE session.id = due.id;
  GET DIAGNOSTICS v_sessions = ROW_COUNT;

  -- What the team did. An entry only DubGrid reads names them in the log itself.
  WITH due AS (
    SELECT audit.id, audit.org_id
      FROM public.audit_log_private AS private
      JOIN public.audit_log AS audit ON audit.id = private.audit_id
     WHERE audit.created_at < v_seven
       AND (audit.org_id = ANY (v_orgs)) IS NOT TRUE
       AND (private.actor_id = ANY (v_people)) IS NOT TRUE
       AND (audit.resource_id = ANY (v_people_text)) IS NOT TRUE
       AND (audit.details ->> 'targetUserId' = ANY (v_people_text)) IS NOT TRUE
     ORDER BY audit.id
     LIMIT p_limit
  ), entries AS (
    UPDATE public.audit_log AS audit
       SET actor_id = NULL, actor_email = NULL, ip_address = NULL, user_agent = NULL,
           impersonation_session_id = NULL,
           details = CASE WHEN audit.org_id IS NULL THEN audit.details - v_typed
                          ELSE audit.details - 'sessionHash'::TEXT END
      FROM due WHERE audit.id = due.id
  )
  DELETE FROM public.audit_log_private AS private USING due WHERE private.audit_id = due.id;
  GET DIAGNOSTICS v_entries = ROW_COUNT;

  -- What was done about someone on the team: their account and their roles.
  WITH team AS (
    SELECT user_id::TEXT AS id FROM public.platform_leads
    UNION SELECT user_id::TEXT FROM public.platform_role_assignments
    UNION SELECT gridmaster_id::TEXT FROM public.impersonation_sessions
           WHERE gridmaster_id IS NOT NULL
    UNION SELECT user_id::TEXT FROM public.deleted_accounts WHERE team_roles <> '[]'::jsonb
  ), due AS (
    SELECT audit.id
      FROM public.audit_log AS audit
     WHERE audit.created_at < v_seven
       AND audit.org_id IS NULL
       AND (audit.action LIKE 'gridmaster\_%'
            OR audit.resource_id IN (SELECT id FROM team)
            OR audit.details ->> 'targetUserId' IN (SELECT id FROM team))
       AND (audit.resource_id IS NOT NULL OR audit.details ?| v_named)
       AND NOT EXISTS (SELECT 1 FROM public.audit_log_private WHERE audit_id = audit.id)
       AND (audit.resource_id = ANY (v_people_text)) IS NOT TRUE
       AND (audit.details ->> 'targetUserId' = ANY (v_people_text)) IS NOT TRUE
     ORDER BY audit.id
     LIMIT p_limit
  )
  UPDATE public.audit_log AS audit
     SET resource_id = NULL, details = audit.details - v_named
    FROM due WHERE audit.id = due.id;
  GET DIAGNOSTICS v_about = ROW_COUNT;

  -- Visits: when, where and to whom stay.
  WITH due AS (
    SELECT session_id FROM public.impersonation_sessions
     WHERE created_at < v_seven
       AND details_removed_at IS NULL
       AND (target_org_id = ANY (v_orgs)) IS NOT TRUE
       AND (gridmaster_id = ANY (v_people)) IS NOT TRUE
       AND (target_user_id = ANY (v_people)) IS NOT TRUE
     ORDER BY created_at
     LIMIT p_limit
  )
  UPDATE public.impersonation_sessions AS visit
     SET gridmaster_id = NULL, justification = NULL, ip_address = NULL, user_agent = NULL,
         auth_session_id = NULL, details_removed_at = now(),
         ended_at = COALESCE(visit.ended_at, visit.expires_at),
         end_reason = COALESCE(visit.end_reason, 'expired')
    FROM due WHERE visit.session_id = due.session_id;
  GET DIAGNOSTICS v_visits = ROW_COUNT;

  WITH due AS (
    SELECT session_id FROM public.organization_view_sessions
     WHERE created_at < v_seven
       AND details_removed_at IS NULL
       AND (org_id = ANY (v_orgs)) IS NOT TRUE
       AND (viewer_id = ANY (v_people)) IS NOT TRUE
       AND (target_user_id = ANY (v_people)) IS NOT TRUE
     ORDER BY created_at
     LIMIT p_limit
  )
  UPDATE public.organization_view_sessions AS visit
     SET viewer_id = NULL, reason = NULL, ip_address = NULL, user_agent = NULL,
         auth_session_id = NULL, details_removed_at = now(),
         ended_at = COALESCE(visit.ended_at, visit.expires_at)
    FROM due WHERE visit.session_id = due.session_id;
  GET DIAGNOSTICS v_views = ROW_COUNT;

  WITH due AS (
    SELECT id FROM public.role_change_log
     WHERE created_at < v_seven
       AND changed_by_id IS NOT NULL
       AND public.is_dubgrid_team_account(changed_by_id)
       AND (org_id = ANY (v_orgs)) IS NOT TRUE
       AND (changed_by_id = ANY (v_people)) IS NOT TRUE
       AND (target_user_id = ANY (v_people)) IS NOT TRUE
     ORDER BY created_at
     LIMIT p_limit
  )
  UPDATE public.role_change_log AS change SET changed_by_id = NULL, by_dubgrid = TRUE
    FROM due WHERE change.id = due.id;
  GET DIAGNOSTICS v_changes = ROW_COUNT;

  v_more := GREATEST(
    v_addresses, v_sign_ins, v_sessions, v_entries, v_about, v_visits, v_views, v_changes
  ) = p_limit;

  -- Last, since the steps above tell who was on the team by these.
  IF NOT v_more THEN
    DELETE FROM public.platform_role_assignments
     WHERE revoked_at < v_seven
       AND (user_id = ANY (v_people)) IS NOT TRUE;
    GET DIAGNOSTICS v_roles = ROW_COUNT;

    DELETE FROM public.deleted_accounts
     WHERE deleted_at < v_seven
       AND team_roles <> '[]'::jsonb
       AND organizations = '[]'::jsonb
       AND terminated_at IS NULL
       AND (user_id = ANY (v_people)) IS NOT TRUE;
    GET DIAGNOSTICS v_records = ROW_COUNT;
    UPDATE public.deleted_accounts SET team_roles = '[]'::jsonb
     WHERE deleted_at < v_seven
       AND team_roles <> '[]'::jsonb
       AND (user_id = ANY (v_people)) IS NOT TRUE;

    -- An ended hold names who handled it and why. The log still says it happened.
    DELETE FROM public.legal_holds WHERE ended_at < v_seven;
  END IF;

  RETURN jsonb_build_object(
    'more', v_more,
    'addressesRemoved', v_addresses,
    'teamSignInsRemoved', v_sign_ins + v_sessions,
    'teamEntriesCleared', v_entries + v_about + v_changes,
    'teamVisitsCleared', v_visits + v_views,
    'teamRolesDeleted', v_roles,
    'teamRecordsDeleted', v_records
  );
END;
$$;
REVOKE ALL ON FUNCTION public.remove_due_personal_details(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_due_personal_details(INTEGER) TO service_role;
