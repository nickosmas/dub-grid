-- 219: DubGrid keeps its own records of an organization it deletes.
--
-- Deleting an archived organization for good also deleted DubGrid's history with
-- it: what it paid, its seats, the team's notes and when the team visited. A
-- permanent record is now saved first. The customer's own data still goes: its
-- schedules, requests, staff records, contact details and activity log.
-- Only the server reads the record.

CREATE TABLE IF NOT EXISTS public.deleted_organizations (
  org_id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT,
  joined_at TIMESTAMPTZ,
  -- When the customer or DubGrid closed it, 90 days or more before it was deleted.
  archived_at TIMESTAMPTZ NOT NULL,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  staff_count INTEGER NOT NULL CHECK (staff_count >= 0),
  -- Names, ids and dates only: a Super Admin's email isn't kept here.
  super_admins JSONB NOT NULL CHECK (jsonb_typeof(super_admins) = 'array'),
  billing JSONB NOT NULL CHECK (jsonb_typeof(billing) = 'object'),
  seat_history JSONB NOT NULL CHECK (jsonb_typeof(seat_history) = 'array'),
  invoices JSONB NOT NULL CHECK (jsonb_typeof(invoices) = 'array'),
  notes JSONB NOT NULL CHECK (jsonb_typeof(notes) = 'array'),
  visits JSONB NOT NULL CHECK (jsonb_typeof(visits) = 'array')
);

ALTER TABLE public.deleted_organizations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.deleted_organizations FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.deleted_organizations TO service_role;
COMMENT ON TABLE public.deleted_organizations IS
  'What DubGrid keeps of an organization after it is deleted for good. Written only by purge_archived_organization.';

CREATE OR REPLACE FUNCTION public.purge_archived_organization(p_org_id uuid)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_org public.organizations;
  v_user_ids UUID[];
BEGIN
  SELECT * INTO v_org FROM public.organizations WHERE id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF v_org.workspace_kind <> 'real'
     OR v_org.archived_at IS NULL
     OR v_org.archived_at > now() - interval '90 days' THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_DUE' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT user_id), '{}') INTO v_user_ids
  FROM (
    SELECT user_id FROM public.organization_memberships WHERE org_id = p_org_id
    UNION
    SELECT user_id FROM public.employees WHERE org_id = p_org_id AND user_id IS NOT NULL
  ) members;

  DELETE FROM public.audit_log
  WHERE org_id = p_org_id
    AND details->>'initiated_by' IS DISTINCT FROM 'gridmaster'
    -- What the DubGrid team did while in the organization is its record too.
    AND NOT by_dubgrid;

  -- Its accounts are deleted one at a time afterwards, so the list outlives a
  -- run that stops partway.
  INSERT INTO public.accounts_of_purged_organizations (user_id)
  SELECT member FROM unnest(v_user_ids) AS member
   WHERE EXISTS (SELECT 1 FROM auth.users WHERE id = member)
  ON CONFLICT (user_id) DO NOTHING;

  -- Saved in the same step, so an organization never goes without its record.
  -- Visits leave out who on the team made them and why: the activity log holds
  -- that, for as long as it may.
  INSERT INTO public.deleted_organizations (
    org_id, name, slug, joined_at, archived_at, staff_count,
    super_admins, billing, seat_history, invoices, notes, visits
  )
  SELECT p_org_id, v_org.name, v_org.slug, v_org.created_at, v_org.archived_at,
    (SELECT count(*) FROM public.employees AS staff
      WHERE staff.org_id = p_org_id
        AND NOT EXISTS (SELECT 1 FROM public.profiles AS profile
                         WHERE profile.id = staff.user_id AND profile.is_internal)),
    -- An account deleted earlier took its membership with it, so those come from
    -- the record kept of the account. DubGrid's own accounts are left out.
    (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'userId', person.user_id,
        'name', NULLIF(btrim(concat_ws(' ', person.first_name, person.last_name)), ''),
        'joinedAt', person.joined_at,
        'leftAt', person.left_at
      ) ORDER BY person.joined_at, person.user_id), '[]'::jsonb)
       FROM (
         SELECT member.user_id, profile.first_name, profile.last_name,
                member.joined_at, member.archived_at AS left_at
           FROM public.organization_memberships AS member
           JOIN public.profiles AS profile ON profile.id = member.user_id
          WHERE member.org_id = p_org_id AND member.org_role = 'super_admin'
            AND NOT profile.is_internal
            AND NOT public.is_dubgrid_team_account(member.user_id)
         UNION ALL
         SELECT gone.user_id, gone.first_name, gone.last_name,
                (place.value ->> 'joinedAt')::timestamptz,
                COALESCE((place.value ->> 'leftAt')::timestamptz, gone.deleted_at)
           FROM public.deleted_accounts AS gone
           CROSS JOIN LATERAL jsonb_array_elements(gone.organizations) AS place(value)
          WHERE gone.organizations @> jsonb_build_array(jsonb_build_object('orgId', p_org_id))
            AND place.value ->> 'orgId' = p_org_id::text
            AND place.value ->> 'orgRole' = 'super_admin'
            AND jsonb_array_length(gone.team_roles) = 0
            AND NOT public.is_dubgrid_team_account(gone.user_id)
            AND NOT EXISTS (SELECT 1 FROM public.organization_memberships AS member
                             WHERE member.org_id = p_org_id AND member.user_id = gone.user_id)
       ) AS person),
    jsonb_build_object(
      'status', v_org.subscription_status,
      'stripeCustomerId', v_org.stripe_customer_id,
      'trialStartedAt', v_org.trial_started_at,
      'trialEndsAt', v_org.trial_ends_at,
      'subscriptions', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'stripeSubscriptionId', sub.stripe_subscription_id,
          'stripeCustomerId', sub.stripe_customer_id,
          'status', sub.status,
          'seats', sub.quantity,
          'startedAt', sub.created_at,
          'periodEnd', sub.current_period_end,
          'canceledAt', sub.canceled_at
        ) ORDER BY sub.created_at, sub.id), '[]'::jsonb)
         FROM public.subscriptions AS sub WHERE sub.org_id = p_org_id)
    ),
    (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'seats', seat.seats, 'source', seat.source, 'recordedAt', seat.recorded_at
      ) ORDER BY seat.recorded_at, seat.id), '[]'::jsonb)
       FROM public.subscription_seat_history AS seat WHERE seat.org_id = p_org_id),
    (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'stripeInvoiceId', invoice.stripe_invoice_id,
        'kind', invoice.kind,
        'amountCents', invoice.amount_cents,
        'currency', invoice.currency,
        'periodStart', invoice.period_start,
        'periodEnd', invoice.period_end,
        'occurredAt', invoice.occurred_at
      ) ORDER BY invoice.occurred_at, invoice.id), '[]'::jsonb)
       FROM public.billing_invoice_events AS invoice WHERE invoice.org_id = p_org_id),
    (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', note.id, 'body', note.body, 'createdAt', note.created_at,
        'dueOn', note.due_on, 'doneAt', note.done_at
      ) ORDER BY note.created_at, note.id), '[]'::jsonb)
       FROM public.platform_notes AS note WHERE note.org_id = p_org_id),
    (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'kind', visit.kind, 'startedAt', visit.started_at, 'endedAt', visit.ended_at
      ) ORDER BY visit.started_at, visit.id), '[]'::jsonb)
       FROM (
         SELECT session_id AS id, 'account' AS kind, created_at AS started_at,
                LEAST(COALESCE(ended_at, expires_at), expires_at) AS ended_at
           FROM public.impersonation_sessions WHERE target_org_id = p_org_id
         UNION ALL
         SELECT session_id, 'view', created_at, LEAST(COALESCE(ended_at, expires_at), expires_at)
           FROM public.organization_view_sessions WHERE org_id = p_org_id
       ) AS visit);

  DELETE FROM public.organizations WHERE id = p_org_id;

  INSERT INTO public.audit_log (org_id, action, resource_type, resource_id, details)
  VALUES (
    p_org_id,
    'org.purged',
    'organization',
    p_org_id::TEXT,
    jsonb_build_object(
      'initiated_by', 'gridmaster',
      'trigger', 'retention',
      'name', v_org.name,
      'slug', v_org.slug,
      'archivedAt', v_org.archived_at,
      'memberCount', cardinality(v_user_ids)
    )
  );

  RETURN v_user_ids;
END;
$function$;
REVOKE ALL ON FUNCTION public.purge_archived_organization(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_archived_organization(uuid) TO service_role;
