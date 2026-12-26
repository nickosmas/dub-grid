-- 182: The activity log keeps where an action came from.
--
-- A completed sign-in records its IP address and browser, sent beside its
-- details as `origin` so the function keeps its signature. Erasing a person's
-- data now clears both from everything they did, as it already did their email.

CREATE OR REPLACE FUNCTION public.record_sign_in_once(
  p_actor_id UUID,
  p_org_id UUID,
  p_details JSONB
)
RETURNS BOOLEAN
LANGUAGE PLPGSQL
SET search_path = 'public'
AS $$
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
$$;

CREATE OR REPLACE FUNCTION public.gdpr_erase_user_data(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;
