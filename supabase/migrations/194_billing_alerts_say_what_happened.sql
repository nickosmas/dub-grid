-- 194: billing alerts say what happened, once.
--
-- One failed payment gave every Super Admin two alerts: this trigger's and the
-- Stripe webhook's, which also names the invoice and sends the email. The
-- trigger keeps only the DubGrid team's. A canceled subscription has already
-- ended by the time its status says so, so nothing promises access until the
-- period's end. A trial's length is set by the billing policy, so no alert
-- names one, and ending a trial that never began isn't a trial starting.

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
  ELSIF NEW.trial_started_at IS NOT NULL AND OLD.trial_started_at IS NULL
        AND (NEW.trial_ends_at IS NULL OR NEW.trial_ends_at > now()) THEN
    -- Ending a trial that never began stamps its start too, and none started.
    v_type    := 'org_trial_started';
    v_title   := 'Trial started';
    v_message := v_name || ' started its trial.';
    -- Super_admins see a billing-flavored welcome alert in their org inbox.
    v_billing_type     := 'billing_subscription_changed';
    v_billing_title    := 'Trial started';
    v_billing_message  := 'Your free trial is now active. Start a subscription before it ends to keep your team running.';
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
      v_message  := v_name || '''s subscription was canceled.';
      v_billing_type     := 'billing_subscription_changed';
      v_billing_priority := 'high';
      v_billing_title    := 'Subscription canceled';
      v_billing_message  := 'Your subscription was canceled and has ended. Resubscribe to keep using DubGrid.';
    ELSIF NEW.subscription_status IN ('past_due', 'unpaid')
          AND OLD.subscription_status NOT IN ('past_due', 'unpaid') THEN
      -- Fire once when the org first enters a failed-payment state; a later
      -- past_due -> unpaid escalation must not produce a second alert.
      v_type     := 'org_payment_failed';
      v_priority := 'high';
      v_title    := 'Payment failed';
      v_message  := 'A payment for ' || v_name || ' failed.';
      -- Super Admins hear from the Stripe webhook, once for each invoice.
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
