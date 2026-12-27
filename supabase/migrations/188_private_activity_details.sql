-- 188: What an activity log entry keeps private has a table of its own.
--
-- The log is one record that organizations and DubGrid both read. Who on the
-- DubGrid team acted, from where and the reason they typed now also go to a
-- table only the server reads, and an organization's search no longer matches
-- them. This step copies and removes nothing, so the code already live keeps
-- working; 189 clears the copies left in the log.

-- An organization's page still has to say DubGrid did it once the entry no
-- longer names who. A change made inside a member's account says so nowhere else.
ALTER TABLE public.audit_log ADD COLUMN by_dubgrid BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN public.audit_log.by_dubgrid IS
  'The DubGrid team did this. audit_log_private says who.';

CREATE TABLE public.audit_log_private (
  audit_id BIGINT PRIMARY KEY
    REFERENCES public.audit_log(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  actor_id UUID,
  actor_email TEXT,
  ip_address INET,
  user_agent TEXT,
  impersonation_session_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  detail_keys TEXT[] NOT NULL DEFAULT '{}'
);
CREATE INDEX idx_audit_log_private_actor ON public.audit_log_private (actor_id);
ALTER TABLE public.audit_log_private ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_log_private FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.audit_log_private TO service_role;
COMMENT ON TABLE public.audit_log_private IS
  'Who on the DubGrid team acted, from where and why. Read by the server only.';

-- Anyone who is, or ever was, on the team: a former Owner holds no role any
-- more, but each account they worked in still names them.
CREATE FUNCTION public.is_dubgrid_team_account(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND platform_role = 'gridmaster')
      OR EXISTS (SELECT 1 FROM public.platform_role_assignments WHERE user_id = p_user_id)
      OR EXISTS (SELECT 1 FROM public.impersonation_sessions WHERE gridmaster_id = p_user_id);
$$;
REVOKE ALL ON FUNCTION public.is_dubgrid_team_account(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_dubgrid_team_account(UUID) TO service_role;

CREATE FUNCTION public.keep_private_audit_details()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_keys TEXT[];
BEGIN
  IF COALESCE(NEW.details ->> 'initiated_by', '') NOT IN ('gridmaster', 'gridmaster_sync')
     AND NOT public.is_dubgrid_team_account(NEW.actor_id) THEN
    RETURN NEW;
  END IF;
  NEW.by_dubgrid := TRUE;
  SELECT COALESCE(array_agg(key), '{}') INTO v_keys
    FROM jsonb_object_keys(
      CASE WHEN jsonb_typeof(NEW.details) = 'object' THEN NEW.details ELSE '{}'::jsonb END
    ) AS key
   WHERE key IN ('reason', 'justification');
  INSERT INTO public.audit_log_private (
    audit_id, actor_id, actor_email, ip_address, user_agent, impersonation_session_id,
    details, detail_keys
  )
  VALUES (
    NEW.id, NEW.actor_id, NEW.actor_email, NEW.ip_address, NEW.user_agent,
    NEW.impersonation_session_id,
    COALESCE((SELECT jsonb_object_agg(key, NEW.details -> key) FROM unnest(v_keys) AS key), '{}'),
    v_keys
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_private_audit_details() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_keep_private_audit_details
  BEFORE INSERT ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.keep_private_audit_details();

WITH team AS (
  SELECT id FROM public.profiles WHERE platform_role = 'gridmaster'
  UNION SELECT user_id FROM public.platform_role_assignments
  UNION SELECT gridmaster_id FROM public.impersonation_sessions
)
INSERT INTO public.audit_log_private (
  audit_id, actor_id, actor_email, ip_address, user_agent, impersonation_session_id,
  details, detail_keys
)
SELECT audit.id, audit.actor_id, audit.actor_email, audit.ip_address, audit.user_agent,
       audit.impersonation_session_id, COALESCE(kept.details, '{}'), COALESCE(kept.keys, '{}')
  FROM public.audit_log AS audit
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(key, value) AS details, array_agg(key) AS keys
      FROM jsonb_each(
        CASE WHEN jsonb_typeof(audit.details) = 'object' THEN audit.details ELSE '{}'::jsonb END
      )
     WHERE key IN ('reason', 'justification')
  ) AS kept ON TRUE
 WHERE audit.details ->> 'initiated_by' IN ('gridmaster', 'gridmaster_sync')
    OR audit.actor_id IN (SELECT id FROM team);

UPDATE public.audit_log
   SET by_dubgrid = TRUE
 WHERE id IN (SELECT audit_id FROM public.audit_log_private);

-- Both halves of every entry, for Gridmaster's own pages.
CREATE VIEW public.audit_log_full WITH (security_invoker = true) AS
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
       audit.created_at
  FROM public.audit_log AS audit
  LEFT JOIN public.audit_log_private AS private ON private.audit_id = audit.id;
REVOKE ALL ON public.audit_log_full FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.audit_log_full TO service_role;

CREATE OR REPLACE FUNCTION public.get_platform_audit_log(p_org_id uuid DEFAULT NULL::uuid, p_action text DEFAULT NULL::text, p_action_prefix text DEFAULT NULL::text, p_action_prefixes text[] DEFAULT NULL::text[], p_resource_type text DEFAULT NULL::text, p_actor_id uuid DEFAULT NULL::uuid, p_target text DEFAULT NULL::text, p_start_date timestamp with time zone DEFAULT NULL::timestamp with time zone, p_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone, p_high_risk_only boolean DEFAULT false, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS SETOF audit_log_full
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT audit.*
  FROM public.audit_log_full AS audit
  LEFT JOIN public.employees AS employee
    ON audit.resource_type = 'employee'
    AND employee.id::text = audit.resource_id
  LEFT JOIN public.invitations AS invitation
    ON audit.resource_type = 'invitation'
    AND invitation.id::text = audit.resource_id
  LEFT JOIN public.profiles AS profile
    ON audit.resource_type IN ('user', 'organization_membership')
    AND profile.id::text = audit.resource_id
  LEFT JOIN public.profiles AS actor_profile
    ON actor_profile.id = audit.actor_id
  WHERE (p_org_id IS NULL OR audit.org_id = p_org_id)
    AND (p_action IS NULL OR audit.action = p_action)
    AND (p_action_prefix IS NULL OR audit.action LIKE p_action_prefix || '%')
    AND (
      p_action_prefixes IS NULL
      OR cardinality(p_action_prefixes) = 0
      OR EXISTS (
        SELECT 1
        FROM unnest(p_action_prefixes) AS prefix
        WHERE audit.action LIKE prefix || '%'
      )
    )
    AND (p_resource_type IS NULL OR audit.resource_type = p_resource_type)
    AND (p_actor_id IS NULL OR audit.actor_id = p_actor_id)
    AND (p_start_date IS NULL OR audit.created_at >= p_start_date)
    AND (p_end_date IS NULL OR audit.created_at <= p_end_date)
    AND (
      NOT p_high_risk_only
      OR audit.action IN (
        'account.deleted', 'audit.exported', 'feature_flags.updated', 'org.archived',
        'org.suspended', 'user.deactivated', 'user.force_logout', 'user.password_reset_sent',
        'user.terminated'
      )
      OR audit.action LIKE ANY (ARRAY['billing.%', 'gdpr.%', 'gridmaster_account.%', 'impersonation.%', 'platform_feature_flags.%'])
    )
    AND (
      p_target IS NULL
      OR concat_ws(
        ' ',
        audit.actor_email,
        audit.action,
        audit.resource_type,
        audit.resource_id,
        audit.details::text,
        actor_profile.first_name,
        actor_profile.last_name,
        employee.first_name,
        employee.last_name,
        employee.email,
        invitation.first_name,
        invitation.last_name,
        invitation.email,
        profile.first_name,
        profile.last_name
      ) ILIKE '%' || p_target || '%'
    )
  ORDER BY audit.created_at DESC, audit.id DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 5000)
  OFFSET GREATEST(p_offset, 0);
$function$;
REVOKE ALL ON FUNCTION public.get_platform_audit_log(uuid, text, text, text[], text, uuid, text, timestamptz, timestamptz, boolean, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_platform_audit_log(uuid, text, text, text[], text, uuid, text, timestamptz, timestamptz, boolean, integer, integer) TO service_role;

-- An organization's search and person filter pass over what an entry hides.
CREATE OR REPLACE FUNCTION public.get_filtered_audit_log(p_org_id uuid DEFAULT NULL::uuid, p_action text DEFAULT NULL::text, p_action_prefix text DEFAULT NULL::text, p_action_prefixes text[] DEFAULT NULL::text[], p_resource_type text DEFAULT NULL::text, p_actor_id uuid DEFAULT NULL::uuid, p_target text DEFAULT NULL::text, p_start_date timestamp with time zone DEFAULT NULL::timestamp with time zone, p_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone, p_high_risk_only boolean DEFAULT false, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS SETOF audit_log
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT audit.*
  FROM public.audit_log AS audit
  LEFT JOIN public.employees AS employee
    ON audit.resource_type = 'employee'
    AND employee.id::text = audit.resource_id
  LEFT JOIN public.invitations AS invitation
    ON audit.resource_type = 'invitation'
    AND invitation.id::text = audit.resource_id
  LEFT JOIN public.profiles AS profile
    ON audit.resource_type IN ('user', 'organization_membership')
    AND profile.id::text = audit.resource_id
  LEFT JOIN public.audit_log_private AS private
    ON private.audit_id = audit.id
  LEFT JOIN public.profiles AS actor_profile
    ON actor_profile.id = audit.actor_id
    AND private.audit_id IS NULL
  WHERE (p_org_id IS NULL OR audit.org_id = p_org_id)
    AND (p_action IS NULL OR audit.action = p_action)
    AND (p_action_prefix IS NULL OR audit.action LIKE p_action_prefix || '%')
    AND (
      p_action_prefixes IS NULL
      OR cardinality(p_action_prefixes) = 0
      OR EXISTS (
        SELECT 1
        FROM unnest(p_action_prefixes) AS prefix
        WHERE audit.action LIKE prefix || '%'
      )
    )
    AND (p_resource_type IS NULL OR audit.resource_type = p_resource_type)
    AND (p_actor_id IS NULL OR (audit.actor_id = p_actor_id AND private.audit_id IS NULL))
    AND (p_start_date IS NULL OR audit.created_at >= p_start_date)
    AND (p_end_date IS NULL OR audit.created_at <= p_end_date)
    AND (
      NOT p_high_risk_only
      OR audit.action IN (
        'account.deleted', 'audit.exported', 'feature_flags.updated', 'org.archived',
        'org.suspended', 'user.deactivated', 'user.force_logout', 'user.password_reset_sent',
        'user.terminated'
      )
      OR audit.action LIKE ANY (ARRAY['billing.%', 'gdpr.%', 'gridmaster_account.%', 'impersonation.%', 'platform_feature_flags.%'])
    )
    AND (
      p_target IS NULL
      OR concat_ws(
        ' ',
        CASE WHEN private.audit_id IS NULL THEN audit.actor_email END,
        audit.action,
        audit.resource_type,
        audit.resource_id,
        (audit.details - COALESCE(private.detail_keys, '{}'))::text,
        actor_profile.first_name,
        actor_profile.last_name,
        employee.first_name,
        employee.last_name,
        employee.email,
        invitation.first_name,
        invitation.last_name,
        invitation.email,
        profile.first_name,
        profile.last_name
      ) ILIKE '%' || p_target || '%'
    )
  ORDER BY audit.created_at DESC, audit.id DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 5000)
  OFFSET GREATEST(p_offset, 0);
$function$;

CREATE OR REPLACE FUNCTION public.gdpr_erase_user_data(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  result JSONB := '{}'::JSONB;
  emp_count BIGINT;
BEGIN
  -- Auth check: only the target user, gridmasters, or service-role (auth.uid() IS NULL) may call this.
  -- purge_scheduled_accounts() calls this internally via service-role context where auth.uid() IS NULL.
  IF auth.uid() IS NOT NULL AND auth.uid() != p_user_id AND NOT public.is_gridmaster() THEN
    RAISE EXCEPTION 'unauthorized: caller must be the target user or a gridmaster';
  END IF;

  -- 1. Anonymize profile
  UPDATE profiles
    SET first_name = 'Deleted', last_name = 'User', mfa_enabled = false
    WHERE id = p_user_id;

  -- 2. Remove org memberships
  DELETE FROM organization_memberships WHERE user_id = p_user_id;

  -- 3. Anonymize linked employees (keep record structure, remove PII)
  UPDATE employees
    SET first_name = 'Deleted', last_name = 'User',
        email = '', phone = '', contact_notes = '',
        user_id = NULL
    WHERE user_id = p_user_id;
  GET DIAGNOSTICS emp_count = ROW_COUNT;

  -- 4. Anonymize audit log entries
  UPDATE audit_log
    SET actor_email = NULL, ip_address = NULL, user_agent = NULL
    WHERE actor_id = p_user_id;
  UPDATE audit_log_private
    SET actor_email = NULL, ip_address = NULL, user_agent = NULL
    WHERE actor_id = p_user_id;

  -- 5. Delete notifications
  DELETE FROM notifications WHERE user_id = p_user_id;

  -- 6. Delete notification preferences
  DELETE FROM notification_preferences WHERE user_id = p_user_id;

  -- 7. Delete user sessions
  DELETE FROM user_sessions WHERE user_id = p_user_id;

  -- 8. Delete terms acceptances
  DELETE FROM terms_acceptances WHERE user_id = p_user_id;

  -- 9. Anonymize role change log entries
  UPDATE role_change_log
    SET target_user_id = '00000000-0000-0000-0000-000000000000'
    WHERE target_user_id = p_user_id;
  UPDATE role_change_log
    SET changed_by_id = '00000000-0000-0000-0000-000000000000'
    WHERE changed_by_id = p_user_id;

  result := jsonb_build_object(
    'user_id', p_user_id,
    'employees_anonymized', emp_count,
    'status', 'erased'
  );

  RETURN result;
END;
$function$;
