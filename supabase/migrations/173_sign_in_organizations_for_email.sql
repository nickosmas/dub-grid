-- 173: Email me my domain.
--
-- The sign-in help lets someone who doesn't know their organization's domain
-- have it emailed to them. The route answers every address the same and the
-- email decides (F-196), so this lookup runs only past the response, with the
-- service role. It lists the organizations the address could sign in to now,
-- by the same rules a new session follows (127): a live membership in a real,
-- live organization, not suspended or removed there, on an account that is
-- neither deleted, banned, deactivated nor a Gridmaster's.
CREATE OR REPLACE FUNCTION public.sign_in_organizations_for_email(p_email TEXT)
RETURNS TABLE (org_name TEXT, org_slug TEXT)
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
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
    AND profile.platform_role <> 'gridmaster'
    AND profile.deactivated_at IS NULL
    AND membership.archived_at IS NULL
    AND organization.archived_at IS NULL
    AND organization.suspended_at IS NULL
    AND organization.workspace_kind = 'real'
    AND employee.suspended_at IS NULL
    AND employee.status IS DISTINCT FROM 'removed'
  ORDER BY organization.name, organization.slug
  LIMIT 20;
$$;
REVOKE ALL ON FUNCTION public.sign_in_organizations_for_email(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sign_in_organizations_for_email(TEXT) TO service_role;
