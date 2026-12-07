-- A request ends when its shift starts, and each shift of a double can have
-- its own waiting request (owner, 2026-12-06).
--
-- Nobody can cover, swap or pick up a shift that is already underway, yet a
-- request kept waiting for 72 hours from when it was asked. Once its shift
-- started the apps stopped listing it, and it was not in anyone's history
-- either, since it never settled. Its expiry is now the earlier of the 72
-- hours and the start of the shift it is about (for a swap, the earlier of
-- the two shifts), so the answering functions refuse it from that moment and
-- the hourly sweeper marks it expired and tells the asker.

CREATE OR REPLACE FUNCTION public.shift_request_starts_at(
  p_org_id UUID,
  p_shift_date DATE,
  p_state JSONB
) RETURNS TIMESTAMPTZ
LANGUAGE PLPGSQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_timezone TEXT;
  v_state RECORD;
  v_earliest TIME;
BEGIN
  -- Only a worked shift has a start. Expiry is a convenience, so a state it
  -- can't read leaves the 72 hours rather than refusing the request.
  IF p_shift_date IS NULL OR p_state IS NULL OR p_state->>'kind' IS DISTINCT FROM 'worked' THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(timezone, 'UTC') INTO v_timezone
  FROM public.organizations
  WHERE id = p_org_id;

  SELECT * INTO v_state
  FROM public.resolve_existing_schedule_state_storage(p_org_id, p_state);

  SELECT MIN(r.start_time) INTO v_earliest
  FROM public.resolve_work_assignment_time_ranges(
    COALESCE(v_state.shift_ids, '{}'::BIGINT[]),
    COALESCE(v_state.job_ids, '{}'::BIGINT[]),
    NULLIF(p_state->>'customStartTime', ''),
    NULLIF(p_state->>'customEndTime', '')
  ) r;

  IF v_earliest IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN (p_shift_date + v_earliest) AT TIME ZONE COALESCE(v_timezone, 'UTC');
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.shift_request_starts_at(UUID, DATE, JSONB)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.shift_request_expires_at_shift_start()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_starts_at TIMESTAMPTZ;
BEGIN
  -- LEAST skips a NULL, so a side with no hours never decides.
  v_starts_at := LEAST(
    public.shift_request_starts_at(NEW.org_id, NEW.requester_shift_date, NEW.requester_state),
    public.shift_request_starts_at(NEW.org_id, NEW.target_shift_date, NEW.target_state)
  );

  IF v_starts_at IS NOT NULL AND v_starts_at < NEW.expires_at THEN
    -- The table requires expiry after creation.
    NEW.expires_at := GREATEST(v_starts_at, NEW.created_at + INTERVAL '1 second');
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.shift_request_expires_at_shift_start()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_shift_request_expires_at_shift_start ON public.shift_requests;
CREATE TRIGGER trg_shift_request_expires_at_shift_start
  BEFORE INSERT ON public.shift_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.shift_request_expires_at_shift_start();

-- Requests already waiting take the same expiry; one whose shift has started
-- is then closed by the sweeper's next run.
UPDATE public.shift_requests sr
SET expires_at = GREATEST(starts.at, sr.created_at + INTERVAL '1 second')
FROM (
  SELECT id,
         LEAST(
           public.shift_request_starts_at(org_id, requester_shift_date, requester_state),
           public.shift_request_starts_at(org_id, target_shift_date, target_state)
         ) AS at
  FROM public.shift_requests
  WHERE status IN ('open', 'pending_approval')
) starts
WHERE sr.id = starts.id
  AND starts.at IS NOT NULL
  AND starts.at < sr.expires_at;


-- Each shift of a double can have its own waiting request (owner,
-- 2026-12-06). create_shift_request_unguarded as 099 left it, with only the
-- one-request-per-day check narrowed to the shift asked about.
CREATE OR REPLACE FUNCTION public.create_shift_request_unguarded(
  p_org_id              UUID,
  p_type                public.shift_request_type,
  p_requester_emp_id    UUID,
  p_requester_shift_date DATE,
  p_target_emp_id       UUID DEFAULT NULL,
  p_target_shift_date   DATE DEFAULT NULL,
  p_idempotency_key     UUID DEFAULT gen_random_uuid(),
  p_absence_type_id     BIGINT DEFAULT NULL,
  p_requester_segment_index INTEGER DEFAULT NULL,
  p_target_segment_index INTEGER DEFAULT NULL
) RETURNS UUID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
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
  -- Idempotency: return existing if already created
  SELECT id INTO v_request_id FROM public.shift_requests WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_request_id; END IF;

  IF p_requester_shift_date < CURRENT_DATE THEN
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
     ) THEN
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
  -- so a request that carries one still stands alone on its day.
  IF EXISTS (
    SELECT 1 FROM public.shift_requests sr
    WHERE sr.requester_emp_id = p_requester_emp_id
      AND sr.requester_shift_date = p_requester_shift_date
      AND sr.org_id = p_org_id
      AND sr.status IN ('open', 'pending_approval')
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
      AND status IN ('open', 'pending_approval')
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
        AND status IN ('open', 'pending_approval')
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

    IF p_target_shift_date < CURRENT_DATE THEN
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
        AND status IN ('open', 'pending_approval')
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
$$;
