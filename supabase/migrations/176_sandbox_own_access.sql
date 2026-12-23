-- 176: A test sandbox carries its owner's own access, and anyone may have one.
--
-- A sandbox was for Super Admins and for Admins who manage staff, and made
-- either of them a Super Admin of the copy: check_admin_permission_for_org()
-- answered yes to every permission there. Regular users now practice in one
-- too (item 68), so inside a sandbox a person has the access they hold in the
-- organization it was copied from, never more.
--
-- is_own_sandbox_org() now asks only that the sandbox was copied from this
-- session's own organization. caller_org_id() already refuses a suspended or
-- former member, an archived or suspended organization, an ended session and a
-- pending second factor, so those checks are no longer repeated here.
--
-- check_admin_permission_for_org() asks for the permission itself in a sandbox
-- as it does in the organization. A Gridmaster holds every permission, so
-- their own sandbox still answers yes.
--
-- The realtime policies keep reading is_own_sandbox_org(): its topics have
-- one possible listener, the owner, and their messages carry no row data.

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.is_own_sandbox_org(p_org_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.id = p_org_id
      AND o.workspace_kind = 'sandbox'
      AND o.sandbox_owner_user_id = auth.uid()
      AND o.sandbox_owner_session_id = NULLIF(auth.jwt() ->> 'session_id', '')::UUID
      AND o.archived_at IS NULL
      AND NOT public.caller_mfa_challenge_pending()
      AND (
        public.is_gridmaster()
        OR o.sandbox_source_org_id = public.caller_org_id()
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.check_admin_permission_for_org(p_permission text, p_org_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
  SELECT COALESCE(
    (public.is_gridmaster() AND public.caller_impersonates_org(p_org_id))
    OR (
      (public.caller_org_id() = p_org_id OR public.is_own_sandbox_org(p_org_id))
      AND public.check_admin_permission(p_permission)
    ),
    FALSE
  );
$function$;
