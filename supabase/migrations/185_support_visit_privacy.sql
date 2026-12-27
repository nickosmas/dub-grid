-- 185: An organization sees that DubGrid visited, never who or why.
--
-- The Activity Log now lists each visit without the team member, their
-- address or their private reason. A Super Admin's own token could still read
-- all three straight from the table, and the in-app alerts carried them too.

-- The apps read the log only through the server, which checks access and
-- leaves those details out.
DROP POLICY super_admin_read_org_audit_log ON public.audit_log;

CREATE FUNCTION public.strip_support_identity_from_alert()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
BEGIN
  NEW.metadata := NEW.metadata - ARRAY['justification', 'gridmaster_id', 'gridmaster_email'];
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.strip_support_identity_from_alert() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_strip_support_identity
  BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN (NEW.type IN ('impersonation_start', 'impersonation_end') AND NEW.metadata IS NOT NULL)
  EXECUTE FUNCTION public.strip_support_identity_from_alert();

UPDATE public.notifications
SET metadata = metadata - ARRAY['justification', 'gridmaster_id', 'gridmaster_email']
WHERE type IN ('impersonation_start', 'impersonation_end')
  AND metadata ?| ARRAY['justification', 'gridmaster_id', 'gridmaster_email'];
