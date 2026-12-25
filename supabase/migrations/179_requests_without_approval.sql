-- An organization can let pickups and swaps go on the schedule without a
-- manager approving them (owner, 2026-12-24). On by default: approval is
-- required unless the organization turns it off.
--
-- Off, a claimed pickup or an accepted swap is finalized at once, except when:
--   * it is a call-off, which leaves a shift empty that nobody agreed to take
--   * a day it writes has changes a scheduler hasn't published
--   * someone would go past a work limit. Hours are counted by the server, so
--     it checks this first, and only the server can call the function below.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS requests_need_approval BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN public.organizations.requests_need_approval IS
  'A manager approves pickups and swaps. Off: they go on the schedule once a teammate agrees, except call-offs, unpublished days and work limits.';

-- Which of a request's days have unpublished changes: the body of
-- shift_request_draft_cells, which answers only an approver.
CREATE OR REPLACE FUNCTION public.shift_request_draft_changes(p_request_id UUID)
RETURNS TABLE (emp_id UUID, shift_date DATE, has_shift_changes BOOLEAN, has_note_changes BOOLEAN)
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT cell.emp_id, cell.shift_date, shift_change.changed, note_change.changed
  FROM public.shift_request_published_cells(p_request_id) AS cell
  LEFT JOIN LATERAL public.get_schedule_cell_snapshot_payload(
    cell.org_id, cell.emp_id, cell.shift_date, 'draft'
  ) AS draft ON TRUE
  LEFT JOIN LATERAL public.get_schedule_cell_snapshot_payload(
    cell.org_id, cell.emp_id, cell.shift_date, 'published'
  ) AS published ON TRUE
  CROSS JOIN LATERAL (
    SELECT draft.cell_id IS NOT NULL AND (
      draft.state_kind = 'deleted'
      OR published.state_kind IS DISTINCT FROM draft.state_kind
      OR published.absence_type_id IS DISTINCT FROM draft.absence_type_id
      OR published.custom_start_time IS DISTINCT FROM draft.custom_start_time
      OR published.custom_end_time IS DISTINCT FROM draft.custom_end_time
      OR published.absence_start_time IS DISTINCT FROM draft.absence_start_time
      OR published.absence_end_time IS DISTINCT FROM draft.absence_end_time
      OR COALESCE(published.shift_ids, '{}'::BIGINT[]) <> COALESCE(draft.shift_ids, '{}'::BIGINT[])
      OR COALESCE(published.job_ids, '{}'::BIGINT[]) <> COALESCE(draft.job_ids, '{}'::BIGINT[])
      OR COALESCE(published.is_mentored_flags, '{}'::BOOLEAN[]) <> COALESCE(draft.is_mentored_flags, '{}'::BOOLEAN[])
    ) AS changed
  ) AS shift_change
  -- What discard_schedule_cell_draft_internal (086) undoes: draft notes, and
  -- notes deleted only in the draft.
  CROSS JOIN LATERAL (
    SELECT EXISTS (
      SELECT 1
      FROM public.schedule_notes note
      WHERE note.org_id = cell.org_id
        AND note.emp_id = cell.emp_id
        AND note.date = cell.shift_date
        AND note.status IN ('draft', 'draft_deleted')
    ) AS changed
  ) AS note_change
  WHERE shift_change.changed OR note_change.changed
  ORDER BY cell.emp_id, cell.shift_date;
$$;
REVOKE ALL ON FUNCTION public.shift_request_draft_changes(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.shift_request_draft_cells(p_request_id uuid)
 RETURNS TABLE(emp_id uuid, shift_date date, has_shift_changes boolean, has_note_changes boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_org_id UUID;
BEGIN
  SELECT request.org_id INTO v_org_id
  FROM public.shift_requests AS request
  WHERE request.id = p_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;

  PERFORM public.refuse_gridmaster_outside_org(v_org_id);
  PERFORM public.refuse_request_outside_session_org(p_request_id);

  IF NOT public.user_can_approve_shift_requests(auth.uid(), v_org_id) THEN
    RAISE EXCEPTION 'Unauthorized: you do not have permission to approve shift requests';
  END IF;

  RETURN QUERY
  SELECT * FROM public.shift_request_draft_changes(p_request_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.resolve_shift_request_checked(p_request_id uuid, p_approved boolean, p_note text, p_admin_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_request RECORD;
  v_reason TEXT;
  v_cell RECORD;
  v_before JSONB := '[]'::JSONB;
  v_before_keys UUID[] := '{}'::UUID[];
BEGIN
  -- With no approver there is no session either: the server settles it, and
  -- the unchecked function below refuses everything else.
  IF p_admin_user_id IS NOT NULL OR auth.uid() IS NOT NULL THEN
    PERFORM public.refuse_request_outside_session_org(p_request_id);
  END IF;

  IF p_approved THEN
    SELECT org_id, type, requester_emp_id, requester_shift_date, requester_state,
           target_emp_id, target_shift_date, target_state
    INTO v_request
    FROM public.shift_requests
    WHERE id = p_request_id;

    IF FOUND
       AND v_request.type = 'swap'
       AND v_request.target_emp_id IS NOT NULL
       AND v_request.target_shift_date IS NOT NULL
       AND v_request.target_state IS NOT NULL THEN
      v_reason := public.swap_request_conflict(
        v_request.org_id,
        v_request.requester_emp_id,
        v_request.requester_shift_date,
        v_request.requester_state,
        v_request.target_emp_id,
        v_request.target_shift_date,
        v_request.target_state
      );
      IF v_reason IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot approve: %', v_reason;
      END IF;
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(cell)), '[]'::JSONB)
    INTO v_before
    FROM public.shift_request_cell_states(p_request_id) AS cell;

    v_before_keys := public.shift_request_published_shift_keys(p_request_id);
  END IF;

  PERFORM public.resolve_shift_request_unchecked(p_request_id, p_approved, p_note, p_admin_user_id);

  IF p_approved AND EXISTS (
    SELECT 1 FROM public.shift_requests
    WHERE id = p_request_id AND status = 'approved'
  ) THEN
    PERFORM public.rekey_request_moved_shifts(p_request_id, v_before_keys);

    INSERT INTO public.shift_request_changes (
      org_id, shift_request_id, approved_by, emp_id, date, kind, from_state, to_state,
      from_absence_type_id, to_absence_type_id, updated_by,
      from_custom_start, from_custom_end, to_custom_start, to_custom_end
    )
    SELECT
      v_request.org_id,
      p_request_id,
      p_admin_user_id,
      after.emp_id,
      after.shift_date,
      CASE
        WHEN before.state IS NULL THEN 'new'
        WHEN after.state IS NULL THEN 'deleted'
        ELSE 'modified'
      END,
      before.state,
      after.state,
      before.absence_type_id,
      after.absence_type_id,
      p_admin_user_id,
      -- The first segment's time, as publish keeps it (092).
      NULLIF(split_part(COALESCE(before.custom_start, ''), '|', 1), '')::TIME,
      NULLIF(split_part(COALESCE(before.custom_end, ''), '|', 1), '')::TIME,
      NULLIF(split_part(COALESCE(after.custom_start, ''), '|', 1), '')::TIME,
      NULLIF(split_part(COALESCE(after.custom_end, ''), '|', 1), '')::TIME
    FROM public.shift_request_cell_states(p_request_id) AS after
    LEFT JOIN jsonb_to_recordset(v_before) AS before(
      emp_id UUID, shift_date DATE, state JSONB, absence_type_id BIGINT,
      custom_start TEXT, custom_end TEXT
    ) ON before.emp_id = after.emp_id AND before.shift_date = after.shift_date
    WHERE before.state IS DISTINCT FROM after.state;

    FOR v_cell IN
      SELECT * FROM public.shift_request_published_cells(p_request_id)
      ORDER BY emp_id, shift_date
    LOOP
      PERFORM public.discard_schedule_cell_draft_internal(
        v_cell.org_id, v_cell.emp_id, v_cell.shift_date, p_admin_user_id
      );
    END LOOP;
  END IF;
END;
$function$;

-- resolve_shift_request_unchecked (177) refuses anyone who can't approve. Only
-- that check changes, so it is replaced where it stands.
DO $migration$
DECLARE
  v_definition TEXT := pg_get_functiondef(
    'public.resolve_shift_request_unchecked(uuid,boolean,text,uuid)'::REGPROCEDURE
  );
  v_org_check TEXT := $old$  IF NOT public.is_gridmaster() AND NOT public.is_authorized_org(v_request.org_id) THEN
$old$;
  v_approver_check TEXT := $old$  IF NOT public.user_can_approve_shift_requests(p_admin_user_id, v_request.org_id) THEN
$old$;
BEGIN
  IF array_length(string_to_array(v_definition, v_org_check), 1) IS DISTINCT FROM 2
     OR array_length(string_to_array(v_definition, v_approver_check), 1) IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'resolve_shift_request_unchecked is not the version this migration changes';
  END IF;

  v_definition := replace(v_definition, v_org_check, $new$  IF p_admin_user_id IS NULL AND auth.uid() IS NULL THEN
    -- Nobody approves it: the server settles what the organization lets through.
    IF NOT p_approved OR NOT public.shift_request_skips_approval(p_request_id) THEN
      RAISE EXCEPTION 'Unauthorized: this request needs approval';
    END IF;
  ELSIF NOT public.is_gridmaster() AND NOT public.is_authorized_org(v_request.org_id) THEN
$new$);
  v_definition := replace(v_definition, v_approver_check, $new$  IF (p_admin_user_id IS NOT NULL OR auth.uid() IS NOT NULL)
     AND NOT public.user_can_approve_shift_requests(p_admin_user_id, v_request.org_id) THEN
$new$);
  EXECUTE v_definition;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.shift_request_skips_approval(p_request_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shift_requests AS request
    JOIN public.organizations AS organization ON organization.id = request.org_id
    WHERE request.id = p_request_id
      AND request.type IN ('pickup', 'swap')
      AND request.status = 'pending_approval'
      AND NOT organization.requests_need_approval
  );
$$;
REVOKE ALL ON FUNCTION public.shift_request_skips_approval(UUID) FROM PUBLIC, anon, authenticated;

-- Puts a request on the schedule with nobody approving it. Returns what
-- happened: 'finalized', 'needs_approval' or 'unpublished_changes'. The server
-- calls it after the person's own session claimed or accepted the request and
-- after counting their hours, so no browser session may.
CREATE OR REPLACE FUNCTION public.finalize_shift_request_without_approval(
  p_org_id UUID,
  p_request_id UUID,
  p_note TEXT
) RETURNS TEXT
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  PERFORM 1
  FROM public.shift_requests
  WHERE id = p_request_id AND org_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND OR NOT public.shift_request_skips_approval(p_request_id) THEN
    RETURN 'needs_approval';
  END IF;

  IF EXISTS (SELECT 1 FROM public.shift_request_draft_changes(p_request_id)) THEN
    RETURN 'unpublished_changes';
  END IF;

  PERFORM public.resolve_shift_request_checked(p_request_id, TRUE, p_note, NULL);
  RETURN 'finalized';
END;
$$;
REVOKE ALL ON FUNCTION public.finalize_shift_request_without_approval(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_shift_request_without_approval(UUID, UUID, TEXT)
  TO service_role;
