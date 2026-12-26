-- 182: The activity log keeps where an action came from.
--
-- A completed sign-in records its IP address and browser, sent beside its
-- details as `origin` so the function keeps its signature. Erasing a person's
-- data now clears both from everything they did, as it already did their email.
--
-- An organization's lifecycle alerts also reach the team role whose work they
-- are: Billing for trials, subscriptions and payments, Operations for the rest.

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
  -- The one team role whose work this is, beside every Owner.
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
    LEFT JOIN public.platform_role_assignments a ON a.user_id = p.id AND a.revoked_at IS NULL
    WHERE p.platform_role = 'gridmaster' OR a.role = v_staff_role;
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
