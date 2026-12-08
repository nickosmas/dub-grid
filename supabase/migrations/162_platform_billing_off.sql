-- 162: Billing off for the whole platform (owner, 2026-10-19).
--
-- The owner runs DubGrid without charging anyone. While billing is off, every
-- organization stays open (only a suspension closes one), trial and grace days
-- stop counting, and customers see no billing. One Gridmaster switch turns it
-- off and back on without losing anything.
--
-- * platform_billing_settings.billing_off_since holds when billing went off;
--   null means billing is on, exactly as before this migration.
-- * set_platform_billing_off does both directions in one transaction, so a
--   failure part way never shifts a trial twice or leaves the switch half set.
--   Turning off is refused while any organization still bills through a live
--   Stripe subscription that isn't paused; the switch never edits Stripe.
--   Turning on gives every trial that was still counting (trial or grace) the
--   time billing was off, by the rule a per-organization resume uses: a trial
--   that started while billing was off only gets back the time since it
--   started. An organization paused on its own keeps its own pause.

ALTER TABLE public.platform_billing_settings
  ADD COLUMN IF NOT EXISTS billing_off_since TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.set_platform_billing_off(p_off BOOLEAN, p_actor UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_settings public.platform_billing_settings%ROWTYPE;
  v_blocking JSONB;
  v_shifted JSONB;
BEGIN
  SELECT * INTO v_settings
  FROM public.platform_billing_settings
  WHERE id
  FOR UPDATE;

  IF p_off THEN
    IF v_settings.billing_off_since IS NOT NULL THEN
      RETURN jsonb_build_object('status', 'unchanged', 'billing_off_since', v_settings.billing_off_since);
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('org_id', o.id, 'name', o.name) ORDER BY o.name), '[]'::JSONB)
    INTO v_blocking
    FROM public.subscriptions AS s
    JOIN public.organizations AS o ON o.id = s.org_id
    WHERE s.stripe_subscription_id IS NOT NULL
      AND s.status NOT IN ('canceled', 'incomplete_expired')
      AND o.billing_paused_at IS NULL
      AND o.archived_at IS NULL;

    IF jsonb_array_length(v_blocking) > 0 THEN
      RETURN jsonb_build_object('status', 'blocked', 'organizations', v_blocking);
    END IF;

    UPDATE public.platform_billing_settings
    SET billing_off_since = now(), updated_by = p_actor, updated_at = now()
    WHERE id;

    RETURN jsonb_build_object('status', 'off', 'billing_off_since', now());
  END IF;

  IF v_settings.billing_off_since IS NULL THEN
    RETURN jsonb_build_object('status', 'unchanged', 'billing_off_since', NULL);
  END IF;

  WITH shifted AS (
    UPDATE public.organizations AS o
    SET trial_ends_at = o.trial_ends_at + (
      now() - GREATEST(v_settings.billing_off_since, COALESCE(o.trial_started_at, v_settings.billing_off_since))
    )
    WHERE (o.subscription_status IS NULL OR o.subscription_status = 'trialing')
      AND o.trial_ends_at IS NOT NULL
      AND o.billing_paused_at IS NULL
      AND o.suspended_at IS NULL
      -- Still counting when billing went off: in its trial or its grace.
      AND o.trial_ends_at + make_interval(days => COALESCE(
            o.trial_grace_days_override, v_settings.trial_grace_days
          )) > v_settings.billing_off_since
    RETURNING o.id
  )
  SELECT COALESCE(jsonb_agg(id), '[]'::JSONB) INTO v_shifted FROM shifted;

  UPDATE public.platform_billing_settings
  SET billing_off_since = NULL, updated_by = p_actor, updated_at = now()
  WHERE id;

  RETURN jsonb_build_object('status', 'on', 'shifted_org_ids', v_shifted);
END;
$$;

REVOKE ALL ON FUNCTION public.set_platform_billing_off(BOOLEAN, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_platform_billing_off(BOOLEAN, UUID) TO service_role;
