-- 153: One organization's admins don't rename a shared person's account (F-209).
--
-- Each organization's staff record is its own, and its managers rename it
-- freely. The account name (profiles: emails, My profile, activity-log names)
-- is the person's. A manager's rename reaches it only while the person
-- belongs to that organization alone (owner, 2026-12-02), so the row policy
-- that lets admins write a profile now asks the same: no active membership
-- in any other organization.
--
-- The caller can't read the other organization's memberships, so a definer
-- function answers yes or no without showing them.

CREATE OR REPLACE FUNCTION public.belongs_to_another_org(p_user_id UUID, p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships
    WHERE user_id = p_user_id
      AND org_id IS DISTINCT FROM p_org_id
      AND archived_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION public.belongs_to_another_org(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.belongs_to_another_org(UUID, UUID) TO authenticated, service_role;

ALTER POLICY admin_profiles_update ON public.profiles
  USING (
    (org_id = (SELECT public.caller_org_id()))
    AND (
      ((SELECT public.caller_org_role()) = 'super_admin'::org_role)
      OR (
        ((SELECT public.caller_org_role()) = 'admin'::org_role)
        AND (SELECT public.check_admin_permission('canManageEmployees'::text))
      )
    )
    AND NOT public.belongs_to_another_org(id, (SELECT public.caller_org_id()))
  )
  WITH CHECK (
    (org_id = (SELECT public.caller_org_id()))
    AND (platform_role = 'none'::platform_role)
  );
