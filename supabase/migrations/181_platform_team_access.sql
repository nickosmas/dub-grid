-- 181: DubGrid team roles reach the platform's reads and role changes (item 69b).
--
-- These functions answered only a Gridmaster's own token. A team role is not a
-- Gridmaster to the database, so its server route calls them through the
-- service role after checking the live assignment. A browser session is refused
-- as before. Team accounts leave the list of people: they are managed from the
-- team page only.

-- True only on the server's own connection; no browser token carries this role.
CREATE OR REPLACE FUNCTION public.caller_is_platform_backend()
RETURNS BOOLEAN
LANGUAGE SQL STABLE
SET search_path = 'public'
AS $$
  SELECT COALESCE(auth.jwt() ->> 'role', '') = 'service_role';
$$;
REVOKE ALL ON FUNCTION public.caller_is_platform_backend() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caller_is_platform_backend() TO service_role;

-- Whether an account is the Owner's, or holds one of these team roles now.
CREATE OR REPLACE FUNCTION public.platform_actor_has_role(
  p_actor_id UUID,
  p_roles public.platform_staff_role[]
)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.profiles actor
     WHERE actor.id = p_actor_id
       AND actor.deactivated_at IS NULL
       AND actor.terminated_at IS NULL
       AND (
         actor.platform_role = 'gridmaster'
         OR EXISTS (
           SELECT 1 FROM public.platform_role_assignments assignment
            WHERE assignment.user_id = actor.id
              AND assignment.revoked_at IS NULL
              AND assignment.role = ANY (p_roles)
         )
       )
  );
$$;
REVOKE ALL ON FUNCTION public.platform_actor_has_role(UUID, public.platform_staff_role[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_actor_has_role(UUID, public.platform_staff_role[])
  TO service_role;


CREATE OR REPLACE FUNCTION public.get_tenant_stats()
RETURNS TABLE(org_id UUID, user_count BIGINT, employee_count BIGINT)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  -- Auth check: only gridmasters may view cross-org tenant stats.
  IF NOT (public.is_gridmaster() OR public.caller_is_platform_backend()) THEN
    RAISE EXCEPTION 'unauthorized: restricted to gridmaster';
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(m.org_id, e.org_id) AS org_id,
    COALESCE(m.cnt, 0) AS user_count,
    COALESCE(e.cnt, 0) AS employee_count
  FROM
    (
      SELECT om.org_id, COUNT(*) AS cnt
      FROM public.organization_memberships om
      JOIN public.profiles p ON p.id = om.user_id
      JOIN public.organizations o ON o.id = om.org_id AND o.workspace_kind = 'real'
      WHERE om.archived_at IS NULL
        AND p.platform_role <> 'gridmaster'
      GROUP BY om.org_id
    ) m
  FULL OUTER JOIN
    (
      SELECT emp.org_id, COUNT(*) AS cnt
      FROM public.employees emp
      JOIN public.organizations o ON o.id = emp.org_id AND o.workspace_kind = 'real'
      WHERE emp.archived_at IS NULL
      GROUP BY emp.org_id
    ) e
  ON m.org_id = e.org_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_all_users_with_profiles()
RETURNS TABLE (
  id              UUID,
  email           TEXT,
  platform_role   public.platform_role,
  org_role        public.org_role,
  org_id          UUID,
  org_name        TEXT,
  org_slug        TEXT,
  created_at      TIMESTAMPTZ,
  last_sign_in_at TIMESTAMPTZ,
  deactivated_at  TIMESTAMPTZ
)
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NOT (public.is_gridmaster() OR public.caller_is_platform_backend()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  RETURN QUERY
  SELECT u.id, u.email::TEXT, p.platform_role,
    COALESCE(cm.org_role, 'user'::public.org_role), p.org_id,
    o.name, o.slug, p.created_at, u.last_sign_in_at, p.deactivated_at
  FROM auth.users u
  LEFT JOIN public.profiles p ON u.id = p.id
  LEFT JOIN public.organization_memberships cm ON cm.user_id = p.id AND cm.org_id = p.org_id
  LEFT JOIN public.organizations o ON p.org_id = o.id
  WHERE COALESCE(p.platform_role, 'none'::public.platform_role) <> 'gridmaster'::public.platform_role
    AND NOT EXISTS (
      SELECT 1 FROM public.platform_role_assignments team
       WHERE team.user_id = u.id AND team.revoked_at IS NULL
    )
  ORDER BY u.email ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_gridmaster_accounts()
RETURNS TABLE (
  id              UUID,
  email           TEXT,
  first_name      TEXT,
  last_name       TEXT,
  created_at      TIMESTAMPTZ,
  last_sign_in_at TIMESTAMPTZ,
  deactivated_at  TIMESTAMPTZ,
  deactivated_by  UUID
)
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NOT (public.is_gridmaster() OR public.caller_is_platform_backend()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  RETURN QUERY
  SELECT u.id, u.email::TEXT, p.first_name, p.last_name,
    p.created_at, u.last_sign_in_at, p.deactivated_at, p.deactivated_by
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.platform_role = 'gridmaster'
  ORDER BY COALESCE(p.deactivated_at, 'infinity'::TIMESTAMPTZ) DESC, u.email ASC;
END;
$$;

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
LANGUAGE PLPGSQL SECURITY DEFINER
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
  SELECT s.session_id, s.gridmaster_id, gm.email::TEXT,
         s.target_user_id, tu.email::TEXT,
         s.target_org_id, o.name,
         s.justification, s.ip_address, s.user_agent,
         s.created_at, s.ended_at, s.end_reason, s.expires_at
  FROM impersonation_sessions s
  JOIN auth.users gm ON gm.id = s.gridmaster_id
  JOIN auth.users tu ON tu.id = s.target_user_id
  LEFT JOIN organizations o ON o.id = s.target_org_id
  ORDER BY s.created_at DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_audit_log(
  p_org_id           UUID DEFAULT NULL,
  p_limit            INTEGER DEFAULT 50,
  p_offset           INTEGER DEFAULT 0,
  p_target_user_id   UUID DEFAULT NULL
)
RETURNS TABLE (
  id               UUID,
  target_user_id   UUID,
  target_email     TEXT,
  changed_by_id    UUID,
  changed_by_email TEXT,
  from_role        TEXT,
  to_role          TEXT,
  change_type      TEXT,
  created_at       TIMESTAMPTZ,
  org_id           UUID,
  org_name         TEXT
)
LANGUAGE PLPGSQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NOT (public.is_gridmaster() OR public.caller_is_platform_backend()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  RETURN QUERY
  SELECT rcl.id, rcl.target_user_id, tu.email::TEXT, rcl.changed_by_id,
    cu.email::TEXT, rcl.from_role, rcl.to_role, rcl.change_type::TEXT, rcl.created_at,
    rcl.org_id, o.name
  FROM public.role_change_log rcl
  LEFT JOIN auth.users tu ON tu.id = rcl.target_user_id
  LEFT JOIN auth.users cu ON cu.id = rcl.changed_by_id
  LEFT JOIN public.organizations o ON o.id = rcl.org_id
  WHERE (p_org_id IS NULL OR rcl.org_id = p_org_id)
    AND (p_target_user_id IS NULL OR rcl.target_user_id = p_target_user_id)
  ORDER BY rcl.created_at DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_org_role_by_email(
  p_email    TEXT,
  p_org_id   UUID,
  p_org_role public.org_role DEFAULT 'user'
) RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  target_user_id UUID;
BEGIN
  -- A Gridmaster's grant needs a recent sign-in here too, not only in the
  -- route, so a stale or stolen token cannot grant through the data API.
  IF public.is_gridmaster() AND NOT public.caller_has_fresh_proof() THEN
    RAISE EXCEPTION 'STEP_UP_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_gridmaster() OR public.caller_is_platform_backend()) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions' USING ERRCODE = '42501';
  END IF;
  IF p_email IS NULL OR p_email !~ '^\S+@\S+\.\S+$' THEN
    RAISE EXCEPTION 'Invalid email format';
  END IF;

  SELECT id INTO target_user_id FROM auth.users WHERE lower(email::TEXT) = lower(p_email);

  IF target_user_id IS NULL THEN
    RAISE EXCEPTION 'User with email % not found', p_email;
  END IF;

  INSERT INTO public.profiles (id, org_id, platform_role)
  VALUES (target_user_id, p_org_id, 'none')
  ON CONFLICT (id) DO UPDATE
    SET org_id = COALESCE(profiles.org_id, EXCLUDED.org_id),
        updated_at = NOW();

  PERFORM set_config('app.allow_role_change', 'true', true);

  -- Reviving an archived membership runs through guard_terminated_membership,
  -- so a terminated account still cannot be let back in this way.
  INSERT INTO public.organization_memberships (user_id, org_id, org_role)
  VALUES (target_user_id, p_org_id, p_org_role)
  ON CONFLICT (user_id, org_id) DO UPDATE
    SET org_role = EXCLUDED.org_role,
        archived_at = NULL,
        archived_by = NULL,
        updated_at = NOW();
END;
$$;

-- Operations sets organizations up, so it invites as the Owner does.
CREATE OR REPLACE FUNCTION public.inviter_may_grant(
  p_inviter UUID,
  p_org_id  UUID,
  p_role    TEXT
) RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT p_inviter IS NOT NULL
    AND (
      public.platform_actor_has_role(p_inviter, ARRAY['operations']::public.platform_staff_role[])
      OR EXISTS (
        SELECT 1 FROM public.organization_memberships inviter
        WHERE inviter.user_id = p_inviter
          AND inviter.org_id = p_org_id
          AND inviter.archived_at IS NULL
          AND (p_role <> 'super_admin' OR inviter.org_role = 'super_admin')
      )
    );
$$;

-- Security changes access roles through the server, which names the actor.
CREATE OR REPLACE FUNCTION public.change_user_role_unguarded(p_target_user_id uuid, p_new_role text, p_changed_by_id uuid, p_idempotency_key text, p_org_id uuid DEFAULT NULL::uuid, p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $$
DECLARE
  v_old_role          TEXT;
  v_current_updated_at TIMESTAMPTZ;
  v_target_org_id     UUID;
  v_caller_platform_role TEXT;
  v_caller_org_role   TEXT;
  v_caller_org_id     UUID;
BEGIN
  -- A Gridmaster's grant needs a recent sign-in here too, not only in the
  -- route, so a stale or stolen token cannot grant through the data API.
  IF public.is_gridmaster() AND NOT public.caller_has_fresh_proof() THEN
    RAISE EXCEPTION 'STEP_UP_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_changed_by_id <> auth.uid() THEN
    RAISE EXCEPTION 'Caller identity mismatch';
  END IF;

  -- Self-action guard: no one may change their own org role (neither demotion
  -- nor promotion). Mirrors the gridmaster self-demotion guard. Forces another
  -- admin to act, which also prevents self-inflicted lockout.
  IF p_target_user_id = p_changed_by_id THEN
    RAISE EXCEPTION 'SELF_ACTION_FORBIDDEN: you cannot change your own role';
  END IF;

  -- Advisory lock prevents two callers from changing the same user's role
  -- simultaneously (last-write-wins race). Released at end of transaction.
  PERFORM pg_advisory_xact_lock(hashtext('change_role_' || p_target_user_id::TEXT));

  IF EXISTS (
    SELECT 1 FROM role_change_log WHERE idempotency_key = p_idempotency_key
  ) THEN
    RETURN jsonb_build_object('status', 'already_applied');
  END IF;

  -- Resolve the org context: prefer explicit p_org_id, fall back to target's active org.
  IF p_org_id IS NOT NULL THEN
    v_target_org_id := p_org_id;
  ELSE
    SELECT org_id INTO v_target_org_id
    FROM profiles WHERE id = p_target_user_id;
  END IF;

  IF v_target_org_id IS NULL THEN
    RAISE EXCEPTION 'Target user not found or has no active organization';
  END IF;

  SELECT org_role::TEXT, updated_at INTO v_old_role, v_current_updated_at
  FROM organization_memberships
  WHERE user_id = p_target_user_id AND org_id = v_target_org_id
  FOR UPDATE;

  IF v_old_role IS NULL THEN
    RAISE EXCEPTION 'Target user has no membership for this organization';
  END IF;

  IF p_expected_updated_at IS NOT NULL
     AND v_current_updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Organization membership changed elsewhere';
  END IF;

  -- Gridmaster authority comes only from is_gridmaster(), which also refuses
  -- a pending second factor, a deactivated account and a revoked session;
  -- the raw platform_role granted it to all three. Never NULL: the checks
  -- below compare it with <>.
  v_caller_platform_role := CASE
    WHEN public.is_gridmaster() THEN 'gridmaster'
    WHEN public.caller_is_platform_backend()
     AND public.platform_actor_has_role(
       p_changed_by_id, ARRAY['security']::public.platform_staff_role[]
     ) THEN 'gridmaster'
    ELSE 'none'
  END;

  -- Resolve caller's role in the target org (not their active org).
  v_caller_org_id := v_target_org_id;
  SELECT cm.org_role::TEXT INTO v_caller_org_role
  FROM organization_memberships cm
  WHERE cm.user_id = auth.uid() AND cm.org_id = v_target_org_id
    AND cm.archived_at IS NULL;

  IF v_caller_org_role IS NULL AND v_caller_platform_role <> 'gridmaster' THEN
    RAISE EXCEPTION 'Caller not found or has no membership';
  END IF;

  IF v_caller_platform_role <> 'gridmaster'
     AND COALESCE(v_caller_org_role, 'user') NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Unauthorized: only admins and gridmasters can change roles';
  END IF;

  -- Org scoping: caller must have membership in the target org (already verified above).
  IF v_caller_platform_role <> 'gridmaster' THEN
    IF v_caller_org_role IS NULL THEN
      RAISE EXCEPTION 'Unauthorized: cannot change roles for users outside your organization';
    END IF;
  END IF;

  -- Tier guard: an admin may not touch privileged accounts in either
  -- direction. They cannot promote anyone INTO admin/super_admin/gridmaster,
  -- and cannot change the role of a target who already holds one of those
  -- tiers (which would otherwise let an admin demote a super_admin). Only
  -- super_admins and gridmasters manage privileged roles.
  IF COALESCE(v_caller_org_role, 'user') = 'admin'
     AND (
       v_old_role IN ('gridmaster', 'admin', 'super_admin')
       OR p_new_role IN ('gridmaster', 'admin', 'super_admin')
     ) THEN
    RAISE EXCEPTION 'admin cannot change the role of an admin, super_admin, or gridmaster';
  END IF;

  -- Prevent demotion of the last super_admin in an org.
  IF v_old_role = 'super_admin' AND p_new_role <> 'super_admin' THEN
    IF (SELECT count(*) FROM organization_memberships
        WHERE org_id = v_target_org_id
          AND org_role = 'super_admin'
          AND user_id <> p_target_user_id
          AND archived_at IS NULL) = 0 THEN
      RAISE EXCEPTION 'Cannot demote the last super_admin of an organization';
    END IF;
  END IF;

  -- Set session flag to bypass the guard_org_role_change trigger.
  -- This is the ONLY authorised path for org_role mutations.
  PERFORM set_config('app.allow_role_change', 'true', true);

  UPDATE organization_memberships
  SET org_role = p_new_role::org_role
  WHERE user_id = p_target_user_id AND org_id = v_target_org_id;

  UPDATE profiles
  SET version = version + 1, updated_at = NOW()
  WHERE id = p_target_user_id;

  INSERT INTO role_change_log
    (org_id, target_user_id, changed_by_id, from_role, to_role, idempotency_key)
  VALUES
    (v_target_org_id, p_target_user_id, p_changed_by_id, v_old_role, p_new_role, p_idempotency_key);

  INSERT INTO jwt_refresh_locks (user_id, locked_until, reason)
    VALUES (p_target_user_id, NOW() + INTERVAL '5 seconds', 'role_change')
  ON CONFLICT (user_id) DO UPDATE
    SET locked_until = NOW() + INTERVAL '5 seconds', reason = 'role_change';

  RETURN jsonb_build_object('status', 'success', 'from_role', v_old_role, 'to_role', p_new_role);
END;
$$;
