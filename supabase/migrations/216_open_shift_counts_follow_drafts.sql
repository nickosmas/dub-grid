-- 216: Open shift counts follow the drafts they came from.
--
-- An open shift added beside a draft stores a second count, `draft_needed`:
-- what the day needs once its drafts publish. It was worked out once, when the
-- open shift was added. Undoing one of those drafts left it as it was while
-- any other draft remained that day, so publishing could take the added open
-- shift away again. It now differs from what staff see by no more than the
-- day's drafts of that shift and job still account for, wherever it is read.
--
-- Also, a called-off job with no shift names no area, and such work counts in
-- every area the person works in. 214 credited it to their first area only, so
-- their other areas still offered the same place a second time.

SET lock_timeout = '5s';

-- What a stored need becomes once the day's drafts publish, or null when that
-- is what staff see already. Only people in the need's area working its shift and job
-- count toward it. Mentoring or an absence beside the shift changes that too.
CREATE FUNCTION public.staffing_need_after_drafts(p_need public.day_staffing_needs)
RETURNS INTEGER
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  WITH changed AS (
    SELECT
      EXISTS (SELECT 1 FROM unnest(after.work) AS w WHERE w <> ALL (before.work)) AS joins,
      EXISTS (SELECT 1 FROM unnest(before.work) AS w WHERE w <> ALL (after.work)) AS leaves
    FROM public.schedule_cells AS cell
    JOIN public.employees AS person
      ON person.id = cell.emp_id AND person.org_id = cell.org_id
     AND p_need.focus_area_id = ANY (person.focus_area_ids)
    JOIN public.schedule_cell_snapshots AS draft
      ON draft.cell_id = cell.id AND draft.org_id = cell.org_id
     AND draft.snapshot_kind = 'draft'
    LEFT JOIN public.schedule_cell_snapshots AS published
      ON published.cell_id = cell.id AND published.org_id = cell.org_id
     AND published.snapshot_kind = 'published'
    CROSS JOIN LATERAL (
      SELECT COALESCE(array_agg(concat_ws(':', segment.is_mentored,
        draft.absence_type_id)), '{}') AS work
      FROM public.schedule_cell_segments AS segment
      WHERE segment.snapshot_id = draft.id AND segment.org_id = draft.org_id
        AND segment.shift_id = p_need.shift_id AND segment.job_id = p_need.job_id
        AND draft.state_kind = 'worked'
    ) AS after
    CROSS JOIN LATERAL (
      SELECT COALESCE(array_agg(concat_ws(':', segment.is_mentored,
        published.absence_type_id)), '{}') AS work
      FROM public.schedule_cell_segments AS segment
      WHERE segment.snapshot_id = published.id AND segment.org_id = published.org_id
        AND segment.shift_id = p_need.shift_id AND segment.job_id = p_need.job_id
        AND published.state_kind = 'worked'
    ) AS before
    WHERE p_need.draft_needed IS NOT NULL
      AND cell.org_id = p_need.org_id AND cell.date = p_need.date
  )
  SELECT CASE WHEN p_need.draft_needed IS NOT NULL THEN NULLIF(
    COALESCE(p_need.needed, 0) + GREATEST(
      -count(*) FILTER (WHERE leaves),
      LEAST(count(*) FILTER (WHERE joins), p_need.draft_needed - COALESCE(p_need.needed, 0))
    ),
    COALESCE(p_need.needed, 0)
  )::INTEGER END
  FROM changed;
$$;
REVOKE ALL ON FUNCTION public.staffing_need_after_drafts(public.day_staffing_needs)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.day_staffing_needs_in_range(p_org_id uuid, p_start_date date, p_end_date date)
 RETURNS TABLE(focus_area_id bigint, shift_id bigint, job_id bigint, date date, needed integer, draft_needed integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_editor BOOLEAN;
BEGIN
  IF auth.uid() IS NOT NULL
    AND NOT public.is_gridmaster()
    AND NOT public.is_authorized_org(p_org_id)
  THEN
    RAISE EXCEPTION 'Unauthorized: sign in to this organization first' USING ERRCODE = '42501';
  END IF;
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date
    OR p_end_date - p_start_date > 400
  THEN
    RAISE EXCEPTION 'Ask for at most 400 days' USING ERRCODE = '22023';
  END IF;

  v_editor := auth.uid() IS NULL
    OR public.is_gridmaster()
    OR public.check_admin_permission_for_org('canEditShifts', p_org_id);

  RETURN QUERY
  SELECT need.focus_area_id, need.shift_id, need.job_id, need.date, need.needed,
         CASE WHEN v_editor THEN public.staffing_need_after_drafts(need) END
  FROM public.day_staffing_needs AS need
  WHERE need.org_id = p_org_id
    AND need.date BETWEEN p_start_date AND p_end_date
    AND need.needed IS NOT NULL
  ORDER BY need.date, need.focus_area_id, need.shift_id, need.job_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.remove_added_open_shifts(p_org_id uuid, p_focus_area_id bigint, p_date date, p_shift_id bigint, p_job_id bigint, p_count integer DEFAULT 1)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $function$
DECLARE
  v_need public.day_staffing_needs%ROWTYPE;
  v_published INTEGER;
  v_draft INTEGER;
BEGIN
  IF p_count IS NULL OR p_count < 1 OR p_count > 10 THEN
    RAISE EXCEPTION 'Remove between 1 and 10 open shifts' USING ERRCODE = '22023';
  END IF;
  PERFORM public.refuse_staffing_need_write(p_org_id, p_focus_area_id, p_date, p_shift_id, p_job_id);

  SELECT * INTO v_need
  FROM public.day_staffing_needs
  WHERE org_id = p_org_id
    AND focus_area_id = p_focus_area_id
    AND shift_id = p_shift_id
    AND job_id = p_job_id
    AND date = p_date
  FOR UPDATE;

  IF NOT FOUND OR GREATEST(COALESCE(v_need.draft_needed, 0), COALESCE(v_need.needed, 0)) = 0 THEN
    RAISE EXCEPTION 'No added open shift to remove' USING ERRCODE = 'P0002';
  END IF;

  v_published := GREATEST(COALESCE(v_need.needed, 0) - p_count, 0);
  v_draft := GREATEST(COALESCE(public.staffing_need_after_drafts(v_need), v_need.needed) - p_count, 0);

  IF v_published = 0 AND v_draft = 0 THEN
    DELETE FROM public.day_staffing_needs WHERE id = v_need.id;
  ELSE
    UPDATE public.day_staffing_needs
    SET needed = v_published,
        draft_needed = NULLIF(v_draft, v_published),
        updated_by = auth.uid(),
        updated_at = now()
    WHERE id = v_need.id;
  END IF;

  RETURN v_draft;
END;
$function$;

CREATE OR REPLACE FUNCTION public.publish_schedule(p_org_id uuid, p_start_date date, p_end_date date, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
 SET statement_timeout TO '45s'
AS $function$
DECLARE
  v_today DATE;
BEGIN
  PERFORM public.refuse_gridmaster_outside_org(p_org_id);
  PERFORM public.refuse_caller_outside_org(p_org_id);

  v_today := public.org_today(p_org_id);
  IF p_end_date < v_today THEN
    RAISE EXCEPTION 'Days before today are corrected, not published';
  END IF;
  IF p_start_date < v_today THEN
    PERFORM public.discard_schedule_drafts(p_org_id, NULL, p_start_date, v_today - 1);
    p_start_date := v_today;
  END IF;

  UPDATE public.day_staffing_needs AS need
  SET draft_needed = public.staffing_need_after_drafts(need)
  WHERE need.org_id = p_org_id
    AND need.date BETWEEN p_start_date AND p_end_date
    AND need.needed IS NOT NULL
    AND need.draft_needed IS NOT NULL;

  RETURN public.publish_schedule_unguarded(p_org_id, p_start_date, p_end_date, p_actor_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.called_off_shifts_waiting(
  p_org_id UUID,
  p_focus_area_id BIGINT,
  p_shift_id BIGINT,
  p_job_id BIGINT,
  p_date DATE
)
RETURNS NUMERIC
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT COALESCE(sum(
    CASE WHEN COALESCE(segment.is_mentored, FALSE)
      THEN COALESCE(
        NULLIF(o.coverage_rule_config->>'mentoredCoverageCreditPercent', '')::NUMERIC / 100, 1)
      ELSE 1 END
  ), 0)
    FROM public.shift_requests AS request
    JOIN public.organizations AS o ON o.id = request.org_id
    CROSS JOIN LATERAL public.resolve_existing_schedule_state_storage(
      request.org_id, request.requester_state
    ) AS state
    CROSS JOIN LATERAL unnest(
      COALESCE(state.shift_ids, '{}'::BIGINT[]),
      COALESCE(state.job_ids, '{}'::BIGINT[]),
      COALESCE(state.is_mentored_flags, '{}'::BOOLEAN[])
    ) AS segment(shift_id, job_id, is_mentored)
   WHERE request.org_id = p_org_id
     AND request.requester_shift_date = p_date
     AND request.type = 'pickup'
     AND request.parent_request_id IS NOT NULL
     AND request.status IN ('open', 'pending_approval')
     -- Work with no shift names no area and counts in each of the person's.
     AND (state.focus_area_id = p_focus_area_id OR (
       state.focus_area_id IS NULL AND EXISTS (
         SELECT 1 FROM public.employees AS e
          WHERE e.id = request.requester_emp_id AND e.org_id = request.org_id
            AND p_focus_area_id = ANY (e.focus_area_ids)
       )
     ))
     AND segment.job_id = p_job_id
     AND segment.shift_id IS NOT DISTINCT FROM p_shift_id;
$$;
