-- 191: profiles no longer says who runs DubGrid.
--
-- 190 moved Owners and Administrators to platform_leads and the live code reads
-- them there. This drops the copy it kept on profiles, and keeps the rule the
-- old columns carried: an Owner or Administrator belongs to no organization.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.profiles AS profile
      FULL JOIN public.platform_leads AS lead ON lead.user_id = profile.id
     WHERE (profile.platform_role = 'gridmaster') IS DISTINCT FROM (lead.user_id IS NOT NULL)
        OR profile.is_platform_owner IS DISTINCT FROM COALESCE(lead.role = 'owner', FALSE)
        OR (lead.user_id IS NOT NULL AND profile.org_id IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'profiles and platform_leads disagree, so nothing was dropped';
  END IF;
END;
$$;

DROP TRIGGER copy_platform_lead_to_profile ON public.platform_leads;
DROP FUNCTION public.copy_platform_lead_to_profile();
DROP TRIGGER refuse_platform_role_on_profile ON public.profiles;
DROP FUNCTION public.refuse_platform_role_on_profile();

ALTER TABLE public.profiles
  DROP CONSTRAINT gridmaster_no_org,
  DROP CONSTRAINT platform_owner_is_gridmaster,
  DROP COLUMN platform_role,
  DROP COLUMN is_platform_owner;

CREATE FUNCTION public.keep_platform_lead_outside_organizations()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.platform_leads AS lead
      JOIN public.profiles AS profile ON profile.id = lead.user_id
     WHERE lead.user_id = (to_jsonb(NEW) ->> TG_ARGV[0])::UUID
       AND profile.org_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'An Owner or Administrator belongs to no organization';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_platform_lead_outside_organizations()
  FROM PUBLIC, anon, authenticated;
CREATE TRIGGER keep_platform_lead_outside_organizations
  AFTER INSERT OR UPDATE ON public.platform_leads
  FOR EACH ROW EXECUTE FUNCTION public.keep_platform_lead_outside_organizations('user_id');
CREATE TRIGGER keep_platform_lead_outside_organizations
  AFTER UPDATE OF org_id ON public.profiles
  FOR EACH ROW WHEN (NEW.org_id IS NOT NULL)
  EXECUTE FUNCTION public.keep_platform_lead_outside_organizations('id');
