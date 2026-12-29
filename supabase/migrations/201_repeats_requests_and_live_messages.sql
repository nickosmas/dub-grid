-- 201: Repeats, requests, publish history and live messages (F-304, F-311,
-- F-312, F-318 to F-321, F-330, F-341, F-359).

SET lock_timeout = '5s';

-- The days a repeat falls on, never more than the 183 a series may hold.
CREATE OR REPLACE FUNCTION public.shift_series_dates(
  p_frequency public.shift_series_frequency,
  p_days_of_week SMALLINT[],
  p_start_date DATE,
  p_end_date DATE,
  p_max_occurrences INTEGER
)
RETURNS DATE[]
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(array_agg(picked.day ORDER BY picked.day), '{}'::DATE[])
  FROM (
    SELECT d.day::DATE AS day
    FROM generate_series(
      p_start_date::TIMESTAMP,
      LEAST(
        COALESCE(p_end_date, (p_start_date + INTERVAL '7 months')::DATE),
        p_start_date + 183 * 14
      )::TIMESTAMP,
      INTERVAL '1 day'
    ) AS d(day)
    WHERE p_frequency = 'daily'
      OR (
        (p_frequency = 'weekly'
          OR (p_frequency = 'biweekly' AND ((d.day::DATE - p_start_date) / 7) % 2 = 0))
        AND CASE
          WHEN array_length(p_days_of_week, 1) IS NULL
            THEN EXTRACT(DOW FROM d.day) = EXTRACT(DOW FROM p_start_date)
          ELSE EXTRACT(DOW FROM d.day)::INTEGER = ANY (p_days_of_week)
        END
      )
    ORDER BY d.day
    LIMIT GREATEST(LEAST(COALESCE(p_max_occurrences, 183), 183), 0)
  ) AS picked;
$$;

-- How many of a repeat's days from today on were left out because the person
-- is away or has left by then.
CREATE OR REPLACE FUNCTION public.shift_series_days_away(p_org_id UUID, p_series_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::INTEGER
  FROM public.shift_series s
  CROSS JOIN LATERAL unnest(public.shift_series_dates(
    s.frequency, s.days_of_week, s.start_date, s.end_date, s.max_occurrences
  )) AS day
  WHERE s.id = p_series_id
    AND s.org_id = p_org_id
    AND day >= public.org_today(p_org_id)
    AND NOT public.employee_schedulable_on(s.emp_id, day);
$$;

REVOKE ALL ON FUNCTION public.shift_series_dates(
  public.shift_series_frequency, SMALLINT[], DATE, DATE, INTEGER
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.shift_series_days_away(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shift_series_days_away(UUID, UUID) TO service_role;

-- Repeats keep the shift's own times and skip days the person is away.
CREATE OR REPLACE FUNCTION public.create_shift_series(p_series_id uuid, p_emp_id uuid, p_org_id uuid, p_state jsonb, p_frequency shift_series_frequency, p_days_of_week smallint[] DEFAULT NULL::smallint[], p_start_date date DEFAULT CURRENT_DATE, p_end_date date DEFAULT NULL::date, p_max_occurrences integer DEFAULT NULL::integer, p_keep_existing boolean DEFAULT false, p_origin_date date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
  v_series_id UUID := COALESCE(p_series_id, gen_random_uuid());
  v_state RECORD;
  v_current_date DATE;
  v_existing_cell_id UUID;
  v_existing_version BIGINT;
  v_existing_kind TEXT;
BEGIN
  IF NOT public.check_admin_permission_for_org('canManageShiftSeries', p_org_id) THEN
    RAISE EXCEPTION 'Unauthorized: missing canManageShiftSeries permission';
  END IF;

  IF NOT public.is_authorized_org(p_org_id) THEN
    RAISE EXCEPTION 'Unauthorized: org mismatch';
  END IF;

  IF p_start_date IS NULL THEN
    RAISE EXCEPTION 'Series start date is required';
  END IF;

  IF p_end_date < p_start_date THEN
    RAISE EXCEPTION 'Series end date must be on or after start date';
  END IF;

  IF p_max_occurrences <= 0 THEN
    RAISE EXCEPTION 'Series max occurrences must be positive';
  END IF;

  SELECT *
  INTO v_state
  FROM public.resolve_schedule_state_storage(p_org_id, p_state);

  IF NOT EXISTS (
    SELECT 1
    FROM public.employees e
    WHERE e.id = p_emp_id
      AND e.org_id = p_org_id
      AND e.archived_at IS NULL
      AND public.employee_schedulable_on(e.id, p_start_date)
  ) THEN
    RAISE EXCEPTION 'Employee not found, archived, or inactive';
  END IF;

  INSERT INTO public.shift_series (
    id,
    emp_id,
    org_id,
    state,
    frequency,
    days_of_week,
    start_date,
    end_date,
    max_occurrences
  ) VALUES (
    v_series_id,
    p_emp_id,
    p_org_id,
    jsonb_set(p_state, '{seriesId}', to_jsonb(v_series_id::TEXT), TRUE),
    p_frequency,
    p_days_of_week,
    p_start_date,
    p_end_date,
    p_max_occurrences
  );

  FOREACH v_current_date IN ARRAY public.shift_series_dates(
    p_frequency, p_days_of_week, p_start_date, p_end_date, p_max_occurrences
  ) LOOP
    -- Nobody is scheduled while they're away, or past their last day.
    CONTINUE WHEN NOT public.employee_schedulable_on(p_emp_id, v_current_date);

    SELECT c.id, c.version
    INTO v_existing_cell_id, v_existing_version
    FROM public.schedule_cells c
    WHERE c.org_id = p_org_id
      AND c.emp_id = p_emp_id
      AND c.date = v_current_date
    FOR UPDATE;

    IF NOT FOUND THEN
      v_existing_cell_id := NULL;
      v_existing_version := 0;
    END IF;

    -- What an editor sees in the cell: its draft, else its published state.
    v_existing_kind := NULL;
    IF p_keep_existing
      AND v_existing_cell_id IS NOT NULL
      AND v_current_date IS DISTINCT FROM p_origin_date THEN
      SELECT snapshot.state_kind
      INTO v_existing_kind
      FROM public.schedule_cell_snapshots snapshot
      WHERE snapshot.cell_id = v_existing_cell_id
      ORDER BY (snapshot.snapshot_kind = 'draft') DESC
      LIMIT 1;
    END IF;

    IF v_existing_kind IS NULL OR v_existing_kind = 'deleted' THEN
      PERFORM public.write_schedule_cell_snapshot_internal(
        p_org_id,
        p_emp_id,
        v_current_date,
        'draft',
        v_state.state_kind,
        v_state.shift_ids,
        v_state.job_ids,
        v_state.absence_type_id,
        NULLIF(p_state->>'customStartTime', ''),
        NULLIF(p_state->>'customEndTime', ''),
        v_series_id,
        FALSE,
        v_state.focus_area_id,
        v_existing_version,
        auth.uid(),
        v_state.is_mentored_flags
      );
    END IF;
  END LOOP;

  RETURN v_series_id;
END;
$$;
;

-- Days that have passed keep what they hold, published or not.
CREATE OR REPLACE FUNCTION public.reschedule_shift_series(p_series_id uuid, p_org_id uuid, p_frequency shift_series_frequency, p_days_of_week smallint[] DEFAULT NULL::smallint[], p_start_date date DEFAULT NULL::date, p_end_date date DEFAULT NULL::date, p_max_occurrences integer DEFAULT NULL::integer, p_keep_existing boolean DEFAULT false, p_reset_occurrences boolean DEFAULT false)
 RETURNS TABLE(removed_emp_id uuid, removed_date date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
  v_series public.shift_series%ROWTYPE;
  v_state RECORD;
  v_dates DATE[] := '{}'::DATE[];
  v_today DATE := public.org_today(p_org_id);
  v_date DATE;
  v_cell RECORD;
  v_cell_found BOOLEAN;
  v_has_published BOOLEAN;
  v_existing_kind TEXT;
BEGIN
  IF NOT public.check_admin_permission_for_org('canManageShiftSeries', p_org_id) THEN
    RAISE EXCEPTION 'Unauthorized: missing canManageShiftSeries permission';
  END IF;

  IF NOT public.is_authorized_org(p_org_id) THEN
    RAISE EXCEPTION 'Unauthorized: org mismatch';
  END IF;

  IF p_start_date IS NULL THEN
    RAISE EXCEPTION 'Series start date is required';
  END IF;

  IF p_end_date < p_start_date THEN
    RAISE EXCEPTION 'Series end date must be on or after start date';
  END IF;

  IF p_max_occurrences <= 0 THEN
    RAISE EXCEPTION 'Series max occurrences must be positive';
  END IF;

  SELECT *
  INTO v_series
  FROM public.shift_series s
  WHERE s.id = p_series_id
    AND s.org_id = p_org_id
    AND s.archived_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Series not found';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.employees e
    WHERE e.id = v_series.emp_id
      AND e.org_id = p_org_id
      AND e.archived_at IS NULL
      -- Days they are away are skipped below, today included.
      AND e.status <> 'removed'
  ) THEN
    RAISE EXCEPTION 'Employee not found, archived, or inactive';
  END IF;

  SELECT *
  INTO v_state
  FROM public.resolve_schedule_state_storage(p_org_id, v_series.state);

  v_dates := public.shift_series_dates(
    p_frequency, p_days_of_week, p_start_date, p_end_date, p_max_occurrences
  );

  IF COALESCE(array_length(v_dates, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Series pattern has no dates';
  END IF;

  FOR v_cell IN
    SELECT c.id, c.emp_id, c.date, c.version
    FROM public.schedule_cells c
    WHERE c.org_id = p_org_id
      AND c.series_id = p_series_id
      AND c.date >= v_today
      AND NOT (c.date = ANY(v_dates))
    ORDER BY c.date
    FOR UPDATE
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM public.schedule_cell_snapshots snapshot
      WHERE snapshot.cell_id = v_cell.id
        AND snapshot.snapshot_kind = 'published'
    )
    INTO v_has_published;

    IF v_has_published THEN
      PERFORM public.write_schedule_cell_snapshot_internal(
        p_org_id,
        v_cell.emp_id,
        v_cell.date,
        'draft',
        'deleted',
        '{}'::BIGINT[],
        '{}'::BIGINT[],
        NULL,
        NULL,
        NULL,
        NULL,
        FALSE,
        NULL,
        v_cell.version,
        auth.uid()
      );
    ELSE
      DELETE FROM public.schedule_cells
      WHERE id = v_cell.id;
    END IF;

    removed_emp_id := v_cell.emp_id;
    removed_date := v_cell.date;
    RETURN NEXT;
  END LOOP;

  UPDATE public.schedule_cells c
  SET series_id = NULL
  WHERE c.org_id = p_org_id
    AND c.series_id = p_series_id
    AND c.date >= v_today
    AND NOT (c.date = ANY(v_dates));

  FOREACH v_date IN ARRAY v_dates LOOP
    -- Days that have passed stay as they are, and nobody is scheduled while
    -- they're away.
    CONTINUE WHEN v_date < v_today
      OR NOT public.employee_schedulable_on(v_series.emp_id, v_date);

    SELECT c.id, c.version, c.series_id, c.focus_area_id, c.from_recurring
    INTO v_cell
    FROM public.schedule_cells c
    WHERE c.org_id = p_org_id
      AND c.emp_id = v_series.emp_id
      AND c.date = v_date
    FOR UPDATE;
    v_cell_found := FOUND;

    IF v_cell_found AND v_cell.series_id IS NOT DISTINCT FROM p_series_id THEN
      IF p_reset_occurrences AND NOT EXISTS (
        SELECT 1
        FROM public.schedule_cell_snapshots draft
        WHERE draft.cell_id = v_cell.id
          AND draft.snapshot_kind = 'draft'
          AND draft.state_kind = 'deleted'
      ) THEN
        PERFORM public.write_schedule_cell_snapshot_internal(
          p_org_id,
          v_series.emp_id,
          v_date,
          'draft',
          v_state.state_kind,
          v_state.shift_ids,
          v_state.job_ids,
          v_state.absence_type_id,
          NULLIF(v_series.state->>'customStartTime', ''),
          NULLIF(v_series.state->>'customEndTime', ''),
          p_series_id,
          COALESCE(v_cell.from_recurring, FALSE),
          COALESCE(v_state.focus_area_id, v_cell.focus_area_id),
          v_cell.version,
          auth.uid(),
          v_state.is_mentored_flags
        );
      END IF;
      CONTINUE;
    END IF;

    -- What an editor sees in the cell: its draft, else its published state.
    v_existing_kind := NULL;
    IF p_keep_existing AND v_cell_found THEN
      SELECT snapshot.state_kind
      INTO v_existing_kind
      FROM public.schedule_cell_snapshots snapshot
      WHERE snapshot.cell_id = v_cell.id
      ORDER BY (snapshot.snapshot_kind = 'draft') DESC
      LIMIT 1;
    END IF;

    IF v_existing_kind IS NULL OR v_existing_kind = 'deleted' THEN
      PERFORM public.write_schedule_cell_snapshot_internal(
        p_org_id,
        v_series.emp_id,
        v_date,
        'draft',
        v_state.state_kind,
        v_state.shift_ids,
        v_state.job_ids,
        v_state.absence_type_id,
        NULLIF(v_series.state->>'customStartTime', ''),
        NULLIF(v_series.state->>'customEndTime', ''),
        p_series_id,
        FALSE,
        v_state.focus_area_id,
        CASE WHEN v_cell_found THEN v_cell.version ELSE 0 END,
        auth.uid(),
        v_state.is_mentored_flags
      );
    END IF;
  END LOOP;

  UPDATE public.shift_series
  SET frequency = p_frequency,
      days_of_week = p_days_of_week,
      start_date = p_start_date,
      end_date = p_end_date,
      max_occurrences = p_max_occurrences,
      updated_by = auth.uid(),
      updated_at = NOW()
  WHERE org_id = p_org_id
    AND id = p_series_id;
END;
$$;
;

-- Whether someone's published shifts the day before or after overlap work on
-- p_date: a night shift ends the next morning. The shift they give away in the
-- same swap doesn't count.
CREATE OR REPLACE FUNCTION public.works_overlapping_adjacent_day(
  p_org_id UUID,
  p_emp_id UUID,
  p_date DATE,
  p_shift_ids BIGINT[],
  p_job_ids BIGINT[],
  p_custom_start TEXT,
  p_custom_end TEXT,
  p_leaving_date DATE DEFAULT NULL,
  p_leaving_shift_ids BIGINT[] DEFAULT '{}',
  p_leaving_job_ids BIGINT[] DEFAULT '{}'
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH incoming AS (
    SELECT p_date + r.start_time AS starts,
      p_date + r.end_time
        + CASE WHEN r.end_time <= r.start_time THEN INTERVAL '1 day' ELSE INTERVAL '0' END AS ends
    FROM public.resolve_work_assignment_time_ranges(
      COALESCE(p_shift_ids, '{}'), COALESCE(p_job_ids, '{}'), p_custom_start, p_custom_end
    ) AS r
  ),
  held AS (
    SELECT day.date + r.start_time AS starts,
      day.date + r.end_time
        + CASE WHEN r.end_time <= r.start_time THEN INTERVAL '1 day' ELSE INTERVAL '0' END AS ends
    FROM (VALUES (p_date - 1), (p_date + 1)) AS day(date)
    CROSS JOIN LATERAL public.get_schedule_cell_snapshot_payload(
      p_org_id, p_emp_id, day.date, 'published'
    ) AS cell
    CROSS JOIN LATERAL public.resolve_work_assignment_time_ranges(
      cell.shift_ids, cell.job_ids, cell.custom_start_time, cell.custom_end_time
    ) AS r
    WHERE cell.state_kind = 'worked'
      AND NOT (
        day.date IS NOT DISTINCT FROM p_leaving_date
        AND EXISTS (
          SELECT 1
          FROM unnest(
            COALESCE(p_leaving_shift_ids, '{}'), COALESCE(p_leaving_job_ids, '{}')
          ) AS leaving(shift_id, job_id)
          WHERE leaving.shift_id IS NOT DISTINCT FROM cell.shift_ids[r.segment_position]
            AND leaving.job_id = cell.job_ids[r.segment_position]
        )
      )
  )
  SELECT EXISTS (
    SELECT 1 FROM incoming JOIN held
      ON incoming.starts < held.ends AND held.starts < incoming.ends
  );
$$;

REVOKE ALL ON FUNCTION public.works_overlapping_adjacent_day(
  UUID, UUID, DATE, BIGINT[], BIGINT[], TEXT, TEXT, DATE, BIGINT[], BIGINT[]
) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.swap_request_conflict(p_org_id uuid, p_requester_emp_id uuid, p_requester_shift_date date, p_requester_state jsonb, p_target_emp_id uuid, p_target_shift_date date, p_target_state jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path = public
AS $$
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
$$;
;

CREATE OR REPLACE FUNCTION public.close_shift_requests_on_suspension()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
BEGIN
  IF OLD.suspended_at IS NULL AND NEW.suspended_at IS NOT NULL THEN
    UPDATE public.shift_requests
    SET status = 'open',
        target_emp_id = NULL,
        target_shift_date = NULL,
        updated_at = now()
    WHERE org_id = NEW.org_id
      AND type = 'pickup'
      AND status = 'pending_approval'
      AND target_emp_id = NEW.id
      AND requester_emp_id <> NEW.id
      AND absence_type_id IS NULL;

    UPDATE public.shift_requests
    SET status = 'expired', resolved_at = now(), updated_at = now()
    WHERE org_id = NEW.org_id
      -- The open shift their approved call-off left is nobody's own request.
      AND (target_emp_id = NEW.id
        OR (requester_emp_id = NEW.id AND parent_request_id IS NULL))
      AND status IN ('open', 'pending_approval');
  END IF;
  RETURN NEW;
END;
$$;
;

CREATE OR REPLACE FUNCTION public.expire_shift_requests_on_employee_archive()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
BEGIN
  IF OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL THEN
    -- A claim is a pickup with a target and no absence type (088); one offered
    -- to a named teammate carries one, and expires below.
    UPDATE public.shift_requests
    SET status = 'open',
        target_emp_id = NULL,
        target_shift_date = NULL,
        updated_at = now()
    WHERE org_id = NEW.org_id
      AND type = 'pickup'
      AND status = 'pending_approval'
      AND target_emp_id = NEW.id
      AND requester_emp_id <> NEW.id
      AND absence_type_id IS NULL;

    UPDATE public.shift_requests
    SET status = 'expired', resolved_at = now(), updated_at = now()
    -- The open shift their approved call-off left is nobody's own request.
    WHERE (target_emp_id = OLD.id
        OR (requester_emp_id = OLD.id AND parent_request_id IS NULL))
      AND status IN ('open', 'pending_approval');
  END IF;
  RETURN NEW;
END;
$$;
;

-- One row per day would stop at the 1,000 the API returns, and asking for a
-- second page would import again, so the outcomes come back as one value.
CREATE OR REPLACE FUNCTION public.import_previous_schedule_outcomes(
  p_org_id UUID,
  p_source_start DATE,
  p_source_end DATE,
  p_target_start DATE,
  p_target_end DATE,
  p_dry_run BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = public
SET statement_timeout = '55s'
AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(result)), '[]'::JSONB)
  FROM public.import_previous_schedule(
    p_org_id, p_source_start, p_source_end, p_target_start, p_target_end, p_dry_run
  ) AS result;
$$;

REVOKE ALL ON FUNCTION public.import_previous_schedule_outcomes(
  UUID, DATE, DATE, DATE, DATE, BOOLEAN
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_previous_schedule_outcomes(
  UUID, DATE, DATE, DATE, DATE, BOOLEAN
) TO authenticated, service_role;

-- A live message only says "something here changed", so one per transaction
-- says as much as the hundreds a publish used to send.
CREATE OR REPLACE FUNCTION public.broadcast_once(
  p_payload JSONB,
  p_event TEXT,
  p_topic TEXT,
  p_private BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sent TEXT := COALESCE(current_setting('dubgrid.broadcasts_sent', TRUE), '');
  v_key TEXT := md5(p_topic || ' ' || p_payload::TEXT);
BEGIN
  IF position(v_key IN v_sent) > 0 THEN
    RETURN;
  END IF;
  PERFORM realtime.send(p_payload, p_event, p_topic, p_private);
  PERFORM set_config('dubgrid.broadcasts_sent', v_sent || v_key || ' ', TRUE);
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_once(JSONB, TEXT, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;

-- The functions below are long and each changes in one place, so that place is
-- replaced where it stands. One that isn't the version expected stops here.
CREATE FUNCTION pg_temp.patch_function(
  p_function REGPROCEDURE, p_old TEXT, p_new TEXT, p_times INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_definition TEXT := pg_get_functiondef(p_function);
BEGIN
  IF array_length(string_to_array(v_definition, p_old), 1) IS DISTINCT FROM p_times + 1 THEN
    RAISE EXCEPTION '% is not the version this migration changes', p_function;
  END IF;
  EXECUTE replace(v_definition, p_old, p_new);
END;
$$;

SELECT pg_temp.patch_function(
  'public.broadcast_table_change()',
  'PERFORM realtime.send(',
  'PERFORM public.broadcast_once(',
  3
);

-- Publish history says which days are published, so frequent small publishes
-- must not push out a period still in use: only publishes whose period ended
-- over two years ago go, and never the newest 100.
SELECT pg_temp.patch_function(
  p.oid::REGPROCEDURE,
  'DELETE FROM public.publish_history
  WHERE org_id = p_org_id
',
  'DELETE FROM public.publish_history
  WHERE org_id = p_org_id
    AND end_date < CURRENT_DATE - 730
',
  1
)
FROM pg_proc p
WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = 'publish_schedule_unguarded';

SELECT pg_temp.patch_function(
  p.oid::REGPROCEDURE,
  'DELETE FROM public.publish_history
    WHERE org_id = v_org_id
',
  'DELETE FROM public.publish_history
    WHERE org_id = v_org_id
      AND end_date < CURRENT_DATE - 730
',
  1
)
FROM pg_proc p
WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = 'clear_schedule_for_departed_employee';

SELECT pg_temp.patch_function(
  p.oid::REGPROCEDURE,
  'AND (requester_emp_id = p_emp_id OR target_emp_id = p_emp_id)',
  'AND (target_emp_id = p_emp_id
      OR (requester_emp_id = p_emp_id AND parent_request_id IS NULL))',
  1
)
FROM pg_proc p
WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = 'clear_schedule_for_departed_employee';

-- -1 means the day was empty when it was filled. A new cell starts at version
-- 0, so no other number can say so.
SELECT pg_temp.patch_function(
  p.oid::REGPROCEDURE,
  '  IF FOUND THEN
    IF p_expected_version IS NOT NULL AND',
  '  IF FOUND THEN
    IF p_expected_version = -1 THEN
      IF EXISTS (
        SELECT 1
        FROM public.schedule_cell_snapshots s
        WHERE s.cell_id = v_cell.id
          AND (s.state_kind <> ''deleted'' OR s.snapshot_kind = ''published'')
      ) THEN
        RAISE EXCEPTION ''Optimistic lock failed: expected an empty day, found version %'',
          v_cell.version;
      END IF;
    ELSIF p_expected_version IS NOT NULL AND',
  1
)
FROM pg_proc p
WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = 'write_schedule_cell_snapshot_any_kind';

SELECT pg_temp.patch_function(
  p.oid::REGPROCEDURE,
  'p_expected_version <> 0 THEN',
  'p_expected_version NOT IN (0, -1) THEN',
  1
)
FROM pg_proc p
WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = 'write_schedule_cell_snapshot_any_kind';

-- Taking a shift checks the nights either side of it, as it checks the day.
SELECT pg_temp.patch_function(
  p.oid::REGPROCEDURE,
  '  v_absence_conflict := public.rest_of_day_absence_conflict(',
  '  IF public.works_overlapping_adjacent_day(
    v_request.org_id,
    p_claimer_emp_id,
    v_request.requester_shift_date,
    v_request_state.shift_ids,
    v_request_state.job_ids,
    v_request_custom_start,
    v_request_custom_end
  ) THEN
    RAISE EXCEPTION ''You have a shift with overlapping times the day before or after'';
  END IF;

  v_absence_conflict := public.rest_of_day_absence_conflict(',
  1
)
FROM pg_proc p
WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = 'claim_shift_request_unguarded';

SELECT pg_temp.patch_function(
  p.oid::REGPROCEDURE,
  '  v_absence_conflict := public.rest_of_day_absence_conflict(',
  '  IF public.works_overlapping_adjacent_day(
    p_org_id,
    p_emp_id,
    p_shift_date,
    p_shift_ids,
    p_job_ids,
    p_custom_start_time,
    p_custom_end_time
  ) THEN
    RAISE EXCEPTION ''You have a shift with overlapping times the day before or after'';
  END IF;

  v_absence_conflict := public.rest_of_day_absence_conflict(',
  1
)
FROM pg_proc p
WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = 'volunteer_for_open_shift_unguarded';

-- Approving checks again, since the schedule may have moved while it waited.
-- A swap is checked in swap_request_conflict above.
SELECT pg_temp.patch_function(
  'public.resolve_shift_request_unchecked(uuid,boolean,text,uuid)',
  format('      v_absence_conflict := public.rest_of_day_absence_conflict(
        v_request.org_id,
        v_request.%1$s,
        v_request.requester_shift_date,
        v_requester_state.shift_ids,
        v_requester_state.job_ids,
        v_requester_custom_start,
        v_requester_custom_end
      );
      IF v_absence_conflict IS NOT NULL THEN
        RAISE EXCEPTION ''%2$s is absent', side.person, side.label),
  format('      IF public.works_overlapping_adjacent_day(
        v_request.org_id,
        v_request.%1$s,
        v_request.requester_shift_date,
        v_requester_state.shift_ids,
        v_requester_state.job_ids,
        v_requester_custom_start,
        v_requester_custom_end
      ) THEN
        RAISE EXCEPTION ''%2$s has an overlapping shift the day before or after. Cannot approve.'';
      END IF;

      v_absence_conflict := public.rest_of_day_absence_conflict(
        v_request.org_id,
        v_request.%1$s,
        v_request.requester_shift_date,
        v_requester_state.shift_ids,
        v_requester_state.job_ids,
        v_requester_custom_start,
        v_requester_custom_end
      );
      IF v_absence_conflict IS NOT NULL THEN
        RAISE EXCEPTION ''%2$s is absent', side.person, side.label),
  1
)
FROM (VALUES
  ('requester_emp_id', 'The volunteer'),
  ('target_emp_id', 'The target employee')
) AS side(person, label);

-- Someone reads their own requests, the open shifts anyone can take, and every
-- request only if they decide them. The apps read requests through the server.
DROP POLICY shift_requests_select ON public.shift_requests;
CREATE POLICY shift_requests_select ON public.shift_requests
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_gridmaster())
    OR (
      org_id = (SELECT public.caller_org_id())
      AND (
        (SELECT public.check_admin_permission('canApproveShiftRequests'))
        OR (type = 'pickup' AND status = 'open' AND target_emp_id IS NULL)
        OR EXISTS (
          SELECT 1
          FROM public.employees own
          WHERE own.org_id = shift_requests.org_id
            AND own.user_id = (SELECT auth.uid())
            AND own.id IN (shift_requests.requester_emp_id, shift_requests.target_emp_id)
        )
      )
    )
  );

REVOKE SELECT (admin_note, admin_user_id) ON public.shift_requests FROM authenticated;
