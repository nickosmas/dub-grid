-- Four gaps, each narrow (F-400, F-401, F-403).
--
-- 1. A same-day swap could leave someone with two shifts at once: only the two
--    shifts traded were compared, never the other shift either keeps that day.
-- 2. Two requests sent at the same moment for one shift were both made.
-- 3. Import Previous Schedule copied a past day corrected to nothing as a
--    removal.
-- 4. A Super Admin who is suspended or offboarded counted as the one left when
--    the last other one was demoted.
--
-- The functions are otherwise as they stood at 214, with the same access.
SET lock_timeout = '5s';

-- Whether someone's other published shifts that day overlap these hours, less
-- the one shift they are giving away.
CREATE FUNCTION public.works_overlapping_other_shift(
  p_org_id UUID,
  p_emp_id UUID,
  p_date DATE,
  p_shift_ids BIGINT[],
  p_job_ids BIGINT[],
  p_custom_start TEXT,
  p_custom_end TEXT,
  p_leaving_shift_ids BIGINT[],
  p_leaving_job_ids BIGINT[],
  p_leaving_custom_start TEXT,
  p_leaving_custom_end TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  WITH worked AS (
    SELECT segment.shift_id, segment.job_id,
      public.schedule_custom_time_at(cell.custom_start_time, segment.position::INTEGER) AS starts,
      public.schedule_custom_time_at(cell.custom_end_time, segment.position::INTEGER) AS ends,
      row_number() OVER (
        ORDER BY (
          segment.shift_id IS NOT DISTINCT FROM p_leaving_shift_ids[1]
          AND segment.job_id = p_leaving_job_ids[1]
        ) DESC,
        (
          public.schedule_custom_time_at(cell.custom_start_time, segment.position::INTEGER)
            IS NOT DISTINCT FROM p_leaving_custom_start
          AND public.schedule_custom_time_at(cell.custom_end_time, segment.position::INTEGER)
            IS NOT DISTINCT FROM p_leaving_custom_end
        ) DESC,
        segment.position
      ) AS place
    FROM public.get_schedule_cell_snapshot_payload(p_org_id, p_emp_id, p_date, 'published') AS cell
    CROSS JOIN LATERAL unnest(cell.shift_ids, cell.job_ids)
      WITH ORDINALITY AS segment(shift_id, job_id, position)
    WHERE cell.state_kind = 'worked'
  )
  SELECT EXISTS (
    SELECT 1 FROM worked
     WHERE worked.place > 1
       AND public.work_assignment_times_overlap(
         ARRAY[worked.shift_id], ARRAY[worked.job_id], worked.starts, worked.ends,
         COALESCE(p_shift_ids, '{}'::BIGINT[]), COALESCE(p_job_ids, '{}'::BIGINT[]),
         p_custom_start, p_custom_end
       )
  );
$$;
REVOKE ALL ON FUNCTION public.works_overlapping_other_shift(
  UUID, UUID, DATE, BIGINT[], BIGINT[], TEXT, TEXT, BIGINT[], BIGINT[], TEXT, TEXT
) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.swap_request_conflict(p_org_id uuid, p_requester_emp_id uuid, p_requester_shift_date date, p_requester_state jsonb, p_target_emp_id uuid, p_target_shift_date date, p_target_state jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_requester RECORD;
  v_target RECORD;
  v_requester_start TEXT := NULLIF(p_requester_state->>'customStartTime', '');
  v_requester_end TEXT := NULLIF(p_requester_state->>'customEndTime', '');
  v_target_start TEXT := NULLIF(p_target_state->>'customStartTime', '');
  v_target_end TEXT := NULLIF(p_target_state->>'customEndTime', '');
  v_existing RECORD;
BEGIN
  SELECT * INTO v_requester
  FROM public.resolve_existing_schedule_state_storage(p_org_id, p_requester_state);
  SELECT * INTO v_target
  FROM public.resolve_existing_schedule_state_storage(p_org_id, p_target_state);

  IF NOT public.employee_meets_job_requirements(p_requester_emp_id, v_target.job_ids) THEN
    RETURN 'The requester does not qualify for the shift they would take over';
  END IF;
  IF NOT public.employee_meets_job_requirements(p_target_emp_id, v_requester.job_ids) THEN
    RETURN 'The other person does not qualify for the shift they would take over';
  END IF;

  -- An overnight shift the day before, or an early one the day after, less the
  -- shift each gives away.
  IF public.works_overlapping_adjacent_day(
    p_org_id, p_requester_emp_id, p_target_shift_date,
    v_target.shift_ids, v_target.job_ids, v_target_start, v_target_end,
    p_requester_shift_date, v_requester.shift_ids, v_requester.job_ids
  ) THEN
    RETURN 'The requester already works overlapping hours the day before or after';
  END IF;
  IF public.works_overlapping_adjacent_day(
    p_org_id, p_target_emp_id, p_requester_shift_date,
    v_requester.shift_ids, v_requester.job_ids, v_requester_start, v_requester_end,
    p_target_shift_date, v_target.shift_ids, v_target.job_ids
  ) THEN
    RETURN 'The other person already works overlapping hours the day before or after';
  END IF;

  IF p_requester_shift_date = p_target_shift_date THEN
    IF public.work_assignment_times_overlap(
      COALESCE(v_requester.shift_ids, '{}'::BIGINT[]),
      COALESCE(v_requester.job_ids, '{}'::BIGINT[]),
      v_requester_start,
      v_requester_end,
      COALESCE(v_target.shift_ids, '{}'::BIGINT[]),
      COALESCE(v_target.job_ids, '{}'::BIGINT[]),
      v_target_start,
      v_target_end
    ) THEN
      RETURN 'These shifts overlap in time, so swapping them would change nothing';
    END IF;
    -- Each keeps whatever else they work that day.
    IF public.works_overlapping_other_shift(
      p_org_id, p_requester_emp_id, p_requester_shift_date,
      v_target.shift_ids, v_target.job_ids, v_target_start, v_target_end,
      v_requester.shift_ids, v_requester.job_ids, v_requester_start, v_requester_end
    ) THEN
      RETURN 'The requester already works overlapping hours on the date they would take over';
    END IF;
    IF public.works_overlapping_other_shift(
      p_org_id, p_target_emp_id, p_target_shift_date,
      v_requester.shift_ids, v_requester.job_ids, v_requester_start, v_requester_end,
      v_target.shift_ids, v_target.job_ids, v_target_start, v_target_end
    ) THEN
      RETURN 'The other person already works overlapping hours on the date they would take over';
    END IF;
    RETURN NULL;
  END IF;

  -- The requester takes the target's shift on the target's date.
  SELECT * INTO v_existing
  FROM public.get_schedule_cell_snapshot_payload(
    p_org_id, p_requester_emp_id, p_target_shift_date, 'published'
  );
  IF FOUND THEN
    IF v_existing.state_kind = 'absence' THEN
      RETURN 'The requester has time off on the date they would take over';
    END IF;
    IF v_existing.state_kind = 'worked'
       AND array_length(v_existing.job_ids, 1) IS NOT NULL
       AND public.work_assignment_times_overlap(
         COALESCE(v_existing.shift_ids, '{}'::BIGINT[]),
         COALESCE(v_existing.job_ids, '{}'::BIGINT[]),
         v_existing.custom_start_time,
         v_existing.custom_end_time,
         COALESCE(v_target.shift_ids, '{}'::BIGINT[]),
         COALESCE(v_target.job_ids, '{}'::BIGINT[]),
         v_target_start,
         v_target_end
       ) THEN
      RETURN 'The requester already works overlapping hours on the date they would take over';
    END IF;
  END IF;

  -- The target takes the requester's shift on the requester's date.
  SELECT * INTO v_existing
  FROM public.get_schedule_cell_snapshot_payload(
    p_org_id, p_target_emp_id, p_requester_shift_date, 'published'
  );
  IF FOUND THEN
    IF v_existing.state_kind = 'absence' THEN
      RETURN 'The other person has time off on the date they would take over';
    END IF;
    IF v_existing.state_kind = 'worked'
       AND array_length(v_existing.job_ids, 1) IS NOT NULL
       AND public.work_assignment_times_overlap(
         COALESCE(v_existing.shift_ids, '{}'::BIGINT[]),
         COALESCE(v_existing.job_ids, '{}'::BIGINT[]),
         v_existing.custom_start_time,
         v_existing.custom_end_time,
         COALESCE(v_requester.shift_ids, '{}'::BIGINT[]),
         COALESCE(v_requester.job_ids, '{}'::BIGINT[]),
         v_requester_start,
         v_requester_end
       ) THEN
      RETURN 'The other person already works overlapping hours on the date they would take over';
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_shift_request_unguarded(p_org_id uuid, p_type shift_request_type, p_requester_emp_id uuid, p_requester_shift_date date, p_target_emp_id uuid DEFAULT NULL::uuid, p_target_shift_date date DEFAULT NULL::date, p_idempotency_key uuid DEFAULT gen_random_uuid(), p_absence_type_id bigint DEFAULT NULL::bigint, p_requester_segment_index integer DEFAULT NULL::integer, p_target_segment_index integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_absence_conflict TEXT;
  v_request_id UUID;
  v_requester_shift RECORD;
  v_target_shift RECORD;
  v_requester_employee RECORD;
  v_target_employee RECORD;
  v_requester_shift_focus_area_id BIGINT;
  v_initial_status public.shift_request_status;
  v_requester_state JSONB;
  v_target_state JSONB;
  v_requester_required_focus_area_ids BIGINT[] := '{}'::BIGINT[];
  v_target_required_focus_area_ids BIGINT[] := '{}'::BIGINT[];
  v_requester_segment_ordinal INTEGER;
  v_target_segment_ordinal INTEGER;
  v_requester_selected_shift_ids BIGINT[];
  v_requester_selected_job_ids BIGINT[];
  v_requester_selected_is_mentored_flags BOOLEAN[];
  v_target_selected_shift_ids BIGINT[];
  v_target_selected_job_ids BIGINT[];
  v_target_selected_is_mentored_flags BOOLEAN[];
  v_requester_selected_custom_start TEXT;
  v_requester_selected_custom_end TEXT;
  v_target_selected_custom_start TEXT;
  v_target_selected_custom_end TEXT;
BEGIN
  -- Two submissions for the same people take turns, so the checks below see
  -- the request the other one made. In id order, so they can't deadlock.
  PERFORM pg_advisory_xact_lock(hashtextextended('shift_request_' || person::TEXT, 0))
  FROM (
    SELECT DISTINCT person FROM unnest(ARRAY[p_requester_emp_id, p_target_emp_id]) AS person
     WHERE person IS NOT NULL
     ORDER BY person
  ) AS people;

  -- Idempotency: return existing if already created
  SELECT id INTO v_request_id FROM public.shift_requests WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_request_id; END IF;

  IF p_requester_shift_date < public.org_today(p_org_id) THEN
    RAISE EXCEPTION 'Cannot create a request for a past shift';
  END IF;

  -- Validate calloff and targeted-pickup absence constraints
  IF p_type = 'calloff' THEN
    IF p_absence_type_id IS NULL THEN
      RAISE EXCEPTION 'Calloff requests require an absence type';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.absence_types
      WHERE id = p_absence_type_id AND org_id = p_org_id AND archived_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Absence type not found or archived';
    END IF;
  ELSIF p_type = 'pickup' AND (
    p_target_emp_id IS NOT NULL
    OR p_target_shift_date IS NOT NULL
    OR p_absence_type_id IS NOT NULL
  ) THEN
    IF p_target_emp_id IS NULL OR p_target_shift_date IS NULL OR p_absence_type_id IS NULL THEN
      RAISE EXCEPTION 'Targeted pickup requests require a target employee, target shift date, and absence type';
    END IF;

    IF p_target_shift_date IS DISTINCT FROM p_requester_shift_date THEN
      RAISE EXCEPTION 'Targeted pickup requests must target the requester shift date';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.absence_types
      WHERE id = p_absence_type_id AND org_id = p_org_id AND archived_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Absence type not found or archived';
    END IF;
  ELSIF p_absence_type_id IS NOT NULL THEN
    RAISE EXCEPTION 'Only calloff and targeted pickup requests can have an absence type';
  END IF;

  -- Validate requester is an active employee in this org
  SELECT id, user_id, status, focus_area_ids INTO v_requester_employee
  FROM public.employees
  WHERE id = p_requester_emp_id AND org_id = p_org_id AND archived_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee not found or archived';
  END IF;

  -- Validate caller is the requester (employee's linked user) or admin+ IN
  -- THIS org (or their own sandbox). caller_org_role() alone reflects the
  -- caller's role in their *current session* org, which can differ from
  -- p_org_id: checking it without an org match let an admin of one org
  -- act on another org's shift requests.
  IF v_requester_employee.user_id IS DISTINCT FROM auth.uid()
     AND NOT public.is_gridmaster()
     AND NOT (
       (public.caller_org_id() = p_org_id OR public.is_own_sandbox_org(p_org_id))
       AND public.caller_org_role()::TEXT IN ('super_admin', 'admin')
     )
     AND NOT public.is_own_sample_org(p_org_id) THEN
    RAISE EXCEPTION 'Unauthorized: you can only create requests for your own shifts';
  END IF;

  -- Validate requester owns a published shift on this date
  SELECT *
  INTO v_requester_shift
  FROM public.get_schedule_cell_snapshot_payload(
    p_org_id,
    p_requester_emp_id,
    p_requester_shift_date,
    'published'
  );

  IF NOT FOUND
     OR v_requester_shift.state_kind IS DISTINCT FROM 'worked'
     OR array_length(v_requester_shift.job_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'No published shift found for this employee on this date';
  END IF;

  v_requester_segment_ordinal := public.resolve_schedule_segment_ordinal(
    COALESCE(v_requester_shift.shift_ids, '{}'::BIGINT[]),
    COALESCE(v_requester_shift.job_ids, '{}'::BIGINT[]),
    v_requester_shift.custom_start_time,
    v_requester_shift.custom_end_time,
    p_requester_segment_index
  );
  v_requester_selected_shift_ids := ARRAY[v_requester_shift.shift_ids[v_requester_segment_ordinal]];
  v_requester_selected_job_ids := ARRAY[v_requester_shift.job_ids[v_requester_segment_ordinal]];
  v_requester_selected_is_mentored_flags := ARRAY[
    COALESCE(v_requester_shift.is_mentored_flags[v_requester_segment_ordinal], FALSE)
  ];
  v_requester_selected_custom_start := public.schedule_custom_time_at(
    v_requester_shift.custom_start_time,
    v_requester_segment_ordinal
  );
  v_requester_selected_custom_end := public.schedule_custom_time_at(
    v_requester_shift.custom_end_time,
    v_requester_segment_ordinal
  );

  IF public.has_work_assignment_started(
    p_org_id,
    p_requester_shift_date,
    COALESCE(v_requester_selected_shift_ids, '{}'::BIGINT[]),
    COALESCE(v_requester_selected_job_ids, '{}'::BIGINT[]),
    v_requester_selected_custom_start,
    v_requester_selected_custom_end
  ) THEN
    RAISE EXCEPTION 'Cannot create a request for a shift that has already started';
  END IF;

  v_requester_shift_focus_area_id := v_requester_shift.focus_area_id;

  -- Fall back to employee's primary focus area when shift has no focus_area_id
  IF v_requester_shift.focus_area_id IS NULL THEN
    v_requester_shift.focus_area_id := v_requester_employee.focus_area_ids[1];
  END IF;

  -- A worked cell may carry an absence after its shifts; only a whole-day
  -- absence has no shift to request
  IF v_requester_shift.state_kind = 'absence' THEN
    RAISE EXCEPTION 'Cannot create a request for an absence';
  END IF;

  IF (p_type = 'swap' OR (p_type = 'pickup' AND p_target_emp_id IS NOT NULL))
     AND (
       array_length(v_requester_selected_shift_ids, 1) IS NULL
       OR EXISTS (
         SELECT 1
         FROM unnest(COALESCE(v_requester_selected_shift_ids, '{}'::BIGINT[])) AS requester_segments(shift_id)
         WHERE requester_segments.shift_id IS NULL
       )
     ) THEN
    RAISE EXCEPTION 'This request requires a scheduled shift';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT required.focus_area_id), '{}'::BIGINT[])
  INTO v_requester_required_focus_area_ids
  FROM (
    SELECT v_requester_shift_focus_area_id AS focus_area_id
    WHERE v_requester_shift_focus_area_id IS NOT NULL
    UNION
    SELECT sc.focus_area_id
    FROM unnest(COALESCE(v_requester_selected_shift_ids, '{}'::BIGINT[])) AS shift_ids(shift_id)
    JOIN public.shift_categories sc
      ON sc.id = shift_ids.shift_id
     AND sc.org_id = p_org_id
    WHERE sc.focus_area_id IS NOT NULL
  ) required;

  v_requester_state := public.build_schedule_cell_state_json(
    'worked',
    v_requester_selected_shift_ids,
    v_requester_selected_job_ids,
    NULL,
    v_requester_selected_custom_start,
    v_requester_selected_custom_end,
    v_requester_shift.series_id,
    v_requester_shift.from_recurring,
    COALESCE(v_requester_selected_is_mentored_flags, '{}'::BOOLEAN[])
  );

  -- One waiting request per shift, so each shift of a double can have its
  -- own. A call-off or a cover gives the day an absence, and a day holds one,
  -- so a request that carries one still stands alone on its day. The open
  -- shift an earlier call-off left is nobody's own request, so it never stops
  -- them calling off the day's other shift.
  IF EXISTS (
    SELECT 1 FROM public.shift_requests sr
    WHERE sr.requester_emp_id = p_requester_emp_id
      AND sr.requester_shift_date = p_requester_shift_date
      AND sr.org_id = p_org_id
      AND sr.status IN ('open', 'pending_approval') AND sr.expires_at > now()
      AND sr.parent_request_id IS NULL
      AND (
        sr.absence_type_id IS NOT NULL
        OR p_absence_type_id IS NOT NULL
        OR EXISTS (
          SELECT 1
          FROM public.resolve_existing_schedule_state_storage(p_org_id, sr.requester_state) st
          WHERE st.shift_ids IS NOT DISTINCT FROM v_requester_selected_shift_ids
            AND st.job_ids IS NOT DISTINCT FROM v_requester_selected_job_ids
        )
      )
  ) THEN
    RAISE EXCEPTION 'An active request already exists for this shift';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.shift_requests
    WHERE target_emp_id = p_requester_emp_id
      AND target_shift_date = p_requester_shift_date
      AND org_id = p_org_id
      AND status IN ('open', 'pending_approval') AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'This shift is already involved in another active request';
  END IF;

  -- Calloffs go straight to pending_approval; pickups/swaps start as open
  IF p_type = 'calloff' THEN
    v_initial_status := 'pending_approval';
  ELSE
    v_initial_status := 'open';
  END IF;

  -- For targeted pickups: validate the requested teammate has an absence on the same date
  IF p_type = 'pickup' AND p_target_emp_id IS NOT NULL THEN
    IF p_requester_emp_id = p_target_emp_id THEN
      RAISE EXCEPTION 'Cannot request yourself for pickup';
    END IF;

    -- Validate target employee exists and is active
    SELECT id, focus_area_ids
    INTO v_target_employee
    FROM public.employees
    WHERE id = p_target_emp_id AND org_id = p_org_id AND archived_at IS NULL AND public.employee_schedulable_on(id, p_requester_shift_date);

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target employee not found, archived, or inactive';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM unnest(v_requester_required_focus_area_ids) AS required(focus_area_id)
      WHERE NOT (required.focus_area_id = ANY(COALESCE(v_target_employee.focus_area_ids, '{}'::BIGINT[])))
    ) THEN
      RAISE EXCEPTION 'Target employee is not eligible for the requester shift focus area';
    END IF;

    SELECT *
    INTO v_target_shift
    FROM public.get_schedule_cell_snapshot_payload(
      p_org_id,
      p_target_emp_id,
      p_target_shift_date,
      'published'
    );

    IF NOT FOUND OR v_target_shift.state_kind IS DISTINCT FROM 'absence' THEN
      RAISE EXCEPTION 'Target employee has no published absence on the specified date';
    END IF;

    v_target_state := public.build_schedule_cell_state_json(
      'absence',
      '{}'::BIGINT[],
      '{}'::BIGINT[],
      v_target_shift.absence_type_id,
      NULL,
      NULL,
      v_target_shift.series_id,
      v_target_shift.from_recurring,
      '{}'::BOOLEAN[]
    );

    IF EXISTS (
      SELECT 1 FROM public.shift_requests
      WHERE (
        (requester_emp_id = p_target_emp_id AND requester_shift_date = p_target_shift_date)
        OR (target_emp_id = p_target_emp_id AND target_shift_date = p_target_shift_date)
      )
        AND org_id = p_org_id
        AND status IN ('open', 'pending_approval') AND expires_at > now()
    ) THEN
      RAISE EXCEPTION 'The target employee is already involved in another active request on this date';
    END IF;
  END IF;

  -- For swaps: validate target
  IF p_type = 'swap' THEN
    IF p_target_emp_id IS NULL OR p_target_shift_date IS NULL THEN
      RAISE EXCEPTION 'Swap requests require a target employee and shift date';
    END IF;

    IF p_requester_emp_id = p_target_emp_id THEN
      RAISE EXCEPTION 'Cannot swap with yourself';
    END IF;

    IF p_target_shift_date < public.org_today(p_org_id) THEN
      RAISE EXCEPTION 'Cannot create a swap request for a past target shift';
    END IF;

    -- Validate target employee exists and is active
    SELECT id, focus_area_ids
    INTO v_target_employee
    FROM public.employees
      WHERE id = p_target_emp_id AND org_id = p_org_id AND archived_at IS NULL AND public.employee_schedulable_on(id, p_requester_shift_date)
    ;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target employee not found, archived, or inactive';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM unnest(v_requester_required_focus_area_ids) AS required(focus_area_id)
      WHERE NOT (required.focus_area_id = ANY(COALESCE(v_target_employee.focus_area_ids, '{}'::BIGINT[])))
    ) THEN
      RAISE EXCEPTION 'Target employee is not eligible for the requester shift focus area';
    END IF;

    -- Validate target owns a published shift on the target date
    SELECT *
    INTO v_target_shift
    FROM public.get_schedule_cell_snapshot_payload(
      p_org_id,
      p_target_emp_id,
      p_target_shift_date,
      'published'
    );

    IF NOT FOUND
       OR v_target_shift.state_kind IS DISTINCT FROM 'worked'
       OR array_length(v_target_shift.job_ids, 1) IS NULL THEN
      RAISE EXCEPTION 'Target employee has no published shift on the specified date';
    END IF;

    v_target_segment_ordinal := public.resolve_schedule_segment_ordinal(
      COALESCE(v_target_shift.shift_ids, '{}'::BIGINT[]),
      COALESCE(v_target_shift.job_ids, '{}'::BIGINT[]),
      v_target_shift.custom_start_time,
      v_target_shift.custom_end_time,
      p_target_segment_index
    );
    v_target_selected_shift_ids := ARRAY[v_target_shift.shift_ids[v_target_segment_ordinal]];
    v_target_selected_job_ids := ARRAY[v_target_shift.job_ids[v_target_segment_ordinal]];
    v_target_selected_is_mentored_flags := ARRAY[
      COALESCE(v_target_shift.is_mentored_flags[v_target_segment_ordinal], FALSE)
    ];
    v_target_selected_custom_start := public.schedule_custom_time_at(
      v_target_shift.custom_start_time,
      v_target_segment_ordinal
    );
    v_target_selected_custom_end := public.schedule_custom_time_at(
      v_target_shift.custom_end_time,
      v_target_segment_ordinal
    );

    IF public.has_work_assignment_started(
      p_org_id,
      p_target_shift_date,
      COALESCE(v_target_selected_shift_ids, '{}'::BIGINT[]),
      COALESCE(v_target_selected_job_ids, '{}'::BIGINT[]),
      v_target_selected_custom_start,
      v_target_selected_custom_end
    ) THEN
      RAISE EXCEPTION 'Cannot create a swap request for a target shift that has already started';
    END IF;

    -- Check target shift is not a whole-day absence
    IF v_target_shift.state_kind = 'absence' THEN
      RAISE EXCEPTION 'Cannot swap with an absence';
    END IF;

    -- Each side takes a shift on the other's date: nobody who left early that
    -- day, and nobody whose late arrival overlaps the shift (item 50)
    v_absence_conflict := public.rest_of_day_absence_conflict(
      p_org_id,
      p_target_emp_id,
      p_requester_shift_date,
      v_requester_selected_shift_ids,
      v_requester_selected_job_ids,
      v_requester_selected_custom_start,
      v_requester_selected_custom_end
    );
    IF v_absence_conflict IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot swap: they are absent %', v_absence_conflict;
    END IF;

    v_absence_conflict := public.rest_of_day_absence_conflict(
      p_org_id,
      p_requester_emp_id,
      p_target_shift_date,
      v_target_selected_shift_ids,
      v_target_selected_job_ids,
      v_target_selected_custom_start,
      v_target_selected_custom_end
    );
    IF v_absence_conflict IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot swap: you are absent %', v_absence_conflict;
    END IF;

    IF array_length(v_target_selected_shift_ids, 1) IS NULL
       OR EXISTS (
         SELECT 1
         FROM unnest(COALESCE(v_target_selected_shift_ids, '{}'::BIGINT[])) AS target_segments(shift_id)
         WHERE target_segments.shift_id IS NULL
       ) THEN
      RAISE EXCEPTION 'Cannot swap with a general job';
    END IF;

    SELECT COALESCE(array_agg(DISTINCT required.focus_area_id), '{}'::BIGINT[])
    INTO v_target_required_focus_area_ids
    FROM (
      SELECT v_target_shift.focus_area_id AS focus_area_id
      WHERE v_target_shift.focus_area_id IS NOT NULL
      UNION
      SELECT sc.focus_area_id
      FROM unnest(COALESCE(v_target_selected_shift_ids, '{}'::BIGINT[])) AS shift_ids(shift_id)
      JOIN public.shift_categories sc
        ON sc.id = shift_ids.shift_id
       AND sc.org_id = p_org_id
      WHERE sc.focus_area_id IS NOT NULL
    ) required;

    IF EXISTS (
      SELECT 1
      FROM unnest(v_target_required_focus_area_ids) AS required(focus_area_id)
      WHERE NOT (required.focus_area_id = ANY(COALESCE(v_requester_employee.focus_area_ids, '{}'::BIGINT[])))
    ) THEN
      RAISE EXCEPTION 'Requester is not eligible for the target shift focus area';
    END IF;

    v_target_state := public.build_schedule_cell_state_json(
      'worked',
      v_target_selected_shift_ids,
      v_target_selected_job_ids,
      NULL,
      v_target_selected_custom_start,
      v_target_selected_custom_end,
      v_target_shift.series_id,
      v_target_shift.from_recurring,
      COALESCE(v_target_selected_is_mentored_flags, '{}'::BOOLEAN[])
    );

    -- Block if target's shift is already involved in any active request
    IF EXISTS (
      SELECT 1 FROM public.shift_requests
      WHERE (
        (requester_emp_id = p_target_emp_id AND requester_shift_date = p_target_shift_date)
        OR (target_emp_id = p_target_emp_id AND target_shift_date = p_target_shift_date)
      )
        AND org_id = p_org_id
        AND status IN ('open', 'pending_approval') AND expires_at > now()
    ) THEN
      RAISE EXCEPTION 'The target''s shift is already involved in another active request';
    END IF;
  END IF;

  -- Create the request
  IF p_type = 'swap' THEN
    INSERT INTO public.shift_requests (
      org_id, type, status,
      requester_emp_id, requester_shift_date, requester_state,
      target_emp_id, target_shift_date, target_state,
      idempotency_key
    ) VALUES (
      p_org_id, p_type, v_initial_status,
      p_requester_emp_id, p_requester_shift_date,
      v_requester_state,
      p_target_emp_id, p_target_shift_date, v_target_state,
      p_idempotency_key
    ) RETURNING id INTO v_request_id;
  ELSIF p_type = 'calloff' THEN
    INSERT INTO public.shift_requests (
      org_id, type, status,
      requester_emp_id, requester_shift_date, requester_state,
      absence_type_id, idempotency_key
    ) VALUES (
      p_org_id, p_type, v_initial_status,
      p_requester_emp_id, p_requester_shift_date, v_requester_state,
      p_absence_type_id, p_idempotency_key
    ) RETURNING id INTO v_request_id;
  ELSIF p_type = 'pickup' AND p_target_emp_id IS NOT NULL THEN
    INSERT INTO public.shift_requests (
      org_id, type, status,
      requester_emp_id, requester_shift_date, requester_state,
      target_emp_id, target_shift_date, target_state,
      absence_type_id, idempotency_key
    ) VALUES (
      p_org_id, p_type, v_initial_status,
      p_requester_emp_id, p_requester_shift_date, v_requester_state,
      p_target_emp_id, p_target_shift_date, v_target_state,
      p_absence_type_id, p_idempotency_key
    ) RETURNING id INTO v_request_id;
  ELSE
    INSERT INTO public.shift_requests (
      org_id, type, status,
      requester_emp_id, requester_shift_date, requester_state,
      target_emp_id, target_shift_date,
      idempotency_key
    ) VALUES (
      p_org_id, p_type, v_initial_status,
      p_requester_emp_id, p_requester_shift_date, v_requester_state,
      NULL, NULL,
      p_idempotency_key
    ) RETURNING id INTO v_request_id;
  END IF;

  RETURN v_request_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.import_previous_schedule(p_org_id uuid, p_source_start date, p_source_end date, p_target_start date, p_target_end date, p_dry_run boolean DEFAULT false)
 RETURNS TABLE(emp_id uuid, source_date date, target_date date, outcome text, reason text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_actor_id        UUID := auth.uid();
  v_source_span     INTEGER;
  v_target_span     INTEGER;
  r                 RECORD;
  v_disq            TEXT;
  v_segment_disq    TEXT;
  v_segment_count   INTEGER;
  v_existing_version BIGINT;
  v_today           DATE := public.org_today(p_org_id);
BEGIN
  -- Permission gates: same as every other draft-write path.
  IF NOT public.check_admin_permission_for_org('canEditShifts', p_org_id) THEN
    RAISE EXCEPTION 'Unauthorized: missing canEditShifts permission';
  END IF;

  IF NOT public.is_authorized_org(p_org_id) THEN
    RAISE EXCEPTION 'Unauthorized: org mismatch';
  END IF;

  IF p_source_start IS NULL OR p_source_end IS NULL
     OR p_target_start IS NULL OR p_target_end IS NULL THEN
    RAISE EXCEPTION 'Invalid date range';
  END IF;

  IF p_source_end < p_source_start OR p_target_end < p_target_start THEN
    RAISE EXCEPTION 'Range end precedes range start';
  END IF;

  v_source_span := (p_source_end - p_source_start) + 1;
  v_target_span := (p_target_end - p_target_start) + 1;
  IF v_source_span <> v_target_span THEN
    RAISE EXCEPTION 'Source and target ranges must cover the same number of days';
  END IF;

  -- Serialize concurrent imports against the same target.
  PERFORM pg_advisory_xact_lock(
    hashtext('import_previous_' || p_org_id::TEXT || '_' || p_target_start::TEXT)
  );

  -- Iterate the effective source cells. The CTE picks the draft if present
  -- and not deleted, else the published snapshot, matching the client's
  -- display rule. Cells whose effective snapshot is empty are dropped.
  FOR r IN
    WITH effective AS (
      SELECT
        c.emp_id,
        c.date AS source_date,
        CASE
          WHEN draft.id IS NOT NULL AND draft.state_kind <> 'deleted'
            THEN draft.id
          ELSE published.id
        END AS snapshot_id,
        CASE
          WHEN draft.id IS NOT NULL AND draft.state_kind <> 'deleted'
            THEN draft.state_kind
          ELSE published.state_kind
        END AS state_kind,
        CASE
          WHEN draft.id IS NOT NULL AND draft.state_kind <> 'deleted'
            THEN draft.absence_type_id
          ELSE published.absence_type_id
        END AS absence_type_id,
        CASE
          WHEN draft.id IS NOT NULL AND draft.state_kind <> 'deleted'
            THEN draft.custom_start_time
          ELSE published.custom_start_time
        END AS custom_start_time,
        CASE
          WHEN draft.id IS NOT NULL AND draft.state_kind <> 'deleted'
            THEN draft.custom_end_time
          ELSE published.custom_end_time
        END AS custom_end_time,
        CASE
          WHEN draft.id IS NOT NULL AND draft.state_kind <> 'deleted'
            THEN draft.absence_start_time
          ELSE published.absence_start_time
        END AS absence_start_time,
        CASE
          WHEN draft.id IS NOT NULL AND draft.state_kind <> 'deleted'
            THEN draft.absence_end_time
          ELSE published.absence_end_time
        END AS absence_end_time
      FROM public.schedule_cells c
      LEFT JOIN public.schedule_cell_snapshots draft
        ON draft.cell_id = c.id AND draft.snapshot_kind = 'draft'
      LEFT JOIN public.schedule_cell_snapshots published
        ON published.cell_id = c.id AND published.snapshot_kind = 'published'
      WHERE c.org_id = p_org_id
        AND c.date BETWEEN p_source_start AND p_source_end
        AND (
          (draft.id IS NOT NULL AND draft.state_kind <> 'deleted')
          -- A day corrected to nothing keeps an empty published copy.
          OR (draft.id IS NULL AND published.id IS NOT NULL AND published.state_kind <> 'deleted')
        )
    ),
    with_segments AS (
      SELECT
        eff.emp_id,
        eff.source_date,
        eff.state_kind,
        eff.absence_type_id,
        eff.custom_start_time,
        eff.custom_end_time,
        eff.absence_start_time,
        eff.absence_end_time,
        COALESCE(
          ARRAY(
            SELECT seg.shift_id
            FROM public.schedule_cell_segments seg
            WHERE seg.snapshot_id = eff.snapshot_id
            ORDER BY seg.position
          ),
          '{}'::BIGINT[]
        ) AS shift_ids,
        COALESCE(
          ARRAY(
            SELECT seg.job_id
            FROM public.schedule_cell_segments seg
            WHERE seg.snapshot_id = eff.snapshot_id
            ORDER BY seg.position
          ),
          '{}'::BIGINT[]
        ) AS job_ids,
        COALESCE(
          ARRAY(
            SELECT COALESCE(seg.is_mentored, FALSE)
            FROM public.schedule_cell_segments seg
            WHERE seg.snapshot_id = eff.snapshot_id
            ORDER BY seg.position
          ),
          '{}'::BOOLEAN[]
        ) AS is_mentored_flags
      FROM effective eff
    )
    SELECT
      ws.emp_id,
      ws.source_date,
      (p_target_start + (ws.source_date - p_source_start))::DATE AS target_date,
      ws.state_kind,
      ws.absence_type_id,
      ws.custom_start_time,
      ws.custom_end_time,
      ws.absence_start_time,
      ws.absence_end_time,
      ws.shift_ids,
      ws.job_ids,
      ws.is_mentored_flags
    FROM with_segments ws
    -- Days before today are corrected, not drafted (111), so they're skipped.
    WHERE p_target_start + (ws.source_date - p_source_start) >= v_today
    ORDER BY ws.source_date, ws.emp_id
  LOOP
    -- Initialize OUT row for this iteration.
    emp_id := r.emp_id;
    source_date := r.source_date;
    target_date := r.target_date;
    outcome := NULL;
    reason := NULL;

    -- Defensive: effective state must actually have content. The CTE filters
    -- empty effective snapshots, but worked-with-zero-segments could slip
    -- past the filter; reject explicitly so the UI surfaces it.
    IF r.state_kind = 'worked' AND COALESCE(array_length(r.job_ids, 1), 0) = 0 THEN
      outcome := 'skipped';
      reason := 'source_has_no_content';
      RETURN NEXT;
      CONTINUE;
    END IF;
    IF r.state_kind = 'absence' AND r.absence_type_id IS NULL THEN
      outcome := 'skipped';
      reason := 'source_has_no_content';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Employee active gate.
    IF NOT EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = r.emp_id
        AND e.org_id = p_org_id
        AND e.archived_at IS NULL
        AND public.employee_schedulable_on(e.id, r.target_date)
    ) THEN
      outcome := 'skipped';
      reason := 'employee_inactive';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Serialize check + write against any concurrent writer of this target
    -- cell using the same advisory key write_schedule_cell_snapshot_internal
    -- uses. Without this lock, a manual draft landing between the empty
    -- check and our write would be silently overwritten. Advisory locks are
    -- reentrant within one xact, so the inner write's lock acquisition is a
    -- no-op.
    PERFORM pg_advisory_xact_lock(
      hashtext('schedule_cell_' || r.emp_id::TEXT || '_' || r.target_date::TEXT)
    );

    -- Target already has effective content (any draft non-deleted, or any
    -- published). Uses the exact same rule grid display uses.
    IF public.schedule_cell_has_effective_content(p_org_id, r.emp_id, r.target_date) THEN
      outcome := 'skipped';
      reason := 'target_has_data';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Per-segment qualification gate (worked only). First failing segment
    -- names the reason.
    IF r.state_kind = 'worked' THEN
      v_segment_count := COALESCE(array_length(r.job_ids, 1), 0);
      v_disq := NULL;
      FOR i IN 1..v_segment_count LOOP
        v_segment_disq := public.is_employee_qualified_for_shift_job(
          r.emp_id, r.shift_ids[i], r.job_ids[i]
        );
        IF v_segment_disq IS NOT NULL THEN
          v_disq := v_segment_disq;
          EXIT;
        END IF;
      END LOOP;

      IF v_disq IS NOT NULL THEN
        outcome := 'skipped';
        reason := 'disqualified:' || v_disq;
        RETURN NEXT;
        CONTINUE;
      END IF;
    END IF;

    -- Shifts without a job are off: a copy would add new ones.
    IF r.state_kind = 'worked'
       AND public.adds_shift_without_job(p_org_id, r.emp_id, r.target_date, r.shift_ids, r.job_ids) THEN
      outcome := 'skipped';
      reason := 'shift_without_job_off';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- An archived job stays on the cells that hold it: a copy would add it.
    IF r.state_kind = 'worked'
       AND public.adds_archived_job(p_org_id, r.emp_id, r.target_date, r.shift_ids, r.job_ids) THEN
      outcome := 'skipped';
      reason := 'archived_job';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- All gates passed.
    IF p_dry_run THEN
      outcome := 'imported';
      reason := NULL;
      RETURN NEXT;
      CONTINUE;
    END IF;

    SELECT c.version INTO v_existing_version
    FROM public.schedule_cells c
    WHERE c.org_id = p_org_id
      AND c.emp_id = r.emp_id
      AND c.date = r.target_date;

    PERFORM public.write_schedule_cell_snapshot_internal(
      p_org_id,
      r.emp_id,
      r.target_date,
      'draft',
      r.state_kind,
      CASE WHEN r.state_kind = 'worked' THEN r.shift_ids ELSE '{}'::BIGINT[] END,
      CASE WHEN r.state_kind = 'worked' THEN r.job_ids ELSE '{}'::BIGINT[] END,
      CASE WHEN r.state_kind IN ('absence', 'worked') THEN r.absence_type_id ELSE NULL END,
      CASE WHEN r.state_kind = 'worked' THEN r.custom_start_time ELSE NULL END,
      CASE WHEN r.state_kind = 'worked' THEN r.custom_end_time ELSE NULL END,
      NULL,
      FALSE,
      NULL,
      COALESCE(v_existing_version, 0),
      v_actor_id,
      CASE WHEN r.state_kind = 'worked' THEN r.is_mentored_flags ELSE '{}'::BOOLEAN[] END,
      p_absence_start_time => r.absence_start_time,
      p_absence_end_time => r.absence_end_time
    );

    outcome := 'imported';
    reason := NULL;
    RETURN NEXT;
  END LOOP;

  RETURN;
END;
$function$;

CREATE OR REPLACE FUNCTION public.change_user_role_unguarded(p_target_user_id uuid, p_new_role text, p_changed_by_id uuid, p_idempotency_key text, p_org_id uuid DEFAULT NULL::uuid, p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_old_role          TEXT;
  v_current_updated_at TIMESTAMPTZ;
  v_target_org_id     UUID;
  v_caller_platform_role TEXT;
  v_caller_org_role   TEXT;
  v_caller_org_id     UUID;
BEGIN
  -- A Gridmaster's grant needs a recent sign-in here too, not only in the
  -- route, so a stale or stolen token cannot grant through the data API.
  IF public.is_gridmaster() AND NOT public.caller_has_fresh_proof() THEN
    RAISE EXCEPTION 'STEP_UP_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_changed_by_id <> auth.uid() THEN
    RAISE EXCEPTION 'Caller identity mismatch';
  END IF;

  -- Self-action guard: no one may change their own org role (neither demotion
  -- nor promotion). Mirrors the gridmaster self-demotion guard. Forces another
  -- admin to act, which also prevents self-inflicted lockout.
  IF p_target_user_id = p_changed_by_id THEN
    RAISE EXCEPTION 'SELF_ACTION_FORBIDDEN: you cannot change your own role';
  END IF;

  -- Advisory lock prevents two callers from changing the same user's role
  -- simultaneously (last-write-wins race). Released at end of transaction.
  PERFORM pg_advisory_xact_lock(hashtext('change_role_' || p_target_user_id::TEXT));

  IF EXISTS (
    SELECT 1 FROM role_change_log WHERE idempotency_key = p_idempotency_key
  ) THEN
    RETURN jsonb_build_object('status', 'already_applied');
  END IF;

  -- Resolve the org context: prefer explicit p_org_id, fall back to target's active org.
  IF p_org_id IS NOT NULL THEN
    v_target_org_id := p_org_id;
  ELSE
    SELECT org_id INTO v_target_org_id
    FROM profiles WHERE id = p_target_user_id;
  END IF;

  IF v_target_org_id IS NULL THEN
    RAISE EXCEPTION 'Target user not found or has no active organization';
  END IF;

  SELECT org_role::TEXT, updated_at INTO v_old_role, v_current_updated_at
  FROM organization_memberships
  WHERE user_id = p_target_user_id AND org_id = v_target_org_id
  FOR UPDATE;

  IF v_old_role IS NULL THEN
    RAISE EXCEPTION 'Target user has no membership for this organization';
  END IF;

  IF p_expected_updated_at IS NOT NULL
     AND v_current_updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Organization membership changed elsewhere';
  END IF;

  -- Gridmaster authority comes only from is_gridmaster(), which also refuses
  -- a pending second factor, a deactivated account and a revoked session;
  -- the raw platform_role granted it to all three. Never NULL: the checks
  -- below compare it with <>.
  v_caller_platform_role := CASE
    WHEN public.is_gridmaster() THEN 'gridmaster'
    WHEN public.caller_is_platform_backend()
     AND public.platform_actor_has_role(
       p_changed_by_id, ARRAY['security']::public.platform_staff_role[]
     ) THEN 'gridmaster'
    ELSE 'none'
  END;

  -- Resolve caller's role in the target org (not their active org).
  v_caller_org_id := v_target_org_id;
  SELECT cm.org_role::TEXT INTO v_caller_org_role
  FROM organization_memberships cm
  WHERE cm.user_id = auth.uid() AND cm.org_id = v_target_org_id
    AND cm.archived_at IS NULL;

  IF v_caller_org_role IS NULL AND v_caller_platform_role <> 'gridmaster' THEN
    RAISE EXCEPTION 'Caller not found or has no membership';
  END IF;

  IF v_caller_platform_role <> 'gridmaster'
     AND COALESCE(v_caller_org_role, 'user') NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Unauthorized: only admins and gridmasters can change roles';
  END IF;

  -- Org scoping: caller must have membership in the target org (already verified above).
  IF v_caller_platform_role <> 'gridmaster' THEN
    IF v_caller_org_role IS NULL THEN
      RAISE EXCEPTION 'Unauthorized: cannot change roles for users outside your organization';
    END IF;
  END IF;

  -- Tier guard: an admin may not touch privileged accounts in either
  -- direction. They cannot promote anyone INTO admin/super_admin/gridmaster,
  -- and cannot change the role of a target who already holds one of those
  -- tiers (which would otherwise let an admin demote a super_admin). Only
  -- super_admins and gridmasters manage privileged roles.
  IF COALESCE(v_caller_org_role, 'user') = 'admin'
     AND (
       v_old_role IN ('gridmaster', 'admin', 'super_admin')
       OR p_new_role IN ('gridmaster', 'admin', 'super_admin')
     ) THEN
    RAISE EXCEPTION 'admin cannot change the role of an admin, super_admin, or gridmaster';
  END IF;

  -- Prevent demotion of the last super_admin in an org.
  IF v_old_role = 'super_admin' AND p_new_role <> 'super_admin' THEN
    -- One who is suspended or offboarded, or whose account is turned off, can't
    -- sign in, so doesn't count.
    IF NOT EXISTS (
      SELECT 1 FROM organization_memberships AS other
       WHERE other.org_id = v_target_org_id
         AND other.org_role = 'super_admin'
         AND other.user_id <> p_target_user_id
         AND other.archived_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM employees AS e
            WHERE e.org_id = other.org_id AND e.user_id = other.user_id
              AND (e.status = 'removed' OR e.suspended_at IS NOT NULL)
         )
         AND NOT EXISTS (
           SELECT 1 FROM profiles AS p
            WHERE p.id = other.user_id
              AND (p.deactivated_at IS NOT NULL OR p.terminated_at IS NOT NULL)
         )
    ) THEN
      RAISE EXCEPTION 'Cannot demote the last super_admin of an organization';
    END IF;
  END IF;

  -- Set session flag to bypass the guard_org_role_change trigger.
  -- This is the ONLY authorised path for org_role mutations.
  PERFORM set_config('app.allow_role_change', 'true', true);

  UPDATE organization_memberships
  SET org_role = p_new_role::org_role
  WHERE user_id = p_target_user_id AND org_id = v_target_org_id;

  UPDATE profiles
  SET version = version + 1, updated_at = NOW()
  WHERE id = p_target_user_id;

  INSERT INTO role_change_log
    (org_id, target_user_id, changed_by_id, from_role, to_role, idempotency_key)
  VALUES
    (v_target_org_id, p_target_user_id, p_changed_by_id, v_old_role, p_new_role, p_idempotency_key);

  INSERT INTO jwt_refresh_locks (user_id, locked_until, reason)
    VALUES (p_target_user_id, NOW() + INTERVAL '5 seconds', 'role_change')
  ON CONFLICT (user_id) DO UPDATE
    SET locked_until = NOW() + INTERVAL '5 seconds', reason = 'role_change';

  RETURN jsonb_build_object('status', 'success', 'from_role', v_old_role, 'to_role', p_new_role);
END;
$function$;
