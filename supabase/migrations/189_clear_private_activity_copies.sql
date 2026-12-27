-- 189: An activity log entry no longer says who on the DubGrid team acted.
--
-- 188 copied it to audit_log_private and the live code reads it from there.
-- This clears the copies from the entries an organization reads, past ones
-- included, and keeps new ones out. An entry with no organization is read by
-- DubGrid alone, so it stays whole.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.audit_log AS audit
     WHERE audit.by_dubgrid
       AND NOT EXISTS (SELECT 1 FROM public.audit_log_private WHERE audit_id = audit.id)
  ) THEN
    RAISE EXCEPTION 'An entry by the DubGrid team has no private copy, so nothing was cleared';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.keep_private_audit_details()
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
  IF NEW.org_id IS NOT NULL THEN
    NEW.actor_id := NULL;
    NEW.actor_email := NULL;
    NEW.ip_address := NULL;
    NEW.user_agent := NULL;
    NEW.impersonation_session_id := NULL;
    IF cardinality(v_keys) > 0 THEN
      NEW.details := NEW.details - v_keys;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

UPDATE public.audit_log AS audit
   SET actor_id = NULL,
       actor_email = NULL,
       ip_address = NULL,
       user_agent = NULL,
       impersonation_session_id = NULL,
       details = CASE WHEN cardinality(private.detail_keys) > 0
                      THEN audit.details - private.detail_keys ELSE audit.details END
  FROM public.audit_log_private AS private
 WHERE private.audit_id = audit.id
   AND audit.org_id IS NOT NULL;

-- A team member signing in to an organization is named only in the private half.
CREATE OR REPLACE FUNCTION public.record_sign_in_once(p_actor_id uuid, p_org_id uuid, p_details jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path = 'public'
AS $function$
DECLARE
  v_session_hash TEXT := p_details ->> 'sessionHash';
  v_origin JSONB := COALESCE(p_details -> 'origin', '{}'::JSONB);
BEGIN
  IF p_actor_id IS NULL OR v_session_hash IS NULL THEN
    RAISE EXCEPTION 'A sign-in is recorded once only for a known person and session';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('sign-in:' || p_actor_id || ':' || v_session_hash, 0));

  IF EXISTS (
    SELECT 1
      FROM public.audit_log
     WHERE action IN ('security.auth.login', 'security.auth.mfa')
       AND actor_id = p_actor_id
       AND details ->> 'outcome' = 'succeeded'
       AND details ->> 'sessionHash' = v_session_hash
  ) OR EXISTS (
    SELECT 1
      FROM public.audit_log_private AS private
      JOIN public.audit_log AS audit ON audit.id = private.audit_id
     WHERE private.actor_id = p_actor_id
       AND audit.action IN ('security.auth.login', 'security.auth.mfa')
       AND audit.details ->> 'outcome' = 'succeeded'
       AND audit.details ->> 'sessionHash' = v_session_hash
  ) THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.audit_log (
    org_id, actor_id, actor_email, action, resource_type, resource_id, details, ip_address, user_agent
  )
  VALUES (
    p_org_id,
    p_actor_id,
    NULL,
    'security.auth.login',
    'user',
    NULL,
    (p_details - 'origin') || jsonb_build_object('outcome', 'succeeded', 'reason', 'accepted'),
    (v_origin ->> 'ip_address')::INET,
    v_origin ->> 'user_agent'
  );
  RETURN TRUE;
END;
$function$;
