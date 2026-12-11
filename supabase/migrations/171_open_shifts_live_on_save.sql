-- 171: Adding an open shift takes effect at once (owner, 2026-12-10).
--
-- Adding one went into the draft and waited for a publish (161). Removing one
-- already takes effect at once (170), so adding now does too: both change the
-- count staff see.
--
-- A need is a head count, and a scheduler's draft can put more people on a
-- shift than staff can see yet. Counting those people into what staff see
-- would show staff more open shifts than were added. So the published count
-- comes from the published schedule, and `draft_needed` now holds only what
-- it becomes once the day's drafts publish, where the two differ.

SET lock_timeout = '5s';

-- Open shifts already waiting in a draft go live; ones for past days, which
-- can't be covered any more, go. A drafted removal down to nothing goes too.
DELETE FROM public.day_staffing_needs
WHERE (draft_needed = 0 AND date >= public.org_today(org_id))
   OR (needed IS NULL AND date < public.org_today(org_id));

UPDATE public.day_staffing_needs
SET needed = CASE WHEN date < public.org_today(org_id) THEN needed ELSE draft_needed END,
    draft_needed = NULL,
    updated_at = now()
WHERE draft_needed IS NOT NULL;

-- Adds p_count open shifts. p_base is the head count the caller sees for the
-- day, drafts included (scheduled now, or more if a requirement asks for
-- more); p_published_base is the same for what staff see. Returns the count
-- the caller sees. Web code from before this migration sends no
-- p_published_base.
DROP FUNCTION IF EXISTS public.add_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.add_open_shifts(
  p_org_id UUID,
  p_focus_area_id BIGINT,
  p_date DATE,
  p_shift_id BIGINT,
  p_job_id BIGINT,
  p_base INTEGER,
  p_count INTEGER,
  p_published_base INTEGER DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_base INTEGER := LEAST(GREATEST(COALESCE(p_base, 0), 0), 190);
  v_published INTEGER := LEAST(GREATEST(COALESCE(p_published_base, p_base, 0), 0), 190);
  v_need public.day_staffing_needs%ROWTYPE;
  v_draft INTEGER;
BEGIN
  IF p_count IS NULL OR p_count < 1 OR p_count > 10 THEN
    RAISE EXCEPTION 'Add between 1 and 10 open shifts' USING ERRCODE = '22023';
  END IF;
  PERFORM public.refuse_staffing_need_write(p_org_id, p_focus_area_id, p_date, p_shift_id, p_job_id);

  -- The stored count, when larger, is another editor's addition the caller
  -- hasn't seen: both count.
  INSERT INTO public.day_staffing_needs AS need (
    org_id, focus_area_id, shift_id, job_id, date, needed, created_by, updated_by
  )
  VALUES (
    p_org_id, p_focus_area_id, p_shift_id, p_job_id, p_date,
    v_published + p_count, auth.uid(), auth.uid()
  )
  ON CONFLICT (org_id, focus_area_id, shift_id, job_id, date) DO UPDATE
  SET needed = LEAST(GREATEST(COALESCE(need.needed, 0), v_published), 190) + p_count,
      updated_by = auth.uid(),
      updated_at = now()
  RETURNING * INTO v_need;

  v_draft := LEAST(GREATEST(v_need.needed + v_base - v_published, 0), 200);
  IF v_need.draft_needed IS DISTINCT FROM NULLIF(v_draft, v_need.needed) THEN
    UPDATE public.day_staffing_needs
    SET draft_needed = NULLIF(v_draft, v_need.needed)
    WHERE id = v_need.id;
  END IF;

  RETURN v_draft;
END;
$$;

REVOKE ALL ON FUNCTION public.add_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER, INTEGER, INTEGER)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER, INTEGER, INTEGER)
  TO authenticated;

-- 170's removal, lowering what staff see and what the drafts make it together.
CREATE OR REPLACE FUNCTION public.remove_added_open_shifts(
  p_org_id UUID,
  p_focus_area_id BIGINT,
  p_date DATE,
  p_shift_id BIGINT,
  p_job_id BIGINT,
  p_count INTEGER DEFAULT 1
)
RETURNS INTEGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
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
  v_draft := GREATEST(COALESCE(v_need.draft_needed, v_need.needed) - p_count, 0);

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
$$;

REVOKE ALL ON FUNCTION public.remove_added_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_added_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER)
  TO authenticated;

-- 161's read. The draft count stands only beside a draft that day: with none
-- left, nothing would publish it, and editors see what staff see.
CREATE OR REPLACE FUNCTION public.day_staffing_needs_in_range(
  p_org_id UUID,
  p_start_date DATE,
  p_end_date DATE
)
RETURNS TABLE (
  focus_area_id BIGINT,
  shift_id BIGINT,
  job_id BIGINT,
  date DATE,
  needed INTEGER,
  draft_needed INTEGER
)
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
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
         CASE WHEN v_editor AND need.draft_needed IS NOT NULL AND EXISTS (
           SELECT 1
           FROM public.schedule_cells AS cell
           JOIN public.schedule_cell_snapshots AS draft
             ON draft.cell_id = cell.id AND draft.org_id = cell.org_id
            AND draft.snapshot_kind = 'draft'
           WHERE cell.org_id = need.org_id AND cell.date = need.date
         ) THEN need.draft_needed END
  FROM public.day_staffing_needs AS need
  WHERE need.org_id = p_org_id
    AND need.date BETWEEN p_start_date AND p_end_date
    AND need.needed IS NOT NULL
  ORDER BY need.date, need.focus_area_id, need.shift_id, need.job_id;
END;
$$;

REVOKE ALL ON FUNCTION public.day_staffing_needs_in_range(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.day_staffing_needs_in_range(UUID, DATE, DATE)
  TO authenticated, service_role;

-- 161's broadcast: every change is now one staff see, so it goes to everyone
-- in the organization rather than to editors alone.
CREATE OR REPLACE FUNCTION public.broadcast_day_staffing_needs_change()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_orgs JSONB;
  v_org TEXT;
  v_message JSONB := jsonb_build_object('table', TG_TABLE_NAME, 'op', TG_OP);
BEGIN
  EXECUTE CASE TG_OP
    WHEN 'DELETE' THEN 'SELECT jsonb_agg(DISTINCT o.org_id) FROM old_rows o'
    ELSE 'SELECT jsonb_agg(DISTINCT n.org_id) FROM new_rows n'
  END INTO v_orgs;

  IF v_orgs IS NULL THEN
    RETURN NULL;
  END IF;

  FOR v_org IN SELECT jsonb_array_elements_text(v_orgs) LOOP
    PERFORM realtime.send(
      v_message || jsonb_build_object('scope', 'org'), 'change', 'org:' || v_org, TRUE
    );
  END LOOP;

  PERFORM realtime.send(
    v_message || jsonb_build_object('scope', 'platform', 'org_ids', v_orgs, 'user_ids', '[]'::JSONB),
    'change',
    'platform',
    TRUE
  );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_day_staffing_needs_change() FROM PUBLIC, anon, authenticated;
