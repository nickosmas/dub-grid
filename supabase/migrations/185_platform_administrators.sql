-- 185: Administrators, several roles per person, and a log nobody rewrites
-- (item 69f).
--
-- An Administrator is a Gridmaster without the Owner mark, so everything a
-- customer needs works for them already, impersonation included. What stays
-- with the Owner asks for the mark, which starts false: a check that is
-- missed, or an account that is made some other way, refuses rather than
-- grants. Every Gridmaster there is today keeps the mark.
--
-- One rule decides who may change whom: you can manage anyone below you, and
-- never yourself, your equals or anyone above you. The exceptions are the
-- Owner, who manages other Owners, and an emergency: an Administrator may
-- deactivate another, and only an Owner undoes it.

ALTER TABLE public.profiles
  ADD COLUMN is_platform_owner BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE public.profiles SET is_platform_owner = TRUE WHERE platform_role = 'gridmaster';
ALTER TABLE public.profiles ADD CONSTRAINT platform_owner_is_gridmaster
  CHECK (NOT is_platform_owner OR platform_role = 'gridmaster');
COMMENT ON COLUMN public.profiles.is_platform_owner IS
  'An Owner of DubGrid. A Gridmaster without it is an Administrator.';

CREATE OR REPLACE FUNCTION public.is_platform_owner()
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT public.is_gridmaster() AND EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_platform_owner
  );
$$;
REVOKE ALL ON FUNCTION public.is_platform_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_owner() TO authenticated, service_role;

-- 3 for an Owner, 2 for an Administrator, 1 for a working role, 0 for nobody.
CREATE OR REPLACE FUNCTION public.platform_rank(p_user_id UUID)
RETURNS INTEGER
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT COALESCE((
    SELECT CASE
      WHEN p.is_platform_owner THEN 3
      WHEN p.platform_role = 'gridmaster' THEN 2
      WHEN EXISTS (
        SELECT 1 FROM public.platform_role_assignments a
         WHERE a.user_id = p.id AND a.revoked_at IS NULL
      ) THEN 1
      ELSE 0
    END
    FROM public.profiles p WHERE p.id = p_user_id
  ), 0);
$$;
REVOKE ALL ON FUNCTION public.platform_rank(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_rank(UUID) TO service_role;

-- Refuses a caller who may not change this account, and returns the caller's rank.
CREATE OR REPLACE FUNCTION public.require_platform_rank_over(p_user_id UUID)
RETURNS INTEGER
LANGUAGE PLPGSQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_caller INTEGER;
BEGIN
  IF NOT public.is_gridmaster() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.caller_has_fresh_proof() THEN
    RAISE EXCEPTION 'STEP_UP_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_user_id = auth.uid() THEN RAISE EXCEPTION 'TEAM_ACCOUNT_IS_YOURS'; END IF;
  v_caller := public.platform_rank(auth.uid());
  IF v_caller <= public.platform_rank(p_user_id) AND v_caller < 3 THEN
    RAISE EXCEPTION 'TEAM_ACCOUNT_ABOVE_YOU';
  END IF;
  RETURN v_caller;
END;
$$;
REVOKE ALL ON FUNCTION public.require_platform_rank_over(UUID) FROM PUBLIC, anon, authenticated;

-- Several working roles per person.
DROP INDEX public.platform_role_assignments_one_active;
CREATE UNIQUE INDEX platform_role_assignments_one_active
  ON public.platform_role_assignments (user_id, role) WHERE revoked_at IS NULL;
COMMENT ON TABLE public.platform_role_assignments IS
  'DubGrid working roles, one or more active per person; past ones stay as history';

-- What someone on the team holds, as the portal names it.
CREATE OR REPLACE FUNCTION public.platform_access_of(p_user_id UUID)
RETURNS TEXT[]
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT CASE public.platform_rank(p_user_id)
    WHEN 3 THEN ARRAY['owner']
    WHEN 2 THEN ARRAY['administrator']
    ELSE ARRAY(
      SELECT a.role::TEXT FROM public.platform_role_assignments a
       WHERE a.user_id = p_user_id AND a.revoked_at IS NULL
       ORDER BY a.role
    )
  END;
$$;
REVOKE ALL ON FUNCTION public.platform_access_of(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_access_of(UUID) TO service_role;

-- Gives someone their access, replacing what they had: 'administrator' alone,
-- or one or more working roles. An Owner is made by promote_gridmaster_by_email.
CREATE OR REPLACE FUNCTION public.set_platform_team_access(p_email TEXT, p_access TEXT[])
RETURNS JSONB
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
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
     SET platform_role = CASE WHEN v_admin THEN 'gridmaster' ELSE 'none' END::public.platform_role,
         org_id = NULL,
         updated_at = now()
   WHERE id = v_user_id;
  INSERT INTO public.platform_role_assignments (user_id, role, assigned_by)
  SELECT v_user_id, wanted, auth.uid() FROM (SELECT DISTINCT unnest(v_roles) AS wanted) roles
  ON CONFLICT (user_id, role) WHERE revoked_at IS NULL DO NOTHING;
  PERFORM public.end_sessions_for_team_change(v_user_id);

  RETURN jsonb_build_object('user_id', v_user_id, 'previous', to_jsonb(v_previous));
END;
$$;
REVOKE ALL ON FUNCTION public.set_platform_team_access(TEXT, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_platform_team_access(TEXT, TEXT[]) TO authenticated;

-- The version before this one calls these two until its pages are replaced.
CREATE OR REPLACE FUNCTION public.assign_platform_role(
  p_email TEXT,
  p_role public.platform_staff_role
)
RETURNS JSONB
LANGUAGE SQL SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT public.set_platform_team_access(p_email, ARRAY[p_role::TEXT]);
$$;

CREATE OR REPLACE FUNCTION public.revoke_platform_role(p_user_id UUID)
RETURNS JSONB
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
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
  UPDATE public.profiles
     SET platform_role = 'none', org_id = NULL, updated_at = now()
   WHERE id = p_user_id;
  PERFORM public.end_sessions_for_team_change(p_user_id);

  RETURN jsonb_build_object('user_id', p_user_id, 'previous', to_jsonb(v_previous));
END;
$$;

-- Deactivates or reactivates someone on the team. In an emergency an
-- Administrator may deactivate another; only an Owner lets them back in.
CREATE OR REPLACE FUNCTION public.set_gridmaster_account_deactivated(
  p_target_user_id UUID,
  p_deactivate BOOLEAN
)
RETURNS JSONB
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_email  TEXT;
  v_active BOOLEAN;
  v_target INTEGER := public.platform_rank(p_target_user_id);
BEGIN
  IF public.is_gridmaster() AND NOT public.caller_has_fresh_proof() THEN
    RAISE EXCEPTION 'STEP_UP_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_gridmaster() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT p_deactivate OR v_target <> 2 OR p_target_user_id = auth.uid() THEN
    PERFORM public.require_platform_rank_over(p_target_user_id);
  END IF;
  IF v_target = 0 THEN RAISE EXCEPTION 'TEAM_ACCOUNT_NOT_FOUND'; END IF;

  SELECT u.email::TEXT, p.deactivated_at IS NULL INTO v_email, v_active
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
   WHERE p.id = p_target_user_id
     FOR UPDATE OF p;
  IF p_deactivate AND v_active AND v_target = 3 THEN
    PERFORM public.require_another_owner(p_target_user_id);
  END IF;

  UPDATE public.profiles
     SET deactivated_at = CASE WHEN p_deactivate THEN COALESCE(deactivated_at, NOW()) END,
         deactivated_by = CASE WHEN p_deactivate THEN COALESCE(deactivated_by, auth.uid()) END,
         updated_at = NOW()
   WHERE id = p_target_user_id;
  PERFORM public.end_sessions_for_team_change(p_target_user_id);

  RETURN jsonb_build_object(
    'user_id', p_target_user_id, 'email', v_email, 'deactivated', p_deactivate
  );
END;
$$;

-- An Administrator is no substitute for an Owner, so only Owners are counted.
-- The lock stops two Owners from removing each other at the same moment.
CREATE OR REPLACE FUNCTION public.require_another_owner(p_user_id UUID)
RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('platform_owners'));
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
     WHERE is_platform_owner AND deactivated_at IS NULL AND id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'TEAM_LAST_OWNER';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.require_another_owner(UUID) FROM PUBLIC, anon, authenticated;

-- Making, moving and ending an Owner is an Owner's alone.
CREATE OR REPLACE FUNCTION public.promote_gridmaster_by_email(p_email TEXT)
RETURNS JSONB
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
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

  INSERT INTO public.profiles (id, org_id, platform_role, is_platform_owner, updated_at)
  VALUES (target_user_id, NULL, 'gridmaster', TRUE, NOW())
  ON CONFLICT (id) DO UPDATE
    SET platform_role = 'gridmaster',
        is_platform_owner = TRUE,
        org_id = NULL,
        updated_at = NOW();

  PERFORM public.end_sessions_for_team_change(target_user_id);
  RETURN jsonb_build_object('user_id', target_user_id, 'email', p_email);
END;
$$;

CREATE OR REPLACE FUNCTION public.demote_gridmaster_account(
  p_target_user_id UUID,
  p_org_id UUID,
  p_org_role public.org_role
)
RETURNS JSONB
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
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
    AND p.platform_role = 'gridmaster'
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

  UPDATE public.profiles
  SET platform_role = 'none',
      is_platform_owner = FALSE,
      org_id = p_org_id,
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
$$;

CREATE OR REPLACE FUNCTION public.force_logout_user(p_target_user_id UUID)
RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF public.is_gridmaster() AND NOT public.caller_has_fresh_proof() THEN
    RAISE EXCEPTION 'STEP_UP_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_gridmaster() THEN
    RAISE EXCEPTION 'Only gridmaster can force-logout users';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'User not found';
  END IF;
  -- An Administrator's reach stops below their own rank (185).
  IF p_target_user_id <> auth.uid() THEN
    PERFORM public.require_platform_rank_over(p_target_user_id);
  END IF;

  DELETE FROM public.user_sessions WHERE user_id = p_target_user_id;

  INSERT INTO public.jwt_refresh_locks (user_id, locked_until, reason)
    VALUES (p_target_user_id, NOW() + INTERVAL '5 minutes', 'force_logout')
  ON CONFLICT (user_id) DO UPDATE
    SET locked_until = NOW() + INTERVAL '5 minutes', reason = 'force_logout';

  INSERT INTO public.role_change_log (
    target_user_id, changed_by_id, from_role, to_role, change_type, idempotency_key
  ) VALUES (
    p_target_user_id, auth.uid(), 'n/a', 'n/a', 'role_change',
    'logout-' || p_target_user_id || '-' || extract(epoch from NOW())::TEXT
  );
END;
$$;

-- An Administrator belongs to no organization either.
CREATE OR REPLACE FUNCTION public.refuse_team_account_membership()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NEW.archived_at IS NULL AND public.platform_rank(NEW.user_id) IN (1, 2)
     AND NOT EXISTS (
       SELECT 1 FROM public.organizations
        WHERE id = NEW.org_id
          AND sandbox_is_sample
          AND sandbox_owner_user_id = NEW.user_id
     ) THEN
    RAISE EXCEPTION 'TEAM_ACCOUNT_IN_ORGANIZATION';
  END IF;
  RETURN NEW;
END;
$$;

-- One of these switches turns billing off for every organization, which the
-- route allows an Owner only. Browsers lose their direct way around the route;
-- the portal never used it.
REVOKE INSERT, UPDATE, DELETE ON public.platform_feature_flags FROM authenticated;
REVOKE INSERT (key, enabled, description, updated_by, updated_at),
       UPDATE (key, enabled, description, updated_by, updated_at)
  ON public.platform_feature_flags FROM authenticated;

-- The log only grows. The three clean-ups that remove or blank entries
-- (erasure, an organization's 90 days, its retention period) run as their
-- owner and are unaffected.
REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_log, public.role_change_log
  FROM PUBLIC, anon, authenticated, service_role;

-- Owners are told of every change to the team. NOT VALID then VALIDATE keeps
-- the check from blocking writes while existing rows are checked.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'impersonation_start', 'impersonation_end', 'system',
  'shift_change', 'schedule_published', 'shift_request_new',
  'shift_request_approved', 'shift_request_rejected', 'shift_request_expired',
  'recurring_shift_updated', 'shift_series_updated',
  'schedule_note_published', 'recurring_schedules_applied',
  'invitation_received', 'invitation_accepted', 'invitation_revoked',
  'invitation_resent', 'invitation_expired',
  'membership_removed', 'admin_permissions_changed', 'member_dept_changed',
  'employee_created', 'employee_status_changed', 'employee_profile_changed',
  'org_settings_changed', 'org_suspended', 'org_unsuspended',
  'billing_subscription_changed', 'billing_payment_failed',
  'billing_payment_succeeded',
  'billing_trial_ending_soon', 'billing_trial_expired',
  'billing_access_locked',
  'security_email_changed', 'security_password_changed',
  'security_mfa_changed', 'security_new_device', 'security_session_revoked',
  'security_team_changed', 'platform_weekly_summary',
  'org_created', 'org_trial_started', 'org_archived', 'org_restored',
  'org_subscription_converted', 'org_subscription_canceled', 'org_payment_failed'
)) NOT VALID;
ALTER TABLE public.notifications VALIDATE CONSTRAINT notifications_type_check;

-- From 182. Someone holding several roles is told once.
CREATE OR REPLACE FUNCTION public.notify_gridmasters_of_org_event()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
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
    WHERE p.platform_role = 'gridmaster' OR EXISTS (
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
$$;

-- From 180, with every working role and the Owner mark.
CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event JSONB)
RETURNS JSONB
LANGUAGE PLPGSQL SECURITY DEFINER VOLATILE
SET search_path = 'public'
AS $$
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
    p.platform_role::TEXT   AS platform_role,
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
$$;

ALTER FUNCTION public.custom_access_token_hook(jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.custom_access_token_hook(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) TO supabase_auth_admin;
