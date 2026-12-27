-- 190: Owners and Administrators have a table of their own.
--
-- Who runs DubGrid was kept on profiles, a table every organization's people
-- share. It moves to platform_leads, which only the server reads, and every
-- rule and sign-in reads it there. The old columns keep a copy so the code
-- already live keeps working; 191 removes them.

CREATE TABLE public.platform_leads (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'administrator')),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  granted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);
CREATE INDEX idx_platform_leads_granted_by ON public.platform_leads (granted_by);
ALTER TABLE public.platform_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_leads FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.platform_leads TO service_role;
COMMENT ON TABLE public.platform_leads IS
  'DubGrid''s Owners and Administrators. Changed only by the team functions.';

INSERT INTO public.platform_leads (user_id, role)
SELECT id, CASE WHEN is_platform_owner THEN 'owner' ELSE 'administrator' END
  FROM public.profiles
 WHERE platform_role = 'gridmaster';

CREATE FUNCTION public.is_platform_lead(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM public.platform_leads WHERE user_id = p_user_id);
$$;
REVOKE ALL ON FUNCTION public.is_platform_lead(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_platform_lead(UUID) TO service_role;

-- The copy for the version before this one.
CREATE FUNCTION public.copy_platform_lead_to_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE public.profiles SET platform_role = 'none', is_platform_owner = FALSE
     WHERE id = OLD.user_id;
  ELSE
    UPDATE public.profiles
       SET platform_role = 'gridmaster', is_platform_owner = (NEW.role = 'owner')
     WHERE id = NEW.user_id;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.copy_platform_lead_to_profile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER copy_platform_lead_to_profile
  AFTER INSERT OR UPDATE OR DELETE ON public.platform_leads
  FOR EACH ROW EXECUTE FUNCTION public.copy_platform_lead_to_profile();

-- Changing the copy would change nothing any more, so it says so instead.
CREATE FUNCTION public.refuse_platform_role_on_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.platform_role = 'none' AND NOT NEW.is_platform_owner THEN RETURN NEW; END IF;
  ELSIF NEW.platform_role = OLD.platform_role AND NEW.is_platform_owner = OLD.is_platform_owner THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Owners and Administrators are kept in platform_leads';
END;
$$;
REVOKE ALL ON FUNCTION public.refuse_platform_role_on_profile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER refuse_platform_role_on_profile
  BEFORE INSERT OR UPDATE OF platform_role, is_platform_owner ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.refuse_platform_role_on_profile();

CREATE OR REPLACE FUNCTION public.accept_invitation(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_invite          public.invitations;
  v_uid             UUID := auth.uid();
  v_user_email      TEXT;
  v_emp_first_name  TEXT;
  v_emp_last_name   TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_invite
  FROM public.invitations
  WHERE token = p_token
  FOR UPDATE;

  IF NOT FOUND
    OR v_invite.accepted_at IS NOT NULL
    OR v_invite.revoked_at IS NOT NULL
    OR v_invite.expires_at < NOW()
  THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  SELECT email::TEXT INTO v_user_email
  FROM auth.users
  WHERE id = v_uid;

  IF v_user_email IS NULL OR lower(v_user_email) <> lower(v_invite.email) THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.organizations
    WHERE id = v_invite.org_id AND archived_at IS NULL
  ) OR EXISTS (
    SELECT 1
    FROM public.organization_memberships
    WHERE user_id = v_uid AND org_id = v_invite.org_id
  ) THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  IF v_invite.employee_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.employees
      WHERE id = v_invite.employee_id
        AND org_id = v_invite.org_id
        AND archived_at IS NULL
        AND user_id IS NULL
    ) THEN
      RAISE EXCEPTION 'INVITATION_INVALID';
    END IF;

    UPDATE public.employees
    SET user_id = v_uid, updated_at = NOW()
    WHERE id = v_invite.employee_id
      AND org_id = v_invite.org_id
      AND archived_at IS NULL
      AND user_id IS NULL;

    UPDATE public.employees e
    SET first_name = COALESCE(p.first_name, e.first_name),
        last_name = COALESCE(p.last_name, e.last_name),
        updated_at = NOW()
    FROM public.profiles p
    WHERE e.id = v_invite.employee_id
      AND e.org_id = v_invite.org_id
      AND p.id = v_uid
      AND (p.first_name IS NOT NULL OR p.last_name IS NOT NULL);

    SELECT first_name, last_name INTO v_emp_first_name, v_emp_last_name
    FROM public.employees
    WHERE id = v_invite.employee_id AND org_id = v_invite.org_id;
  ELSE
    IF EXISTS (
      SELECT 1
      FROM public.employees
      WHERE org_id = v_invite.org_id
        AND user_id = v_uid
        AND archived_at IS NULL
    ) THEN
      RAISE EXCEPTION 'INVITATION_INVALID';
    END IF;

    v_emp_first_name := v_invite.first_name;
    v_emp_last_name := v_invite.last_name;

    INSERT INTO public.employees (
      org_id, user_id, first_name, last_name, phone,
      department_ids, dept_admin_ids, employment_type, status, seniority
    ) VALUES (
      v_invite.org_id, v_uid, v_invite.first_name, v_invite.last_name,
      COALESCE(v_invite.phone, ''),
      v_invite.department_ids, v_invite.dept_admin_ids, 'full_time', 'active',
      COALESCE((
        SELECT MAX(seniority)
        FROM public.employees
        WHERE org_id = v_invite.org_id
      ), 0) + 1
    );
  END IF;

  INSERT INTO public.profiles (id, org_id, first_name, last_name)
  VALUES (v_uid, v_invite.org_id, v_emp_first_name, v_emp_last_name)
  ON CONFLICT (id) DO UPDATE
    SET org_id = COALESCE(profiles.org_id, EXCLUDED.org_id),
        first_name = COALESCE(profiles.first_name, EXCLUDED.first_name),
        last_name = COALESCE(profiles.last_name, EXCLUDED.last_name),
        updated_at = NOW();

  -- A super-admin invitation is honoured only while its inviter can still
  -- hand that tier out. The route refuses to create one from a lower tier,
  -- and the row policy now does too; this covers a row written before a
  -- demotion, so a stale invitation cannot outrank the person who sent it.
  IF v_invite.role_to_assign = 'super_admin' AND NOT (
    EXISTS (
      SELECT 1
      FROM public.profiles inviter
      WHERE inviter.id = v_invite.invited_by
        AND public.is_platform_lead(inviter.id)
        AND inviter.deactivated_at IS NULL
    )
    OR EXISTS (
      SELECT 1
      FROM public.organization_memberships inviter
      WHERE inviter.user_id = v_invite.invited_by
        AND inviter.org_id = v_invite.org_id
        AND inviter.org_role = 'super_admin'
        AND inviter.archived_at IS NULL
    )
  ) THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  PERFORM set_config('app.allow_role_change', 'true', true);

  INSERT INTO public.organization_memberships (
    user_id, org_id, org_role, department_ids, dept_admin_ids, phone, admin_permissions
  ) VALUES (
    v_uid, v_invite.org_id, v_invite.role_to_assign,
    v_invite.department_ids, v_invite.dept_admin_ids, v_invite.phone,
    -- Only an Admin's permissions are theirs to set; any other tier keeps none.
    CASE WHEN v_invite.role_to_assign = 'admin' THEN v_invite.admin_permissions END
  );

  UPDATE public.profiles
  SET org_id = v_invite.org_id, updated_at = NOW()
  WHERE id = v_uid AND org_id IS NULL;

  UPDATE public.invitations
  SET accepted_at = NOW()
  WHERE id = v_invite.id;

  INSERT INTO public.jwt_refresh_locks (user_id, locked_until, reason)
  VALUES (v_uid, NOW() + INTERVAL '2 seconds', 'invitation_accepted')
  ON CONFLICT (user_id) DO UPDATE
    SET locked_until = NOW() + INTERVAL '2 seconds',
        reason = 'invitation_accepted';

  RETURN jsonb_build_object(
    'status', 'accepted',
    'invitation_id', v_invite.id,
    'org_id', v_invite.org_id,
    'role', v_invite.role_to_assign::TEXT,
    'org_slug', (
      SELECT slug FROM public.organizations WHERE id = v_invite.org_id
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.advance_platform_succession(p_actor_id uuid, p_step text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_requested TIMESTAMPTZ;
BEGIN
  SELECT requested_at INTO v_requested
    FROM public.platform_succession WHERE successor_id = p_actor_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_active_platform_account(p_actor_id, FALSE) THEN
    RAISE EXCEPTION 'SUCCESSION_NOT_SUCCESSOR';
  END IF;

  IF p_step = 'request' THEN
    IF v_requested IS NOT NULL THEN RAISE EXCEPTION 'SUCCESSION_ALREADY_REQUESTED'; END IF;
    UPDATE public.platform_succession SET requested_at = now();
    RETURN now() + public.platform_succession_wait();
  END IF;

  IF v_requested IS NULL THEN RAISE EXCEPTION 'SUCCESSION_NOT_REQUESTED'; END IF;
  IF p_step = 'withdraw' THEN
    UPDATE public.platform_succession SET requested_at = NULL;
    RETURN NULL;
  ELSIF p_step = 'complete' THEN
    IF now() < v_requested + public.platform_succession_wait() THEN
      RAISE EXCEPTION 'SUCCESSION_TOO_EARLY';
    END IF;
    -- The trigger above clears the arrangement: there is a new Owner now.
    UPDATE public.platform_leads
       SET role = 'owner', granted_at = now(), granted_by = p_actor_id
     WHERE user_id = p_actor_id;
    PERFORM public.end_sessions_for_team_change(p_actor_id);
    RETURN now();
  END IF;
  RAISE EXCEPTION 'Unknown succession step';
END;
$function$;

CREATE OR REPLACE FUNCTION public.assert_platform_actor(p_actor_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Unauthorized: platform account actions run through the gridmaster API';
  END IF;
  IF p_actor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles
     WHERE id = p_actor_id
       AND public.is_platform_lead(id)
       AND deactivated_at IS NULL
       AND terminated_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Unauthorized: only an active gridmaster can do that';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.assign_org_role_by_email(p_email text, p_org_id uuid, p_org_role org_role DEFAULT 'user'::org_role)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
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

  INSERT INTO public.profiles (id, org_id)
  VALUES (target_user_id, p_org_id)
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
$function$;

CREATE OR REPLACE FUNCTION public.check_employee_email_belongs_to_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_email_owner UUID;
  v_owner_has_employee_in_org BOOLEAN;
  v_owner_is_gridmaster BOOLEAN;
BEGIN
  IF btrim(NEW.email) = '' THEN
    RETURN NEW;
  END IF;

  SELECT id INTO v_email_owner
  FROM auth.users
  WHERE lower(email::text) = lower(btrim(NEW.email))
  LIMIT 1;

  IF v_email_owner IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT public.is_platform_lead(id)
  INTO v_owner_is_gridmaster
  FROM public.profiles
  WHERE id = v_email_owner;

  IF COALESCE(v_owner_is_gridmaster, FALSE)
     AND NOT (
       v_email_owner IS NOT DISTINCT FROM NEW.user_id
       AND EXISTS (
         SELECT 1 FROM public.organizations
         WHERE id = NEW.org_id
           AND sandbox_is_sample
           AND sandbox_owner_user_id = v_email_owner
       )
     )
  THEN
    RAISE EXCEPTION 'employee_email_belongs_to_gridmaster: % belongs to a Gridmaster account', NEW.email
      USING ERRCODE = '23505',
            CONSTRAINT = 'employee_email_belongs_to_user';
  END IF;

  IF v_email_owner = NEW.user_id THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS NOT NULL THEN
    RAISE EXCEPTION 'employee_email_belongs_to_other_user: % belongs to a different account', NEW.email
      USING ERRCODE = '23505',
            CONSTRAINT = 'employee_email_belongs_to_user';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.employees
    WHERE org_id = NEW.org_id
      AND user_id = v_email_owner
      AND archived_at IS NULL
      AND id <> NEW.id
  ) INTO v_owner_has_employee_in_org;

  IF v_owner_has_employee_in_org THEN
    RAISE EXCEPTION 'employee_email_belongs_to_other_user: % belongs to another active member of this organization', NEW.email
      USING ERRCODE = '23505',
            CONSTRAINT = 'employee_email_belongs_to_user';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  claims         JSONB;
  user_profile   RECORD;
  uid            UUID;
  lock_until     TIMESTAMPTZ;
  v_session_id   UUID;
  v_staff_roles  TEXT[];
BEGIN
  claims := event -> 'claims';

  uid := (event ->> 'user_id')::UUID;
  IF uid IS NULL THEN
    uid := (event -> 'claims' ->> 'sub')::UUID;
  END IF;

  -- Platform-disabled accounts are refused at token issue, so neither a fresh
  -- sign-in nor a silent refresh carries a deactivated or terminated user back
  -- into an organization. Before this, a deactivated user only lost the org
  -- claims and the web proxy's profile fallback resolved them again, so an
  -- open session kept working indefinitely. The message is the sentinel the
  -- login routes pattern-match on for the "account disabled" UI, which is why
  -- this runs before the refresh-lock check: a termination also plants a lock,
  -- and its "session expired" envelope would otherwise win.
  IF EXISTS (
    SELECT 1 FROM public.profiles
     WHERE id = uid
       AND (deactivated_at IS NOT NULL OR terminated_at IS NOT NULL)
  ) THEN
    RETURN jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'Your account has been disabled. Contact your organization admin.'
      )
    );
  END IF;

  -- Clean up expired locks once, then check for an active one. (Active locks
  -- have locked_until > NOW(), so the cleanup never removes them.)
  DELETE FROM public.jwt_refresh_locks
   WHERE user_id = uid AND locked_until <= NOW();

  SELECT locked_until INTO lock_until
    FROM public.jwt_refresh_locks
   WHERE user_id = uid
     AND locked_until > NOW();

  IF lock_until IS NOT NULL THEN
    RETURN jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'Your session has expired. Please sign in again.'
      )
    );
  END IF;

  -- Per-session org isolation: when the auth event carries a session_id,
  -- the session's active_org_id (set by switch_org) overrides the user's
  -- default. This lets multiple devices keep independent org contexts.
  --
  -- On first contact for a session (no row yet), eagerly INSERT one that
  -- freezes active_org_id at the user's current default (profiles.org_id).
  -- Without it, an established session without a row would re-read
  -- profiles.org_id on every refresh and inherit cross-device switches —
  -- defeating per-session isolation. ON CONFLICT makes this a no-op on every
  -- mint after the first, so steady-state refresh cost is the single SELECT
  -- below. A fresh session holds profiles.org_id, unless the person can't get
  -- into that organization and has another they can (127). Only a first mint
  -- reaches that lookup, so a refresh never pays for it.
  v_session_id := NULLIF(event -> 'claims' ->> 'session_id', '')::UUID;

  IF v_session_id IS NOT NULL THEN
    INSERT INTO public.user_sessions (user_id, supabase_session_id, active_org_id)
    SELECT uid, v_session_id, COALESCE(public.sign_in_org_instead_of_default(uid), p.org_id)
      FROM public.profiles p
     WHERE p.id = uid
       AND NOT EXISTS (
         SELECT 1 FROM public.user_sessions s
          WHERE s.supabase_session_id = v_session_id
       )
    ON CONFLICT (supabase_session_id) DO NOTHING;
  END IF;

  -- A web session nobody has used for longer than the limit isn't renewed
  -- (128). Only the web reports activity, so iOS, Android and a session whose
  -- platform was never recorded are never checked: the app stays signed in
  -- until the person signs out.
  IF v_session_id IS NOT NULL AND public.web_session_is_idle(v_session_id, uid) THEN
    RETURN jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'Your session has expired. Please sign in again.'
      )
    );
  END IF;

  -- Resolve profile, effective org, membership, org status, and the caller's
  -- employee row for the effective org in a single statement (previously a
  -- separate session lookup fed a second join query). Effective org =
  -- per-session active_org_id (if set) else profiles.org_id; the correlated
  -- subquery resolves it inline so the membership/organization/employee joins
  -- key off it in the same round-trip. When no session_id is present the
  -- subquery matches nothing and COALESCE falls back to profiles.org_id.
  -- Archived orgs (o.archived_at), suspended orgs (o.suspended_at), and
  -- deactivated users (p.deactivated_at) are filtered out. org_role is NOT
  -- coalesced — a NULL value means no membership, which must yield no org
  -- claims (prevents read access to an org the user has no membership for).
  -- e.status is read so the hook can refuse 'removed' employees and expose
  -- 'inactive' downstream as an employee_status claim. Gridmaster / unlinked
  -- super_admin users have no employees row → status is NULL → unaffected.
  SELECT
    eff.org_id              AS org_id,
    CASE WHEN public.is_platform_lead(p.id) THEN 'gridmaster' ELSE 'none' END AS platform_role,
    cm.org_role::TEXT       AS org_role,
    o.slug                  AS org_slug,
    o.name                  AS org_name,
    e.status::TEXT          AS employee_status,
    e.suspended_at          AS employee_suspended_at,
    e.suspended_until       AS employee_suspended_until
  INTO user_profile
  FROM public.profiles p
  CROSS JOIN LATERAL (
    SELECT COALESCE(
      (SELECT s.active_org_id
         FROM public.user_sessions s
        WHERE s.supabase_session_id = v_session_id
          AND s.user_id = uid),
      p.org_id
    ) AS org_id
  ) eff
  LEFT JOIN public.organization_memberships cm
    ON cm.user_id = p.id
   AND cm.org_id = eff.org_id
   AND cm.archived_at IS NULL
  LEFT JOIN public.organizations o
    ON o.id = eff.org_id
   AND o.archived_at IS NULL
   AND o.suspended_at IS NULL
  LEFT JOIN public.employees e
    ON e.user_id = p.id
   AND e.org_id = eff.org_id
  WHERE p.id = uid
    AND p.deactivated_at IS NULL;

  -- Removed employees are denied at the hook. This mirrors the
  -- jwt_refresh_locks 403 envelope above and kills both fresh sign-ins (the
  -- hook fires on signInWithPassword) and silent token refreshes in one place.
  -- The message string is the sentinel the login routes pattern-match on to
  -- surface a friendly "account disabled" UI — keep it stable.
  IF user_profile.employee_status = 'removed' THEN
    RETURN jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'Your account has been disabled. Contact your organization admin.'
      )
    );
  END IF;

  -- A suspended employee (101) keeps their place in the organization and on
  -- the schedule but can't sign in to it. Their other organizations are
  -- unaffected, since the join is to this organization's employee row. The
  -- message is the login routes' sentinel for "Access suspended"; a
  -- suspension with an end (105) adds " Until YYYY-MM-DD." after it.
  IF user_profile.employee_suspended_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'Your access has been suspended. Contact your organization admin.'
          || COALESCE(' Until ' || to_char(user_profile.employee_suspended_until, 'YYYY-MM-DD') || '.', '')
      )
    );
  END IF;

  -- Audit finding F-07: a verified TOTP factor is only known to the auth
  -- schema, so every other layer had to trust the client or pay a round trip
  -- to find out. Recomputed on every mint and refresh, so enrolling or
  -- unenrolling self-heals on the next token rather than stranding anyone.
  claims := jsonb_set(
    claims,
    '{mfa_enrolled}',
    to_jsonb(EXISTS (
      SELECT 1
      FROM auth.mfa_factors AS factor
      WHERE factor.user_id = uid
        AND factor.factor_type = 'totp'
        AND factor.status = 'verified'
    ))
  );

  IF FOUND THEN
    claims := jsonb_set(claims, '{platform_role}', to_jsonb(COALESCE(user_profile.platform_role, 'none')));
    claims := jsonb_set(claims, '{employee_status}', to_jsonb(COALESCE(user_profile.employee_status, 'none')));

    IF user_profile.org_id IS NOT NULL
       AND user_profile.org_role IS NOT NULL
       AND user_profile.org_slug IS NOT NULL THEN
      -- Valid membership + active org → set full org claims
      claims := jsonb_set(claims, '{org_role}',  to_jsonb(user_profile.org_role));
      claims := jsonb_set(claims, '{org_id}',    to_jsonb(user_profile.org_id::TEXT));
      claims := jsonb_set(claims, '{org_slug}',  to_jsonb(user_profile.org_slug));
      claims := jsonb_set(claims, '{org_name}',  to_jsonb(COALESCE(user_profile.org_name, '')));
    ELSE
      -- No membership, no org, or archived org → strip org context.
      -- Explicit removal prevents stale org_id/org_slug from persisting
      -- if the auth server carries forward claims from the previous token.
      claims := jsonb_set(claims, '{org_role}', '"user"');
      claims := claims - 'org_id' - 'org_slug' - 'org_name';
    END IF;
    -- Track last sign-in (debounced to avoid writes on every token refresh)
    UPDATE public.profiles
       SET last_sign_in_at = NOW()
     WHERE id = uid
       AND (last_sign_in_at IS NULL OR last_sign_in_at < NOW() - INTERVAL '5 minutes');

    -- NOTE: the trial clock is NOT started here. The hook fires on every token
    -- mint (including refresh) and sees the session's defaulted/resolved org, not
    -- the subdomain the user actually logged into (reconciliation happens client
    -- side, after this runs), so it cannot target the right org. Trials start on
    -- the first super_admin LOGIN via the start_trial_for_org RPC, called from the
    -- genuine web/mobile login flow. See trial_started_at in 001.
  ELSE
    claims := jsonb_set(claims, '{platform_role}',  '"none"');
    claims := jsonb_set(claims, '{org_role}',       '"user"');
    claims := jsonb_set(claims, '{employee_status}', '"none"');
    claims := claims - 'org_id' - 'org_slug' - 'org_name';
  END IF;

  -- What someone on the DubGrid team holds (180, 185), for routing and for
  -- what to draw. A working role never reaches platform_role, and routes read
  -- the live record. platform_staff_role is the first one, for the version
  -- before this. Kept after the IF FOUND above, which reads the profile
  -- query's result.
  claims := claims - 'platform_staff_role' - 'platform_staff_roles' - 'platform_owner';
  IF claims ->> 'platform_role' = 'gridmaster' THEN
    claims := jsonb_set(claims, '{platform_owner}', to_jsonb(public.platform_rank(uid) = 3));
  ELSE
    v_staff_roles := public.platform_access_of(uid);
    IF cardinality(v_staff_roles) > 0 THEN
      claims := jsonb_set(claims, '{platform_staff_role}', to_jsonb(v_staff_roles[1]));
      claims := jsonb_set(claims, '{platform_staff_roles}', to_jsonb(v_staff_roles));
    END IF;
  END IF;

  RETURN jsonb_build_object('claims', claims);
END;
$function$;

CREATE OR REPLACE FUNCTION public.demote_gridmaster_account(p_target_user_id uuid, p_org_id uuid, p_org_role org_role)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  target_email TEXT;
  target_was_active BOOLEAN := FALSE;
BEGIN
  IF public.is_gridmaster() AND NOT public.caller_has_fresh_proof() THEN
    RAISE EXCEPTION 'STEP_UP_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_platform_owner() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF p_target_user_id = auth.uid() THEN RAISE EXCEPTION 'Cannot demote your own gridmaster account'; END IF;

  SELECT u.email::TEXT, p.deactivated_at IS NULL
  INTO target_email, target_was_active
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.id = p_target_user_id
    AND public.is_platform_lead(p.id)
  FOR UPDATE OF p;

  IF target_email IS NULL THEN RAISE EXCEPTION 'Gridmaster account not found'; END IF;
  IF target_was_active AND public.platform_rank(p_target_user_id) = 3 THEN
    PERFORM public.require_another_owner(p_target_user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.organizations
    WHERE id = p_org_id AND archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Organization not found';
  END IF;

  DELETE FROM public.platform_leads WHERE user_id = p_target_user_id;
  UPDATE public.profiles
  SET org_id = p_org_id,
      updated_at = NOW()
  WHERE id = p_target_user_id;

  INSERT INTO public.organization_memberships (user_id, org_id, org_role, archived_at, archived_by, updated_at)
  VALUES (p_target_user_id, p_org_id, p_org_role, NULL, NULL, NOW())
  ON CONFLICT (user_id, org_id) DO UPDATE
    SET org_role = EXCLUDED.org_role,
        archived_at = NULL,
        archived_by = NULL,
        updated_at = NOW();

  PERFORM public.end_sessions_for_team_change(p_target_user_id);
  RETURN jsonb_build_object('user_id', p_target_user_id, 'email', target_email, 'org_id', p_org_id, 'org_role', p_org_role);
END;
$function$;

CREATE OR REPLACE FUNCTION public.end_succession_with_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
BEGIN
  DELETE FROM public.platform_succession
   WHERE successor_id = (to_jsonb(OLD) ->> TG_ARGV[0])::UUID;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.flag_inactive_accounts(retention_days integer DEFAULT 730)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  flagged_count BIGINT;
BEGIN
  -- Auth check: only service-role (cron) or gridmasters may call this.
  IF auth.uid() IS NOT NULL AND NOT public.is_gridmaster() THEN
    RAISE EXCEPTION 'unauthorized: restricted to service role or gridmaster';
  END IF;

  UPDATE profiles
     SET scheduled_deletion_at  = NOW() + INTERVAL '30 days',
         deactivation_warned_at = NOW()
   WHERE last_sign_in_at IS NOT NULL
     AND last_sign_in_at < NOW() - (retention_days || ' days')::INTERVAL
     AND NOT public.is_platform_lead(id)
     AND scheduled_deletion_at IS NULL;

  GET DIAGNOSTICS flagged_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'flagged_count', flagged_count,
    'retention_days', retention_days,
    'run_at', NOW()
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_all_users_with_profiles()
 RETURNS TABLE(id uuid, email text, platform_role platform_role, org_role org_role, org_id uuid, org_name text, org_slug text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, deactivated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
BEGIN
  IF NOT (public.is_gridmaster() OR public.caller_is_platform_backend()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  RETURN QUERY
  SELECT u.id, u.email::TEXT, 'none'::public.platform_role,
    COALESCE(cm.org_role, 'user'::public.org_role), p.org_id,
    o.name, o.slug, p.created_at, u.last_sign_in_at, p.deactivated_at
  FROM auth.users u
  LEFT JOIN public.profiles p ON u.id = p.id
  LEFT JOIN public.organization_memberships cm ON cm.user_id = p.id AND cm.org_id = p.org_id
  LEFT JOIN public.organizations o ON p.org_id = o.id
  WHERE NOT public.is_platform_lead(u.id)
    AND NOT EXISTS (
      SELECT 1 FROM public.platform_role_assignments team
       WHERE team.user_id = u.id AND team.revoked_at IS NULL
    )
  ORDER BY u.email ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_gridmaster_accounts()
 RETURNS TABLE(id uuid, email text, first_name text, last_name text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, deactivated_at timestamp with time zone, deactivated_by uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
BEGIN
  IF NOT (public.is_gridmaster() OR public.caller_is_platform_backend()) THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  RETURN QUERY
  SELECT u.id, u.email::TEXT, p.first_name, p.last_name,
    p.created_at, u.last_sign_in_at, p.deactivated_at, p.deactivated_by
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE public.is_platform_lead(p.id)
  ORDER BY COALESCE(p.deactivated_at, 'infinity'::TIMESTAMPTZ) DESC, u.email ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_org_users(p_org_id uuid)
 RETURNS TABLE(id uuid, email text, first_name text, last_name text, platform_role platform_role, org_role org_role, admin_permissions jsonb, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, updated_at timestamp with time zone, department_ids bigint[], dept_admin_ids bigint[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
BEGIN
  IF NOT (
    public.is_gridmaster()
    OR (
      public.caller_org_id() = p_org_id
      AND public.caller_org_role() = 'super_admin'
    )
  ) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN QUERY
  SELECT p.id, u.email::TEXT, p.first_name, p.last_name, 'none'::public.platform_role,
    cm.org_role, cm.admin_permissions, p.created_at,
    u.last_sign_in_at, cm.updated_at, cm.department_ids, cm.dept_admin_ids
  FROM public.organization_memberships cm
  JOIN public.profiles p ON p.id = cm.user_id
  JOIN auth.users u ON u.id = cm.user_id
  WHERE cm.org_id = p_org_id
    AND cm.archived_at IS NULL
    AND NOT public.is_platform_lead(p.id)
    AND (public.caller_sees_internal() OR NOT p.is_internal)
  ORDER BY u.email ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_tenant_stats()
 RETURNS TABLE(org_id uuid, user_count bigint, employee_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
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
        AND NOT public.is_platform_lead(p.id)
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
$function$;

CREATE OR REPLACE FUNCTION public.gridmaster_outside_org(p_org_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.profiles AS profile
       WHERE profile.id = auth.uid() AND public.is_platform_lead(profile.id)
     )
     AND public.caller_org_id() IS DISTINCT FROM p_org_id
     AND NOT public.caller_impersonates_org(p_org_id);
$function$;

CREATE OR REPLACE FUNCTION public.is_active_platform_account(p_user_id uuid, p_owner boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.platform_leads AS lead
      JOIN public.profiles AS profile ON profile.id = lead.user_id
     WHERE lead.user_id = p_user_id
       AND (lead.role = 'owner') = p_owner
       AND profile.deactivated_at IS NULL
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_dubgrid_team_account(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND public.is_platform_lead(id))
      OR EXISTS (SELECT 1 FROM public.platform_role_assignments WHERE user_id = p_user_id)
      OR EXISTS (SELECT 1 FROM public.impersonation_sessions WHERE gridmaster_id = p_user_id);
$function$;

CREATE OR REPLACE FUNCTION public.is_gridmaster()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT NOT public.caller_mfa_challenge_pending() AND EXISTS (
    SELECT 1
    FROM public.profiles AS profile
    WHERE profile.id = auth.uid()
      AND public.is_platform_lead(profile.id)
      AND profile.deactivated_at IS NULL
      AND (
        NULLIF(auth.jwt() ->> 'session_id', '')::UUID IS NULL
        OR EXISTS (
          SELECT 1
          FROM public.user_sessions AS session
          WHERE session.user_id = auth.uid()
            AND session.supabase_session_id =
              NULLIF(auth.jwt() ->> 'session_id', '')::UUID
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_platform_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT public.is_gridmaster() AND EXISTS (
    SELECT 1 FROM public.platform_leads WHERE user_id = auth.uid() AND role = 'owner'
  );
$function$;

CREATE OR REPLACE FUNCTION public.notify_gridmasters_of_org_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_type             TEXT;
  v_priority         TEXT := 'normal';
  v_title            TEXT;
  v_message          TEXT;
  v_name             TEXT := COALESCE(NEW.name, 'An organization');
  -- Parallel fan-out to org super_admins for billing-relevant transitions.
  -- Super_admins can't see platform-category rows (org_id = NULL); they need
  -- an org-scoped billing-category row to surface in their inbox.
  v_billing_type     TEXT;
  v_billing_priority TEXT := 'normal';
  v_billing_title    TEXT;
  v_billing_message  TEXT;
  -- Per-transition metadata for the super_admin row. Defaults to empty so the
  -- inbox modal renders just the title + message (no noisy DETAILS block with
  -- the org's own id/name). Set an actionUrl + actionLabel where there is a
  -- concrete next step the super_admin should take.
  v_billing_metadata JSONB := '{}'::jsonb;
  -- The team role whose work this is, beside every Owner and Administrator.
  v_staff_role       public.platform_staff_role := 'operations';
BEGIN
  -- Surface important org lifecycle events to every Owner, and the team role whose work it is, as an in-app
  -- notification, written with org_id = NULL so it shows regardless of the
  -- gridmaster's current org context (the get_notifications RPC returns rows where
  -- org_id IS NULL). Fires on every writer of the organizations table (web login,
  -- mobile login, gridmaster portal, org self-delete, Stripe webhook), so there is
  -- a single source of truth. Emits at most one notification per row change and
  -- returns NULL without inserting for non-noteworthy changes (settings edits,
  -- repeated identical Stripe 'updated' events) to keep the gridmaster feed quiet.
  IF TG_OP = 'INSERT' THEN
    v_type    := 'org_created';
    v_title   := 'New organization created';
    v_message := v_name || ' was just created.';
  ELSIF NEW.trial_started_at IS NOT NULL AND OLD.trial_started_at IS NULL THEN
    v_type    := 'org_trial_started';
    v_title   := 'Trial started';
    v_message := v_name || ' started its trial.';
    -- Super_admins see a billing-flavored welcome alert in their org inbox.
    v_billing_type     := 'billing_subscription_changed';
    v_billing_title    := 'Trial started';
    v_billing_message  := 'Your 14-day free trial is now active. Start a subscription before it ends to keep your team running.';
    v_billing_metadata := jsonb_build_object(
      'actionUrl',   '/settings?section=org-billing',
      'actionLabel', 'Start subscription'
    );
  ELSIF NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL THEN
    v_type     := 'org_archived';
    v_priority := 'high';
    v_title    := 'Organization archived';
    v_message  := v_name || ' was archived.';
  ELSIF NEW.archived_at IS NULL AND OLD.archived_at IS NOT NULL THEN
    v_type    := 'org_restored';
    v_title   := 'Organization restored';
    v_message := v_name || ' was restored.';
  ELSIF NEW.suspended_at IS NOT NULL AND OLD.suspended_at IS NULL THEN
    v_type     := 'org_suspended';
    v_priority := 'high';
    v_title    := 'Organization suspended';
    v_message  := v_name || ' was suspended.';
    -- Super_admins must learn immediately when their org is suspended.
    v_billing_type     := 'billing_subscription_changed';
    v_billing_priority := 'high';
    v_billing_title    := 'Your organization was suspended';
    v_billing_message  := 'Access to your organization has been suspended. Contact support to restore access.';
  ELSIF NEW.suspended_at IS NULL AND OLD.suspended_at IS NOT NULL THEN
    v_type    := 'org_unsuspended';
    v_title   := 'Organization unsuspended';
    v_message := v_name || ' was unsuspended.';
    v_billing_type    := 'billing_subscription_changed';
    v_billing_title   := 'Your organization was unsuspended';
    v_billing_message := 'Access to your organization has been restored.';
  ELSIF NEW.subscription_status IS DISTINCT FROM OLD.subscription_status THEN
    IF OLD.subscription_status = 'trialing' AND NEW.subscription_status = 'active' THEN
      v_type    := 'org_subscription_converted';
      v_title   := 'Trial converted to paid';
      v_message := v_name || ' converted from trial to a paid subscription.';
      v_billing_type    := 'billing_subscription_changed';
      v_billing_title   := 'Welcome to your paid plan';
      v_billing_message := 'Your trial was converted to a paid subscription. Thanks for your support.';
    ELSIF NEW.subscription_status = 'canceled' THEN
      v_type     := 'org_subscription_canceled';
      v_priority := 'high';
      v_title    := 'Subscription canceled';
      v_message  := v_name || ' canceled its subscription.';
      v_billing_type     := 'billing_subscription_changed';
      v_billing_priority := 'high';
      v_billing_title    := 'Subscription canceled';
      v_billing_message  := 'Your subscription was canceled. Resubscribe to keep access after the current period ends.';
    ELSIF NEW.subscription_status IN ('past_due', 'unpaid')
          AND OLD.subscription_status NOT IN ('past_due', 'unpaid') THEN
      -- Fire once when the org first enters a failed-payment state; a later
      -- past_due -> unpaid escalation must not produce a second alert.
      v_type     := 'org_payment_failed';
      v_priority := 'high';
      v_title    := 'Payment failed';
      v_message  := 'A payment for ' || v_name || ' failed.';
      v_billing_type     := 'billing_payment_failed';
      v_billing_priority := 'high';
      v_billing_title    := 'Payment failed';
      v_billing_message  := 'A payment for your subscription failed. Update your payment method to avoid losing access.';
    ELSE
      RETURN NULL;
    END IF;
  ELSE
    RETURN NULL;
  END IF;

  IF v_type IN (
    'org_trial_started', 'org_subscription_converted', 'org_subscription_canceled', 'org_payment_failed'
  ) THEN
    v_staff_role := 'billing';
  END IF;

  -- A notification is a side effect of the org operation that fired this trigger
  -- (trial start, Stripe webhook sync, org create/suspend/archive). Never let a
  -- failure here roll back that operation: swallow and log instead of propagating.
  BEGIN
    INSERT INTO public.notifications (
      user_id, org_id, type, channel, category, priority, title, message, metadata
    )
    SELECT
      p.id, NULL, v_type, 'in_app', 'platform', v_priority, v_title, v_message,
      jsonb_build_object('orgId', NEW.id, 'orgName', NEW.name, 'slug', NEW.slug)
    FROM public.profiles p
    WHERE public.is_platform_lead(p.id) OR EXISTS (
      SELECT 1 FROM public.platform_role_assignments a
       WHERE a.user_id = p.id AND a.revoked_at IS NULL AND a.role = v_staff_role
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify_gridmasters_of_org_event: failed to notify gridmasters for org % (%): %',
      NEW.id, v_type, SQLERRM;
  END;

  -- Parallel super_admin fan-out (only for billing-relevant transitions where
  -- v_billing_type was set above). Org-scoped (org_id = NEW.id) so the row
  -- appears in the super_admin's org inbox under the billing category.
  IF v_billing_type IS NOT NULL THEN
    BEGIN
      INSERT INTO public.notifications (
        user_id, org_id, type, channel, category, priority, title, message, metadata
      )
      SELECT
        cm.user_id, NEW.id, v_billing_type, 'in_app', 'billing', v_billing_priority,
        v_billing_title, v_billing_message, v_billing_metadata
      FROM public.organization_memberships cm
      WHERE cm.org_id = NEW.id
        AND cm.org_role = 'super_admin'
        AND cm.archived_at IS NULL;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'notify_gridmasters_of_org_event: failed to notify super_admins for org % (%): %',
        NEW.id, v_billing_type, SQLERRM;
    END;
  END IF;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_actor_has_role(p_actor_id uuid, p_roles platform_staff_role[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.profiles actor
     WHERE actor.id = p_actor_id
       AND actor.deactivated_at IS NULL
       AND actor.terminated_at IS NULL
       AND (
         public.is_platform_lead(actor.id)
         OR EXISTS (
           SELECT 1 FROM public.platform_role_assignments assignment
            WHERE assignment.user_id = actor.id
              AND assignment.revoked_at IS NULL
              AND assignment.role = ANY (p_roles)
         )
       )
  );
$function$;

CREATE OR REPLACE FUNCTION public.platform_rank(p_user_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT COALESCE(
    (SELECT CASE role WHEN 'owner' THEN 3 ELSE 2 END
       FROM public.platform_leads WHERE user_id = p_user_id),
    (SELECT 1 FROM public.platform_role_assignments
      WHERE user_id = p_user_id AND revoked_at IS NULL LIMIT 1),
    0
  );
$function$;

CREATE OR REPLACE FUNCTION public.promote_gridmaster_by_email(p_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  target_user_id UUID;
BEGIN
  IF public.is_gridmaster() AND NOT public.caller_has_fresh_proof() THEN
    RAISE EXCEPTION 'STEP_UP_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_platform_owner() THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  SELECT id INTO target_user_id
  FROM auth.users
  WHERE lower(email::TEXT) = lower(p_email);

  IF target_user_id IS NULL THEN
    RAISE EXCEPTION 'User with email % not found', p_email;
  END IF;

  UPDATE public.organization_memberships
  SET archived_at = COALESCE(archived_at, NOW()),
      archived_by = auth.uid(),
      updated_at = NOW()
  WHERE user_id = target_user_id
    AND archived_at IS NULL;

  INSERT INTO public.profiles (id, org_id, updated_at)
  VALUES (target_user_id, NULL, NOW())
  ON CONFLICT (id) DO UPDATE SET org_id = NULL, updated_at = NOW();
  INSERT INTO public.platform_leads (user_id, role, granted_by)
  VALUES (target_user_id, 'owner', auth.uid())
  ON CONFLICT (user_id) DO UPDATE
    SET role = 'owner', granted_by = EXCLUDED.granted_by, granted_at = now();

  PERFORM public.end_sessions_for_team_change(target_user_id);
  RETURN jsonb_build_object('user_id', target_user_id, 'email', p_email);
END;
$function$;

CREATE OR REPLACE FUNCTION public.publish_schedule_unguarded(p_org_id uuid, p_start_date date, p_end_date date, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_changes JSONB[] := '{}'::JSONB[];
  v_change_count INTEGER := 0;
  v_history_id UUID;
  v_note_new INTEGER := 0;
  v_note_deleted INTEGER := 0;
  v_need_changes INTEGER := 0;
  v_actor_id UUID := COALESCE(auth.uid(), p_actor_id);
  v_is_gridmaster BOOLEAN := FALSE;
  v_org_role public.org_role := 'user'::public.org_role;
  r RECORD;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: missing actor identity';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = v_actor_id
      AND public.is_platform_lead(id)
  )
  INTO v_is_gridmaster;

  SELECT COALESCE(
    (
      SELECT cm.org_role
      FROM public.organization_memberships cm
      WHERE cm.user_id = v_actor_id
        AND cm.org_id = p_org_id
        AND cm.archived_at IS NULL
      LIMIT 1
    ),
    'user'::public.org_role
  )
  INTO v_org_role;

  IF NOT (
    v_is_gridmaster
    OR v_org_role::TEXT IN ('super_admin', 'admin')
  ) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to publish schedule';
  END IF;

  -- Enforce canPublishSchedule for admins (super_admin and gridmaster bypass)
  IF v_org_role::TEXT = 'admin' AND NOT v_is_gridmaster THEN
    IF NOT COALESCE(
      (SELECT (cm.admin_permissions->>'canPublishSchedule')::BOOLEAN
       FROM public.organization_memberships cm
       WHERE cm.user_id = v_actor_id
         AND cm.org_id = p_org_id
         AND cm.archived_at IS NULL),
      FALSE
    ) THEN
      RAISE EXCEPTION 'Unauthorized: you do not have permission to publish the schedule';
    END IF;
  END IF;

  -- Advisory lock prevents concurrent publishes for same org
  PERFORM pg_advisory_xact_lock(hashtext('publish_schedule_' || p_org_id::TEXT));

  -- Capture draft changes from canonical schedule cells and promote them.
  FOR r IN
    SELECT
      c.id AS cell_id,
      c.emp_id,
      c.date,
      c.series_id,
      c.from_recurring,
      c.focus_area_id,
      c.updated_by,
      draft.state_kind AS draft_state_kind,
      draft.absence_type_id AS draft_absence_type_id,
      draft.custom_start_time AS draft_custom_start,
      draft.custom_end_time AS draft_custom_end,
      draft.shift_ids AS draft_shift_ids,
      draft.job_ids AS draft_job_ids,
      draft.is_mentored_flags AS draft_is_mentored_flags,
      draft.absence_start_time AS draft_absence_start,
      draft.absence_end_time AS draft_absence_end,
      published.state_kind AS published_state_kind,
      published.absence_type_id AS published_absence_type_id,
      published.custom_start_time AS published_custom_start,
      published.custom_end_time AS published_custom_end,
      published.shift_ids AS published_shift_ids,
      published.job_ids AS published_job_ids,
      published.is_mentored_flags AS published_is_mentored_flags,
      published.absence_start_time AS published_absence_start,
      published.absence_end_time AS published_absence_end
    FROM (
      SELECT c.*
      FROM public.schedule_cells c
      WHERE c.org_id = p_org_id
        AND c.date >= p_start_date
        AND c.date <= p_end_date
        AND EXISTS (
          SELECT 1 FROM public.schedule_cell_snapshots d
          WHERE d.cell_id = c.id AND d.org_id = c.org_id AND d.snapshot_kind = 'draft'
        )
      OFFSET 0
    ) c
    JOIN LATERAL public.get_schedule_cell_snapshot_payload(
      p_org_id,
      c.emp_id,
      c.date,
      'draft'
    ) AS draft ON TRUE
    LEFT JOIN LATERAL public.get_schedule_cell_snapshot_payload(
      p_org_id,
      c.emp_id,
      c.date,
      'published'
    ) AS published ON TRUE
    -- Same order discard_schedule_drafts takes its locks in. Without it the
    -- scan returned cells in date order while the discard locked them by id,
    -- so two overlapping ranges running at once took the same rows in
    -- opposite orders and Postgres killed one with a deadlock (reproduced on
    -- two connections, SQLSTATE 40P01). No data was ever lost; the caller
    -- just saw a 500 instead of waiting its turn.
    ORDER BY c.id
  LOOP
    -- A draft that matches its published snapshot (an edit that was undone
    -- before publishing) changes nothing: recording it made the history say
    -- "1 edited", tinted the cell in the change overlay with nothing to show,
    -- and told the employee their shift was changed. Drop the draft and move on.
    IF r.draft_state_kind <> 'deleted'
      AND r.published_state_kind IS NOT DISTINCT FROM r.draft_state_kind
      AND r.published_absence_type_id IS NOT DISTINCT FROM r.draft_absence_type_id
      AND r.published_custom_start IS NOT DISTINCT FROM r.draft_custom_start
      AND r.published_custom_end IS NOT DISTINCT FROM r.draft_custom_end
      AND r.published_absence_start IS NOT DISTINCT FROM r.draft_absence_start
      AND r.published_absence_end IS NOT DISTINCT FROM r.draft_absence_end
      AND COALESCE(r.published_shift_ids, '{}'::BIGINT[]) = COALESCE(r.draft_shift_ids, '{}'::BIGINT[])
      AND COALESCE(r.published_job_ids, '{}'::BIGINT[]) = COALESCE(r.draft_job_ids, '{}'::BIGINT[])
      AND COALESCE(r.published_is_mentored_flags, '{}'::BOOLEAN[]) = COALESCE(r.draft_is_mentored_flags, '{}'::BOOLEAN[])
    THEN
      DELETE FROM public.schedule_cell_snapshots
      WHERE cell_id = r.cell_id
        AND snapshot_kind = 'draft';
      CONTINUE;
    END IF;

    v_change_count := v_change_count + 1;
    v_changes := array_append(v_changes, jsonb_build_object(
      'empId', r.emp_id,
      'date', r.date,
      'kind', CASE
        WHEN r.draft_state_kind = 'deleted' THEN 'deleted'
        WHEN r.published_state_kind IS NULL THEN 'new'
        ELSE 'modified'
      END,
      'fromState', CASE
        WHEN r.published_state_kind IS NULL THEN NULL
        ELSE public.cell_state_with_shift_keys(
          public.build_schedule_cell_state_json(
          r.published_state_kind,
          r.published_shift_ids,
          r.published_job_ids,
          r.published_absence_type_id,
          r.published_custom_start,
          r.published_custom_end,
          r.series_id,
          r.from_recurring,
          COALESCE(r.published_is_mentored_flags, '{}'::BOOLEAN[]),
          p_absence_start_time => r.published_absence_start,
          p_absence_end_time => r.published_absence_end
        ),
          public.cell_snapshot_shift_keys(p_org_id, r.emp_id, r.date, 'published')
        )
      END,
      'toState', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE public.cell_state_with_shift_keys(
          public.build_schedule_cell_state_json(
          r.draft_state_kind,
          r.draft_shift_ids,
          r.draft_job_ids,
          r.draft_absence_type_id,
          r.draft_custom_start,
          r.draft_custom_end,
          r.series_id,
          r.from_recurring,
          COALESCE(r.draft_is_mentored_flags, '{}'::BOOLEAN[]),
          p_absence_start_time => r.draft_absence_start,
          p_absence_end_time => r.draft_absence_end
        ),
          public.cell_snapshot_shift_keys(p_org_id, r.emp_id, r.date, 'draft')
        )
      END,
      'fromAbsenceTypeId', r.published_absence_type_id,
      'toAbsenceTypeId', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE r.draft_absence_type_id
      END,
      'updatedBy', r.updated_by,
      'fromCustomStart', r.published_custom_start,
      'fromCustomEnd', r.published_custom_end,
      'toCustomStart', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE r.draft_custom_start
      END,
      'toCustomEnd', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE r.draft_custom_end
      END
    ));

    IF r.draft_state_kind = 'deleted' THEN
      DELETE FROM public.schedule_cells
      WHERE id = r.cell_id;
    ELSE
      PERFORM public.write_schedule_cell_snapshot_internal(
        p_org_id,
        r.emp_id,
        r.date,
        'published',
        r.draft_state_kind,
        COALESCE(r.draft_shift_ids, '{}'::BIGINT[]),
        COALESCE(r.draft_job_ids, '{}'::BIGINT[]),
        r.draft_absence_type_id,
        r.draft_custom_start,
        r.draft_custom_end,
        r.series_id,
        r.from_recurring,
        r.focus_area_id,
        NULL,
        v_actor_id,
        COALESCE(r.draft_is_mentored_flags, '{}'::BOOLEAN[]),
        p_absence_start_time => r.draft_absence_start,
        p_absence_end_time => r.draft_absence_end
      );

      DELETE FROM public.schedule_cell_snapshots
      WHERE cell_id = r.cell_id
        AND snapshot_kind = 'draft';

      PERFORM public.prune_empty_schedule_cell(r.cell_id);
    END IF;
  END LOOP;

  -- Count note changes
  SELECT COUNT(*) INTO v_note_new FROM public.schedule_notes
  WHERE org_id = p_org_id AND date >= p_start_date AND date <= p_end_date AND status = 'draft';
  SELECT COUNT(*) INTO v_note_deleted FROM public.schedule_notes
  WHERE org_id = p_org_id AND date >= p_start_date AND date <= p_end_date AND status = 'draft_deleted';

  v_change_count := v_change_count + v_note_new + v_note_deleted;

  -- Added open shifts (161): each need whose draft differs from what staff
  -- see is a change. The draft becomes the published count, and a need
  -- published at nothing goes.
  SELECT COUNT(*) INTO v_need_changes
  FROM public.day_staffing_needs
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND draft_needed IS NOT NULL
    AND draft_needed IS DISTINCT FROM COALESCE(needed, 0);

  UPDATE public.day_staffing_needs
  SET needed = draft_needed, draft_needed = NULL, updated_by = v_actor_id, updated_at = now()
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND draft_needed IS NOT NULL;

  DELETE FROM public.day_staffing_needs
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND needed = 0
    AND draft_needed IS NULL;

  v_change_count := v_change_count + v_need_changes;

  -- Insert publish_history record
  INSERT INTO public.publish_history (org_id, published_by, start_date, end_date, change_count)
  VALUES (p_org_id, v_actor_id, p_start_date, p_end_date, v_change_count)
  RETURNING id INTO v_history_id;

  -- Explode the in-memory changes array into one row per changed cell.
  INSERT INTO public.schedule_publish_changes (
    publish_history_id, org_id, emp_id, date, kind, from_state, to_state,
    from_absence_type_id, to_absence_type_id, updated_by,
    from_custom_start, from_custom_end, to_custom_start, to_custom_end
  )
  SELECT
    v_history_id,
    p_org_id,
    (c->>'empId')::UUID,
    (c->>'date')::DATE,
    c->>'kind',
    c->'fromState',
    c->'toState',
    NULLIF(c->>'fromAbsenceTypeId', '')::BIGINT,
    NULLIF(c->>'toAbsenceTypeId', '')::BIGINT,
    NULLIF(c->>'updatedBy', '')::UUID,
    -- Snapshot times are pipe-delimited per segment ("07:00|15:00" for a
    -- double shift). These TIME columns are a legacy summary the client only
    -- reads when a change carries no state JSON, so keep the first segment's
    -- time rather than failing the whole publish on the delimiter.
    NULLIF(split_part(COALESCE(c->>'fromCustomStart', ''), '|', 1), '')::TIME,
    NULLIF(split_part(COALESCE(c->>'fromCustomEnd', ''), '|', 1), '')::TIME,
    NULLIF(split_part(COALESCE(c->>'toCustomStart', ''), '|', 1), '')::TIME,
    NULLIF(split_part(COALESCE(c->>'toCustomEnd', ''), '|', 1), '')::TIME
  FROM unnest(v_changes) AS c;

  -- Notes: draft → published
  UPDATE public.schedule_notes
  SET status = 'published', updated_at = NOW()
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND status = 'draft';

  -- Notes: finalize deletions
  DELETE FROM public.schedule_notes
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND status = 'draft_deleted';

  -- Purge old history (keep last 100 per org)
  DELETE FROM public.publish_history
  WHERE org_id = p_org_id
    AND id NOT IN (
      SELECT id FROM public.publish_history
      WHERE org_id = p_org_id
      ORDER BY published_at DESC
      LIMIT 100
    );

  RETURN v_history_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.purge_scheduled_accounts()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  rec         RECORD;
  purged_count BIGINT := 0;
BEGIN
  -- Auth check: only service-role (cron) or gridmasters may call this.
  IF auth.uid() IS NOT NULL AND NOT public.is_gridmaster() THEN
    RAISE EXCEPTION 'unauthorized: restricted to service role or gridmaster';
  END IF;

  FOR rec IN
    SELECT id FROM profiles
     WHERE scheduled_deletion_at IS NOT NULL
       AND scheduled_deletion_at <= NOW()
       AND NOT public.is_platform_lead(id)
  LOOP
    PERFORM gdpr_erase_user_data(rec.id);
    purged_count := purged_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'purged_count', purged_count,
    'run_at', NOW()
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.require_another_owner(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('platform_owners'));
  IF NOT EXISTS (
    SELECT 1 FROM public.platform_leads AS lead
      JOIN public.profiles AS profile ON profile.id = lead.user_id
     WHERE lead.role = 'owner' AND profile.deactivated_at IS NULL AND lead.user_id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'TEAM_LAST_OWNER';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_platform_role(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_previous TEXT[];
BEGIN
  PERFORM public.require_platform_rank_over(p_user_id);
  v_previous := public.platform_access_of(p_user_id);
  IF v_previous = ARRAY['owner'] THEN RAISE EXCEPTION 'TEAM_ACCOUNT_IS_OWNER'; END IF;
  IF cardinality(v_previous) = 0 THEN RAISE EXCEPTION 'TEAM_ACCOUNT_NOT_FOUND'; END IF;

  UPDATE public.platform_role_assignments
     SET revoked_at = now(), revoked_by = auth.uid()
   WHERE user_id = p_user_id AND revoked_at IS NULL;
  DELETE FROM public.platform_leads WHERE user_id = p_user_id;
  UPDATE public.profiles
     SET org_id = NULL, updated_at = now()
   WHERE id = p_user_id;
  PERFORM public.end_sessions_for_team_change(p_user_id);

  RETURN jsonb_build_object('user_id', p_user_id, 'previous', to_jsonb(v_previous));
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_job_shift_overrides_unguarded(p_job_id bigint, p_time_overrides jsonb DEFAULT '{}'::jsonb, p_color_overrides jsonb DEFAULT '{}'::jsonb, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_org_id UUID;
  -- check_admin_permission_for_org() reads auth.uid()/auth.jwt(), which are
  -- empty when this RPC is invoked via a service-role client (no JWT
  -- context) — accept an explicit actor id for that case, same pattern as
  -- publish_schedule().
  v_actor_id UUID := COALESCE(auth.uid(), p_actor_id);
  v_is_gridmaster BOOLEAN := FALSE;
  v_org_role public.org_role := 'user'::public.org_role;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: missing actor identity';
  END IF;

  SELECT org_id INTO v_org_id FROM public.jobs WHERE id = p_job_id;
  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Job not found';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = v_actor_id AND public.is_platform_lead(id)
  ) INTO v_is_gridmaster;

  SELECT COALESCE(
    (SELECT cm.org_role FROM public.organization_memberships cm
     WHERE cm.user_id = v_actor_id AND cm.org_id = v_org_id AND cm.archived_at IS NULL LIMIT 1),
    'user'::public.org_role
  ) INTO v_org_role;

  IF NOT (v_is_gridmaster OR v_org_role::TEXT IN ('super_admin', 'admin')) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to manage schedule definitions';
  END IF;

  IF v_org_role::TEXT = 'admin' AND NOT v_is_gridmaster THEN
    IF NOT COALESCE(
      (SELECT (cm.admin_permissions->>'canManageScheduleDefinitions')::BOOLEAN
       FROM public.organization_memberships cm
       WHERE cm.user_id = v_actor_id AND cm.org_id = v_org_id AND cm.archived_at IS NULL),
      FALSE
    ) THEN
      RAISE EXCEPTION 'Unauthorized: you do not have permission to manage schedule definitions';
    END IF;
  END IF;

  -- Remove overrides for shifts no longer present in either map.
  DELETE FROM public.job_shift_overrides jso
  WHERE jso.job_id = p_job_id
    AND jso.shift_id::TEXT NOT IN (
      SELECT jsonb_object_keys(p_time_overrides)
      UNION
      SELECT jsonb_object_keys(p_color_overrides)
    );

  -- Upsert one row per shift_id present in either map.
  INSERT INTO public.job_shift_overrides (job_id, org_id, shift_id, start_time, end_time, color)
  SELECT
    p_job_id,
    v_org_id,
    shift_ids.shift_id,
    NULLIF(p_time_overrides -> shift_ids.shift_id::TEXT ->> 'startTime', '')::TIME,
    NULLIF(p_time_overrides -> shift_ids.shift_id::TEXT ->> 'endTime', '')::TIME,
    NULLIF(p_color_overrides ->> shift_ids.shift_id::TEXT, '')
  FROM (
    SELECT jsonb_object_keys(p_time_overrides)::BIGINT AS shift_id
    UNION
    SELECT jsonb_object_keys(p_color_overrides)::BIGINT AS shift_id
  ) shift_ids
  ON CONFLICT (job_id, shift_id) DO UPDATE SET
    start_time = EXCLUDED.start_time,
    end_time = EXCLUDED.end_time,
    color = EXCLUDED.color,
    updated_at = now();

  -- Drop rows that ended up with no override data at all (mirrors the
  -- client's normalizeShiftTimeOverrides/normalizeShiftColorOverrides
  -- dropping empty entries).
  DELETE FROM public.job_shift_overrides
  WHERE job_id = p_job_id
    AND start_time IS NULL AND end_time IS NULL AND color IS NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_platform_team_access(p_email text, p_access text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_user_id  UUID;
  v_caller   INTEGER;
  v_previous TEXT[];
  v_admin    BOOLEAN := p_access = ARRAY['administrator'];
  v_roles    public.platform_staff_role[];
BEGIN
  IF NOT public.is_gridmaster() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF COALESCE(cardinality(p_access), 0) = 0 THEN RAISE EXCEPTION 'TEAM_ACCESS_REQUIRED'; END IF;

  SELECT u.id INTO v_user_id
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
   WHERE lower(u.email::TEXT) = lower(trim(p_email))
     FOR UPDATE OF p;
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'TEAM_ACCOUNT_NOT_FOUND'; END IF;

  v_caller := public.require_platform_rank_over(v_user_id);
  IF public.platform_rank(v_user_id) = 3 THEN RAISE EXCEPTION 'TEAM_ACCOUNT_IS_OWNER'; END IF;
  IF v_admin AND v_caller < 3 THEN RAISE EXCEPTION 'TEAM_ACCOUNT_ABOVE_YOU'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.organization_memberships AS membership
      JOIN public.organizations AS organization ON organization.id = membership.org_id
     WHERE membership.user_id = v_user_id
       AND membership.archived_at IS NULL
       AND NOT organization.sandbox_is_sample
  ) THEN
    RAISE EXCEPTION 'TEAM_ACCOUNT_IN_ORGANIZATION';
  END IF;

  v_roles := CASE WHEN v_admin THEN '{}' ELSE p_access::public.platform_staff_role[] END;
  v_previous := public.platform_access_of(v_user_id);
  IF v_previous @> p_access AND v_previous <@ p_access THEN
    RETURN jsonb_build_object('user_id', v_user_id, 'previous', to_jsonb(v_previous));
  END IF;

  UPDATE public.platform_role_assignments
     SET revoked_at = now(), revoked_by = auth.uid()
   WHERE user_id = v_user_id AND revoked_at IS NULL AND NOT role = ANY (v_roles);
  -- Leaves no default organization for the next sign-in to resolve.
  UPDATE public.profiles
     SET org_id = NULL, updated_at = now()
   WHERE id = v_user_id;
  IF v_admin THEN
    INSERT INTO public.platform_leads (user_id, role, granted_by)
    VALUES (v_user_id, 'administrator', auth.uid());
  ELSE
    DELETE FROM public.platform_leads WHERE user_id = v_user_id;
  END IF;
  INSERT INTO public.platform_role_assignments (user_id, role, assigned_by)
  SELECT v_user_id, wanted, auth.uid() FROM (SELECT DISTINCT unnest(v_roles) AS wanted) roles
  ON CONFLICT (user_id, role) WHERE revoked_at IS NULL DO NOTHING;
  PERFORM public.end_sessions_for_team_change(v_user_id);

  RETURN jsonb_build_object('user_id', v_user_id, 'previous', to_jsonb(v_previous));
END;
$function$;

CREATE OR REPLACE FUNCTION public.sign_in_organizations_for_email(p_email text)
 RETURNS TABLE(org_name text, org_slug text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT organization.name, organization.slug
  FROM auth.users AS account
  JOIN public.profiles AS profile ON profile.id = account.id
  JOIN public.organization_memberships AS membership ON membership.user_id = account.id
  JOIN public.organizations AS organization ON organization.id = membership.org_id
  LEFT JOIN public.employees AS employee
    ON employee.org_id = membership.org_id
   AND employee.user_id = membership.user_id
  WHERE account.email = lower(btrim(p_email))
    AND account.deleted_at IS NULL
    AND (account.banned_until IS NULL OR account.banned_until <= now())
    AND NOT public.is_platform_lead(profile.id)
    AND profile.deactivated_at IS NULL
    AND membership.archived_at IS NULL
    AND organization.archived_at IS NULL
    AND organization.suspended_at IS NULL
    AND organization.workspace_kind = 'real'
    AND employee.suspended_at IS NULL
    AND employee.status IS DISTINCT FROM 'removed'
  ORDER BY organization.name, organization.slug
  LIMIT 20;
$function$;

CREATE OR REPLACE FUNCTION public.terminate_user_account(p_actor_id uuid, p_target_user_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_target      public.profiles;
  v_memberships INTEGER;
  v_employees   INTEGER;
BEGIN
  PERFORM public.assert_platform_actor(p_actor_id);
  IF p_target_user_id = p_actor_id THEN
    RAISE EXCEPTION 'You cannot terminate your own account';
  END IF;
  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'A reason is required';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_target_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account not found';
  END IF;
  IF public.is_platform_lead(p_target_user_id) THEN
    RAISE EXCEPTION 'Gridmaster accounts are managed from Gridmaster Accounts';
  END IF;
  IF v_target.terminated_at IS NOT NULL THEN
    RAISE EXCEPTION 'This account is already terminated';
  END IF;

  UPDATE public.profiles
     SET terminated_at = NOW(),
         terminated_by = p_actor_id,
         terminated_reason = trim(p_reason),
         org_id = NULL,
         updated_at = NOW()
   WHERE id = p_target_user_id;

  -- Order matters: the membership guard allows archiving, and the employee
  -- guard allows moving to 'removed', so both run after the flag is set.
  UPDATE public.organization_memberships
     SET archived_at = NOW(), archived_by = p_actor_id, updated_at = NOW()
   WHERE user_id = p_target_user_id AND archived_at IS NULL;
  GET DIAGNOSTICS v_memberships = ROW_COUNT;

  UPDATE public.employees
     SET status = 'removed',
         status_changed_at = NOW(),
         updated_at = NOW()
   WHERE user_id = p_target_user_id AND status <> 'removed';
  GET DIAGNOSTICS v_employees = ROW_COUNT;

  DELETE FROM public.user_sessions WHERE user_id = p_target_user_id;

  INSERT INTO public.jwt_refresh_locks (user_id, locked_until, reason)
    VALUES (p_target_user_id, NOW() + INTERVAL '5 minutes', 'account_terminated')
  ON CONFLICT (user_id) DO UPDATE
    SET locked_until = NOW() + INTERVAL '5 minutes', reason = 'account_terminated';

  RETURN jsonb_build_object(
    'user_id', p_target_user_id,
    'memberships_archived', v_memberships,
    'employees_removed', v_employees
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_mobile_employee_with_audit(p_org_id uuid, p_employee_id uuid, p_expected_version integer, p_first_name text, p_last_name text, p_phone text, p_email text, p_contact_notes text, p_certification_id bigint, p_focus_area_ids bigint[], p_role_ids bigint[], p_department_ids bigint[], p_employment_type employee_employment_type, p_actor_id uuid, p_actor_email text, p_audit_details jsonb DEFAULT NULL::jsonb, p_ip_address inet DEFAULT NULL::inet, p_user_agent text DEFAULT NULL::text)
 RETURNS employees
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_employee public.employees%ROWTYPE;
  v_is_gridmaster BOOLEAN := FALSE;
  v_membership public.organization_memberships%ROWTYPE;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: missing actor identity';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_actor_id AND public.is_platform_lead(id)
  ) INTO v_is_gridmaster;

  SELECT * INTO v_membership
  FROM public.organization_memberships
  WHERE user_id = p_actor_id AND org_id = p_org_id AND archived_at IS NULL
  LIMIT 1;

  IF NOT (
    v_is_gridmaster
    OR v_membership.org_role = 'super_admin'
    OR (
      v_membership.org_role = 'admin'
      AND COALESCE((v_membership.admin_permissions->>'canManageEmployees')::BOOLEAN, FALSE)
    )
  ) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to manage employees';
  END IF;

  UPDATE public.employees
  SET
    first_name = p_first_name,
    last_name = p_last_name,
    phone = p_phone,
    email = p_email,
    contact_notes = p_contact_notes,
    certification_id = p_certification_id,
    focus_area_ids = p_focus_area_ids,
    role_ids = p_role_ids,
    department_ids = p_department_ids,
    employment_type = COALESCE(p_employment_type, employment_type),
    version = p_expected_version + 1
  WHERE id = p_employee_id
    AND org_id = p_org_id
    AND version = p_expected_version
  RETURNING * INTO v_employee;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF p_audit_details IS NOT NULL THEN
    INSERT INTO public.audit_log (
      org_id, actor_id, actor_email, action, resource_type, resource_id,
      details, ip_address, user_agent
    ) VALUES (
      p_org_id, p_actor_id, p_actor_email, 'employee.updated', 'employee', p_employee_id::TEXT,
      p_audit_details, p_ip_address, p_user_agent
    );
  END IF;

  RETURN v_employee;
END;
$function$;

CREATE OR REPLACE FUNCTION public.user_can_approve_shift_requests(p_user_id uuid, p_org_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT p_user_id IS NOT NULL AND (
    EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = p_user_id
        AND public.is_platform_lead(profile.id)
        AND profile.deactivated_at IS NULL
    )
    OR EXISTS (
      SELECT 1
      FROM public.organization_memberships AS membership
      JOIN public.profiles AS profile
        ON profile.id = membership.user_id
       AND profile.deactivated_at IS NULL
      WHERE membership.user_id = p_user_id
        AND membership.org_id = p_org_id
        AND membership.archived_at IS NULL
        AND (
          membership.org_role = 'super_admin'
          OR (
            membership.org_role = 'admin'
            AND COALESCE((membership.admin_permissions->>'canApproveShiftRequests')::BOOLEAN, FALSE)
          )
        )
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.end_team_role_for_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  UPDATE public.platform_role_assignments
     SET revoked_at = now(), revoked_by = auth.uid()
   WHERE user_id = NEW.user_id AND revoked_at IS NULL;
  RETURN NEW;
END;
$$;
DROP TRIGGER end_team_role_for_owner ON public.profiles;
CREATE TRIGGER end_team_role_for_owner
  AFTER INSERT ON public.platform_leads
  FOR EACH ROW EXECUTE FUNCTION public.end_team_role_for_owner();

-- A successor is an active Administrator: becoming an Owner, leaving or being
-- deactivated ends the arrangement.
DROP TRIGGER end_succession_with_role ON public.profiles;
CREATE TRIGGER end_succession_with_deactivation
  AFTER UPDATE OF deactivated_at ON public.profiles
  FOR EACH ROW WHEN (NEW.deactivated_at IS NOT NULL)
  EXECUTE FUNCTION public.end_succession_with_role('id');
CREATE TRIGGER end_succession_with_promotion
  AFTER UPDATE OF role ON public.platform_leads
  FOR EACH ROW WHEN (NEW.role = 'owner')
  EXECUTE FUNCTION public.end_succession_with_role('user_id');
CREATE TRIGGER end_succession_with_departure
  AFTER DELETE ON public.platform_leads
  FOR EACH ROW EXECUTE FUNCTION public.end_succession_with_role('user_id');

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.profiles AS profile
      FULL JOIN public.platform_leads AS lead ON lead.user_id = profile.id
     WHERE (profile.platform_role = 'gridmaster') IS DISTINCT FROM (lead.user_id IS NOT NULL)
        OR profile.is_platform_owner IS DISTINCT FROM COALESCE(lead.role = 'owner', FALSE)
  ) THEN
    RAISE EXCEPTION 'An Owner or Administrator did not carry over, so nothing was changed';
  END IF;
END;
$$;
