-- 203: Requests that ran out stop blocking new ones, and signed-in people read
-- and change only what the apps let them (F-313, F-337, F-361, F-362, F-366).

SET lock_timeout = '5s';

-- Only a condition changes in each function, so it is replaced where it stands.
DO $migration$
DECLARE
  v_change RECORD;
  v_definition TEXT;
BEGIN
  FOR v_change IN
    SELECT * FROM (VALUES
      -- A request past its end is over, whether or not the cleanup has marked it.
      ('public.create_shift_request_unguarded(uuid,public.shift_request_type,uuid,date,uuid,date,uuid,bigint,integer,integer)',
       $s$AND sr.status IN ('open', 'pending_approval')$s$, $s$AND sr.status IN ('open', 'pending_approval') AND sr.expires_at > now()$s$, 1),
      ('public.create_shift_request_unguarded(uuid,public.shift_request_type,uuid,date,uuid,date,uuid,bigint,integer,integer)',
       $s$AND status IN ('open', 'pending_approval')$s$, $s$AND status IN ('open', 'pending_approval') AND expires_at > now()$s$, 3),
      ('public.claim_shift_request_unguarded(uuid,uuid)',
       $s$AND sr.status IN ('open', 'pending_approval')$s$, $s$AND sr.status IN ('open', 'pending_approval') AND sr.expires_at > now()$s$, 1),
      ('public.volunteer_for_open_shift_unguarded(uuid,uuid,date,bigint[],bigint[],bigint,text,text,boolean[])',
       $s$AND sr.status IN ('open', 'pending_approval')$s$, $s$AND sr.status IN ('open', 'pending_approval') AND sr.expires_at > now()$s$, 1),
      -- Canceling someone else's request takes a permission about requests,
      -- shifts or staff, as the web app already asks.
      ('public.cancel_shift_request_unguarded(uuid,uuid,text)',
       $s$       AND public.caller_org_role()::TEXT IN ('super_admin', 'admin')$s$,
       $s$       AND (
         public.check_admin_permission('canApproveShiftRequests')
         OR public.check_admin_permission('canEditShifts')
         OR public.check_admin_permission('canManageEmployees')
       )$s$, 1)
    ) AS change(signature, old_text, new_text, times)
  LOOP
    v_definition := pg_get_functiondef(v_change.signature::REGPROCEDURE);
    IF array_length(string_to_array(v_definition, v_change.old_text), 1)
       IS DISTINCT FROM v_change.times + 1 THEN
      RAISE EXCEPTION '% is not the version this migration changes', v_change.signature;
    END IF;
    EXECUTE replace(v_definition, v_change.old_text, v_change.new_text);
  END LOOP;
END;
$migration$;

-- Contact details and invitations follow the permission that names them.
DROP POLICY IF EXISTS invitations_select ON public.invitations;
CREATE POLICY invitations_select ON public.invitations FOR SELECT TO authenticated
  USING (
    org_id = (SELECT public.caller_org_id())
    AND (
      (SELECT public.check_admin_permission('canManageEmployees'))
      OR (SELECT public.check_admin_permission('canViewEmployeeDetails'))
    )
  );

DROP POLICY IF EXISTS admin_memberships_select ON public.organization_memberships;
CREATE POLICY admin_memberships_select ON public.organization_memberships FOR SELECT TO authenticated
  USING (
    org_id = (SELECT public.caller_org_id())
    AND (
      (SELECT public.check_admin_permission('canManageEmployees'))
      OR (SELECT public.check_admin_permission('canViewEmployeeDetails'))
    )
    AND archived_at IS NULL
  );

-- The directory holds emails and phones. Only the server reads it, and leaves
-- out what the caller may not see.
REVOKE EXECUTE ON FUNCTION public.get_org_directory(UUID, INTEGER, INTEGER) FROM authenticated;

-- A forced sign-out is the server's to lift.
DROP POLICY IF EXISTS own_locks_only ON public.jwt_refresh_locks;
CREATE POLICY own_locks_only ON public.jwt_refresh_locks FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.jwt_refresh_locks FROM authenticated;

-- A cell with only a draft in it says that someone is planning that day.
DROP POLICY IF EXISTS members_select_schedule_cells ON public.schedule_cells;
CREATE POLICY members_select_schedule_cells ON public.schedule_cells FOR SELECT TO authenticated
  USING (
    org_id = (SELECT public.caller_org_id())
    AND (
      (SELECT public.check_admin_permission('canEditShifts'))
      OR EXISTS (
        SELECT 1 FROM public.schedule_cell_snapshots AS snapshot
        WHERE snapshot.cell_id = schedule_cells.id
          AND snapshot.snapshot_kind = 'published'
      )
    )
  );

DROP POLICY IF EXISTS shift_series_select ON public.shift_series;
CREATE POLICY shift_series_select ON public.shift_series FOR SELECT TO authenticated
  USING (
    org_id = (SELECT public.caller_org_id())
    AND (
      (SELECT public.check_admin_permission('canEditShifts'))
      OR (SELECT public.check_admin_permission('canManageShiftSeries'))
    )
  );

-- The server writes profile change requests, with the name and the stored
-- values it reads itself.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.profile_change_requests FROM authenticated;

-- The policies that hide DubGrid's internal accounts need their ids and nobody
-- else does, so they read them from a schema the data API doesn't serve.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;

CREATE OR REPLACE FUNCTION private.hidden_internal_user_ids()
RETURNS UUID[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.hidden_internal_user_ids();
$$;

REVOKE ALL ON FUNCTION private.hidden_internal_user_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.hidden_internal_user_ids() TO authenticated, service_role;

ALTER POLICY internal_hidden_select ON public.employees
  USING (user_id IS NULL OR NOT user_id = ANY ((SELECT private.hidden_internal_user_ids())::UUID[]));
ALTER POLICY internal_hidden_select ON public.organization_memberships
  USING (NOT user_id = ANY ((SELECT private.hidden_internal_user_ids())::UUID[]));
ALTER POLICY internal_hidden_select ON public.profiles
  USING (NOT id = ANY ((SELECT private.hidden_internal_user_ids())::UUID[]));

REVOKE EXECUTE ON FUNCTION public.hidden_internal_user_ids() FROM authenticated;
