-- 144: An approver's rights settle a request only when the approver acted.
--
-- F-242. Any Admin could file, claim, volunteer for or answer a request as
-- another employee: the request functions checked the Admin tier and no
-- permission key, and only the web route narrowed it to Edit shifts or
-- Manage staff. Auto-approval (030, 135) then settled the request with the
-- rights of an approver who was party to it, even when someone else had
-- acted for that approver. So an Admin without approve or publish rights
-- could file a call-off as an approver's employee row and have it approved,
-- and published, in the approver's name.
--
-- Two changes close it:
--
--   1. Acting for another employee needs Edit shifts or Manage staff in the
--      database too (Super Admins and Gridmasters as before), for the four
--      request entry points the routes guard the same way.
--   2. Each request records who filed it. Auto-approval uses an approver's
--      rights only when that approver is the caller, or is the requester and
--      filed the request themself. Requests filed before this migration have
--      no filer and wait for an approver, as they would have without
--      auto-approval.
--
-- Everything else the request functions do is unchanged.

SET lock_timeout = '5s';

ALTER TABLE public.shift_requests ADD COLUMN IF NOT EXISTS filed_by_user_id UUID;
ALTER TABLE public.shift_requests ALTER COLUMN filed_by_user_id SET DEFAULT auth.uid();

COMMENT ON COLUMN public.shift_requests.filed_by_user_id IS
  'The account that filed the request (auth.uid() at insert). NULL for requests filed before 144 or by the system.';

CREATE OR REPLACE FUNCTION public.refuse_acting_for_another_employee(
  p_org_id UUID,
  p_emp_id UUID
) RETURNS VOID
LANGUAGE PLPGSQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.employees
    WHERE id = p_emp_id
      AND org_id = p_org_id
      AND user_id IS DISTINCT FROM auth.uid()
  )
  AND NOT public.check_admin_permission('canEditShifts')
  AND NOT public.check_admin_permission('canManageEmployees') THEN
    RAISE EXCEPTION 'Unauthorized: you can only act on your own shifts';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.refuse_acting_for_another_employee(UUID, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_shift_request(p_org_id uuid, p_type shift_request_type, p_requester_emp_id uuid, p_requester_shift_date date, p_target_emp_id uuid DEFAULT NULL::uuid, p_target_shift_date date DEFAULT NULL::date, p_idempotency_key uuid DEFAULT gen_random_uuid(), p_absence_type_id bigint DEFAULT NULL::bigint, p_requester_segment_index integer DEFAULT NULL::integer, p_target_segment_index integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE PLPGSQL
 SECURITY DEFINER
 SET search_path = 'public'
AS $$
BEGIN
  PERFORM public.refuse_gridmaster_outside_org(p_org_id);
  PERFORM public.refuse_caller_outside_org(p_org_id);
  PERFORM public.refuse_acting_for_another_employee(p_org_id, p_requester_emp_id);
  RETURN public.create_shift_request_unguarded(
    p_org_id, p_type, p_requester_emp_id, p_requester_shift_date, p_target_emp_id,
    p_target_shift_date, p_idempotency_key, p_absence_type_id, p_requester_segment_index,
    p_target_segment_index
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.volunteer_for_open_shift(p_org_id uuid, p_emp_id uuid, p_shift_date date, p_shift_ids bigint[], p_job_ids bigint[], p_focus_area_id bigint, p_custom_start_time text DEFAULT NULL::text, p_custom_end_time text DEFAULT NULL::text, p_is_mentored_flags boolean[] DEFAULT '{}'::boolean[])
 RETURNS uuid
 LANGUAGE PLPGSQL
 SECURITY DEFINER
 SET search_path = 'public'
AS $$
BEGIN
  PERFORM public.refuse_gridmaster_outside_org(p_org_id);
  PERFORM public.refuse_caller_outside_org(p_org_id);
  PERFORM public.refuse_acting_for_another_employee(p_org_id, p_emp_id);
  RETURN public.volunteer_for_open_shift_unguarded(
    p_org_id, p_emp_id, p_shift_date, p_shift_ids, p_job_ids, p_focus_area_id,
    p_custom_start_time, p_custom_end_time, p_is_mentored_flags
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_shift_request(p_request_id UUID, p_claimer_emp_id UUID)
RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  PERFORM public.refuse_gridmaster_outside_org(public.shift_request_org_id(p_request_id));
  PERFORM public.refuse_request_outside_session_org(p_request_id);
  PERFORM public.refuse_acting_for_another_employee(
    public.shift_request_org_id(p_request_id), p_claimer_emp_id
  );
  PERFORM public.claim_shift_request_unguarded(p_request_id, p_claimer_emp_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_to_shift_request(
  p_request_id UUID,
  p_emp_id UUID,
  p_accept BOOLEAN
)
RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  PERFORM public.refuse_gridmaster_outside_org(public.shift_request_org_id(p_request_id));
  PERFORM public.refuse_request_outside_session_org(p_request_id);
  PERFORM public.refuse_acting_for_another_employee(
    public.shift_request_org_id(p_request_id), p_emp_id
  );
  PERFORM public.respond_to_shift_request_unguarded(p_request_id, p_emp_id, p_accept);
END;
$$;

CREATE OR REPLACE FUNCTION public.auto_approve_shift_request(
  p_request_id UUID
) RETURNS JSONB
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_request RECORD;
  v_requester_user_id UUID;
  v_target_user_id UUID;
  v_approver_user_id UUID;
  v_approver_name TEXT;
  v_note TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: not authenticated';
  END IF;

  -- A gridmaster acts under impersonation here; the platform never decides
  -- an organization's requests on its own authority.
  IF public.is_gridmaster() THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_request
  FROM public.shift_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;

  IF NOT public.is_authorized_org(v_request.org_id) THEN
    RAISE EXCEPTION 'Unauthorized: request belongs to a different organization';
  END IF;

  SELECT user_id INTO v_requester_user_id
  FROM public.employees
  WHERE id = v_request.requester_emp_id AND org_id = v_request.org_id;

  SELECT user_id INTO v_target_user_id
  FROM public.employees
  WHERE id = v_request.target_emp_id AND org_id = v_request.org_id;

  -- A missing target compares as NULL, which would slip past a plain OR.
  IF NOT (
    v_caller IS NOT DISTINCT FROM v_requester_user_id
    OR v_caller IS NOT DISTINCT FROM v_target_user_id
    OR public.caller_org_role()::TEXT IN ('super_admin', 'admin')
  ) THEN
    RAISE EXCEPTION 'Unauthorized: you are not party to this request';
  END IF;

  IF v_request.status != 'pending_approval' OR v_request.expires_at < now() THEN
    RETURN NULL;
  END IF;

  -- Only an approver's own action carries their rights: acting now as a
  -- party, or having filed the request themself before a teammate accepted
  -- it. Someone acting for them (an Admin who can edit shifts) never does.
  -- A call-off's own open pickup was authored by the system, so the absent
  -- person's rights do not carry to a claimer.
  IF (v_caller IS NOT DISTINCT FROM v_requester_user_id OR v_caller IS NOT DISTINCT FROM v_target_user_id)
     AND public.user_can_approve_shift_requests(v_caller, v_request.org_id) THEN
    v_approver_user_id := v_caller;
  ELSIF v_request.parent_request_id IS NULL
        AND v_requester_user_id IS NOT NULL
        AND v_request.filed_by_user_id IS NOT DISTINCT FROM v_requester_user_id
        AND public.user_can_approve_shift_requests(v_requester_user_id, v_request.org_id) THEN
    v_approver_user_id := v_requester_user_id;
  ELSE
    RETURN NULL;
  END IF;

  SELECT NULLIF(BTRIM(CONCAT_WS(' ', e.first_name, e.last_name)), '') INTO v_approver_name
  FROM public.employees e
  WHERE e.user_id = v_approver_user_id AND e.org_id = v_request.org_id
  LIMIT 1;

  v_note := format(
    'Auto-approved: %s can approve shift requests',
    COALESCE(v_approver_name, 'An approver')
  );

  PERFORM public.resolve_shift_request_checked(p_request_id, TRUE, v_note, v_approver_user_id);

  RETURN jsonb_build_object('approverUserId', v_approver_user_id, 'adminNote', v_note);
END;
$$;
REVOKE ALL ON FUNCTION public.auto_approve_shift_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auto_approve_shift_request(UUID) TO authenticated;
