-- 165: Gridmaster alerts skip Test Sandbox clones, and a permission change
-- records who made it.
--
-- F-264: every Test Sandbox Enter or Reset inserts a cloned organization row,
-- and trg_notify_gridmasters_of_org_event alerted every Gridmaster that "a new
-- organization was created" each time, for organizations the portal hides and
-- Exit deletes. The trigger now fires for real organizations only, and the
-- alerts already written for sandboxes go.
--
-- F-266: the web and phone permission routes update admin_permissions through
-- the service client, where auth.uid() is NULL, so log_permission_change wrote
-- every permission change with no actor. The routes now call
-- update_member_admin_permissions, which names the actor for the trigger, and
-- get_audit_log returns change_type so the portal can tell a permission change
-- from a role change.

DROP TRIGGER IF EXISTS trg_notify_gridmasters_of_org_event ON public.organizations;
CREATE TRIGGER trg_notify_gridmasters_of_org_event
  AFTER INSERT OR UPDATE ON public.organizations
  FOR EACH ROW
  WHEN (NEW.workspace_kind = 'real')
  EXECUTE FUNCTION public.notify_gridmasters_of_org_event();

DELETE FROM public.notifications AS alert
 WHERE alert.type = 'org_created'
   AND alert.org_id IS NULL
   AND (
     EXISTS (
       SELECT 1
         FROM public.organizations AS org
        WHERE org.id::TEXT = alert.metadata->>'orgId'
          AND org.workspace_kind = 'sandbox'
     )
     OR (
       alert.metadata->>'slug' LIKE 'sandbox-%'
       AND NOT EXISTS (
         SELECT 1 FROM public.organizations AS org WHERE org.id::TEXT = alert.metadata->>'orgId'
       )
     )
   );

CREATE OR REPLACE FUNCTION public.log_permission_change()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF OLD.admin_permissions IS DISTINCT FROM NEW.admin_permissions THEN
    INSERT INTO public.role_change_log (
      org_id, target_user_id, changed_by_id, from_role, to_role,
      change_type, permissions_before, permissions_after, idempotency_key
    ) VALUES (
      NEW.org_id, NEW.user_id,
      -- A service-role write has no auth.uid(); update_member_admin_permissions
      -- names the person who made the change for this transaction.
      COALESCE(auth.uid(), NULLIF(current_setting('app.permission_changed_by', true), '')::UUID),
      NEW.org_role::TEXT, NEW.org_role::TEXT,
      'permission_change', OLD.admin_permissions, NEW.admin_permissions,
      'perm-' || NEW.user_id || '-' || NEW.org_id || '-' || extract(epoch from NOW())::TEXT
    );
  END IF;
  RETURN NEW;
END;
$$;

-- Returns the membership id, or NULL when the row changed since the caller
-- read it (updated_at no longer matches), so the route can answer a conflict.
CREATE OR REPLACE FUNCTION public.update_member_admin_permissions(
  p_org_id              UUID,
  p_user_id             UUID,
  p_admin_permissions   JSONB,
  p_expected_updated_at TIMESTAMPTZ,
  p_changed_by_id       UUID
)
RETURNS BIGINT
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_membership_id BIGINT;
BEGIN
  PERFORM set_config('app.permission_changed_by', COALESCE(p_changed_by_id::TEXT, ''), true);

  UPDATE public.organization_memberships
     SET admin_permissions = p_admin_permissions
   WHERE org_id = p_org_id
     AND user_id = p_user_id
     AND updated_at = p_expected_updated_at
  RETURNING id INTO v_membership_id;

  PERFORM set_config('app.permission_changed_by', '', true);
  RETURN v_membership_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_member_admin_permissions(UUID, UUID, JSONB, TIMESTAMPTZ, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_member_admin_permissions(UUID, UUID, JSONB, TIMESTAMPTZ, UUID) TO service_role;

DROP FUNCTION IF EXISTS public.get_audit_log(UUID, INTEGER, INTEGER, UUID);
CREATE OR REPLACE FUNCTION public.get_audit_log(
  p_org_id           UUID DEFAULT NULL,
  p_limit            INTEGER DEFAULT 50,
  p_offset           INTEGER DEFAULT 0,
  p_target_user_id   UUID DEFAULT NULL
)
RETURNS TABLE (
  id               UUID,
  target_user_id   UUID,
  target_email     TEXT,
  changed_by_id    UUID,
  changed_by_email TEXT,
  from_role        TEXT,
  to_role          TEXT,
  change_type      TEXT,
  created_at       TIMESTAMPTZ,
  org_id           UUID,
  org_name         TEXT
)
LANGUAGE PLPGSQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF NOT public.is_gridmaster() THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  RETURN QUERY
  SELECT rcl.id, rcl.target_user_id, tu.email::TEXT, rcl.changed_by_id,
    cu.email::TEXT, rcl.from_role, rcl.to_role, rcl.change_type::TEXT, rcl.created_at,
    rcl.org_id, o.name
  FROM public.role_change_log rcl
  LEFT JOIN auth.users tu ON tu.id = rcl.target_user_id
  LEFT JOIN auth.users cu ON cu.id = rcl.changed_by_id
  LEFT JOIN public.organizations o ON o.id = rcl.org_id
  WHERE (p_org_id IS NULL OR rcl.org_id = p_org_id)
    AND (p_target_user_id IS NULL OR rcl.target_user_id = p_target_user_id)
  ORDER BY rcl.created_at DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.get_audit_log(UUID, INTEGER, INTEGER, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_audit_log(UUID, INTEGER, INTEGER, UUID) TO authenticated;
