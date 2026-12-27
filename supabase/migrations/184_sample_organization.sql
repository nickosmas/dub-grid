-- 184: The sample organization a DubGrid team member learns the app in.
--
-- Practice Mode copies the organization someone belongs to. A team account
-- belongs to none (180), so its copy is made from built-in sample data and has
-- no source. sandbox_is_sample marks it: a customer's sandbox also ends up with
-- no source once its organization is purged, and must stay closed then.
--
-- Inside it the team member is the Super Admin. That answer is given only for
-- the organization asked about. caller_org_role() isn't changed, because a team
-- account has no caller_org_id() and "caller_org_id() <> p_org_id" is NULL for
-- it: a role there would pass checks written for a member.

SET lock_timeout = '5s';

ALTER TABLE public.organizations
  ADD COLUMN sandbox_is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT organizations_sample_is_an_owned_sandbox CHECK (
    NOT sandbox_is_sample
    OR (
      workspace_kind = 'sandbox'
      AND sandbox_owner_user_id IS NOT NULL
      AND sandbox_source_org_id IS NULL
    )
  );

-- The roles here match "sample.use" in packages/authz/src/platform-permissions.ts.
CREATE OR REPLACE FUNCTION public.is_own_sample_org(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations AS o
    JOIN public.user_sessions AS s
      ON s.user_id = o.sandbox_owner_user_id
     AND s.supabase_session_id = o.sandbox_owner_session_id
    WHERE o.id = p_org_id
      AND o.workspace_kind = 'sandbox'
      AND o.sandbox_is_sample
      AND o.sandbox_owner_user_id = auth.uid()
      AND o.sandbox_owner_session_id = NULLIF(auth.jwt() ->> 'session_id', '')::UUID
      AND o.archived_at IS NULL
      AND NOT public.caller_mfa_challenge_pending()
      AND public.platform_actor_has_role(
        auth.uid(),
        ARRAY['support', 'operations', 'engineering']::public.platform_staff_role[]
      )
  );
$$;
REVOKE ALL ON FUNCTION public.is_own_sample_org(UUID) FROM PUBLIC, anon, authenticated;

-- From 176, with the sample organization.
CREATE OR REPLACE FUNCTION public.is_own_sandbox_org(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT public.is_own_sample_org(p_org_id) OR EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.id = p_org_id
      AND o.workspace_kind = 'sandbox'
      AND NOT o.sandbox_is_sample
      AND o.sandbox_owner_user_id = auth.uid()
      AND o.sandbox_owner_session_id = NULLIF(auth.jwt() ->> 'session_id', '')::UUID
      AND o.archived_at IS NULL
      AND NOT public.caller_mfa_challenge_pending()
      AND (
        public.is_gridmaster()
        OR o.sandbox_source_org_id = public.caller_org_id()
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.check_admin_permission_for_org(p_permission TEXT, p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT COALESCE(
    (public.is_gridmaster() AND public.caller_impersonates_org(p_org_id))
    OR public.is_own_sample_org(p_org_id)
    OR (
      (public.caller_org_id() = p_org_id OR public.is_own_sandbox_org(p_org_id))
      AND public.check_admin_permission(p_permission)
    ),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.caller_is_super_admin_for_org(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT COALESCE(
    (public.is_gridmaster() AND public.caller_impersonates_org(p_org_id))
    OR public.is_own_sample_org(p_org_id)
    OR (
      (public.caller_org_id() = p_org_id OR public.is_own_sandbox_org(p_org_id))
      AND public.caller_org_role()::TEXT = 'super_admin'
    ),
    FALSE
  );
$$;

-- These ask for the caller's role beside an organization check. Only that
-- condition changes, so it is replaced where it stands.
DO $migration$
DECLARE
  v_change RECORD;
  v_definition TEXT;
BEGIN
  FOR v_change IN
    SELECT * FROM (VALUES
      ('public.cancel_shift_request_unguarded(uuid,uuid,text)',
       $s$       AND public.caller_org_role()::TEXT IN ('super_admin', 'admin')
     ) THEN$s$,
       $s$       AND public.caller_org_role()::TEXT IN ('super_admin', 'admin')
     )
     AND NOT public.is_own_sample_org(v_request.org_id) THEN$s$),
      ('public.claim_shift_request_unguarded(uuid,uuid)',
       $s$       AND public.caller_org_role()::TEXT IN ('super_admin', 'admin')
     ) THEN$s$,
       $s$       AND public.caller_org_role()::TEXT IN ('super_admin', 'admin')
     )
     AND NOT public.is_own_sample_org(v_request.org_id) THEN$s$),
      ('public.create_shift_request_unguarded(uuid,public.shift_request_type,uuid,date,uuid,date,uuid,bigint,integer,integer)',
       $s$       AND public.caller_org_role()::TEXT IN ('super_admin', 'admin')
     ) THEN$s$,
       $s$       AND public.caller_org_role()::TEXT IN ('super_admin', 'admin')
     )
     AND NOT public.is_own_sample_org(p_org_id) THEN$s$),
      ('public.volunteer_for_open_shift_unguarded(uuid,uuid,date,bigint[],bigint[],bigint,text,text,boolean[])',
       $s$       AND public.caller_org_role()::TEXT IN ('super_admin', 'admin')
     ) THEN$s$,
       $s$       AND public.caller_org_role()::TEXT IN ('super_admin', 'admin')
     )
     AND NOT public.is_own_sample_org(p_org_id) THEN$s$),
      ('public.auto_approve_shift_request(uuid)',
       $s$    OR public.caller_org_role()::TEXT IN ('super_admin', 'admin')$s$,
       $s$    OR public.caller_org_role()::TEXT IN ('super_admin', 'admin')
    OR public.is_own_sample_org(v_request.org_id)$s$),
      ('public.refuse_acting_for_another_employee(uuid,uuid)',
       $s$  AND NOT public.check_admin_permission('canEditShifts')$s$,
       $s$  AND NOT public.is_own_sample_org(p_org_id)
  AND NOT public.check_admin_permission('canEditShifts')$s$),
      ('public.remove_focus_area_from_employees(bigint,uuid)',
       $s$    IF NOT public.check_admin_permission('canManageFocusAreas') THEN$s$,
       $s$    IF NOT public.is_own_sample_org(p_org_id)
       AND NOT public.check_admin_permission('canManageFocusAreas') THEN$s$),
      -- A sample is no organization, and ends with the role it was opened with.
      ('public.assign_platform_role(text,public.platform_staff_role)',
       $s$    SELECT 1 FROM public.organization_memberships
     WHERE user_id = v_user_id AND archived_at IS NULL
  ) THEN$s$,
       $s$    SELECT 1 FROM public.organization_memberships AS membership
      JOIN public.organizations AS organization ON organization.id = membership.org_id
     WHERE membership.user_id = v_user_id
       AND membership.archived_at IS NULL
       AND NOT organization.sandbox_is_sample
  ) THEN$s$)
    ) AS change(signature, old_text, new_text)
  LOOP
    v_definition := pg_get_functiondef(v_change.signature::REGPROCEDURE);
    IF array_length(string_to_array(v_definition, v_change.old_text), 1) IS DISTINCT FROM 2 THEN
      RAISE EXCEPTION '% is not the version this migration changes', v_change.signature;
    END IF;
    EXECUTE replace(v_definition, v_change.old_text, v_change.new_text);
  END LOOP;
END;
$migration$;

-- From 180, with the one organization a team account may be in: its own sample.
CREATE OR REPLACE FUNCTION public.refuse_team_account_membership()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NEW.archived_at IS NULL
     AND EXISTS (
       SELECT 1 FROM public.platform_role_assignments
        WHERE user_id = NEW.user_id AND revoked_at IS NULL
     )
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

CREATE OR REPLACE FUNCTION public.delete_sample_of_ended_team_role()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  DELETE FROM public.organizations
   WHERE sandbox_is_sample AND sandbox_owner_user_id = NEW.user_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_sample_of_ended_team_role() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER delete_sample_of_ended_team_role
  AFTER UPDATE OF revoked_at ON public.platform_role_assignments
  FOR EACH ROW
  WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
  EXECUTE FUNCTION public.delete_sample_of_ended_team_role();

-- The Owner's address belongs on no staff record, except the Owner's own row in
-- their own sample. Unchanged otherwise.
CREATE OR REPLACE FUNCTION public.check_employee_email_belongs_to_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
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

  SELECT platform_role = 'gridmaster'::public.platform_role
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
