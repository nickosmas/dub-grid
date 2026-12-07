-- 161: Added open shifts (item 64b, owner 2026-12-06).
--
-- A scheduler looking at a day in Day can say an area needs more people than
-- are scheduled: "2 more Day shifts as Supervisor in Assisted Living". That
-- raises the day's head count for the area, shift and job, so it shows as open
-- shifts wherever coverage gaps do, and each closes as anyone is scheduled
-- into it, by hand, by Auto-build or through an approved volunteer.
--
-- * day_staffing_needs holds the head count: `needed` is what staff see,
--   `draft_needed` what editors have changed it to. Added open shifts go into
--   the draft, publish with the period and are dropped by discard, like cells.
-- * A need is a head count for the day, not a delta: adding N sets the draft
--   to the larger of the stored count and the caller's base (who is scheduled
--   now, or the weekly requirement) plus N, so two editors adding at once
--   both count.
-- * Writes go through add_open_shifts and remove_added_open_shifts, reads
--   through day_staffing_needs_in_range, which gives staff only published
--   counts. The table itself is the service role's alone.
-- * Publishing counts each changed need in the publish's change count.
-- * No alert: open shifts from coverage gaps never sent one either.

SET lock_timeout = '5s';

CREATE TABLE public.day_staffing_needs (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id        UUID NOT NULL REFERENCES public.organizations (id) ON DELETE CASCADE,
  focus_area_id BIGINT NOT NULL,
  shift_id      BIGINT NOT NULL,
  job_id        BIGINT NOT NULL,
  date          DATE NOT NULL,
  needed        INTEGER,
  draft_needed  INTEGER,
  created_by    UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  updated_by    UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT day_staffing_needs_focus_area_id_fkey FOREIGN KEY (org_id, focus_area_id)
    REFERENCES public.focus_areas (org_id, id) ON DELETE CASCADE,
  CONSTRAINT day_staffing_needs_shift_id_fkey FOREIGN KEY (org_id, shift_id)
    REFERENCES public.shift_categories (org_id, id) ON DELETE CASCADE,
  CONSTRAINT day_staffing_needs_job_id_fkey FOREIGN KEY (org_id, job_id)
    REFERENCES public.jobs (org_id, id) ON DELETE CASCADE,
  CONSTRAINT day_staffing_needs_one_per_day
    UNIQUE (org_id, focus_area_id, shift_id, job_id, date),
  CONSTRAINT day_staffing_needs_needed_check
    CHECK (needed IS NULL OR needed BETWEEN 0 AND 200),
  CONSTRAINT day_staffing_needs_draft_needed_check
    CHECK (draft_needed IS NULL OR draft_needed BETWEEN 0 AND 200),
  CONSTRAINT day_staffing_needs_has_a_count
    CHECK (needed IS NOT NULL OR draft_needed IS NOT NULL)
);

CREATE INDEX idx_day_staffing_needs_org_date ON public.day_staffing_needs (org_id, date);

ALTER TABLE public.day_staffing_needs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.day_staffing_needs FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.day_staffing_needs TO service_role;

-- Who may add or remove: anyone who may edit shifts in the organization, a
-- Gridmaster only while impersonating it.
CREATE OR REPLACE FUNCTION public.refuse_staffing_need_write(
  p_org_id UUID,
  p_focus_area_id BIGINT,
  p_date DATE,
  p_shift_id BIGINT,
  p_job_id BIGINT
)
RETURNS VOID
LANGUAGE PLPGSQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.refuse_gridmaster_outside_org(p_org_id);
  PERFORM public.refuse_caller_outside_org(p_org_id);
  IF auth.uid() IS NULL
    OR NOT public.check_admin_permission_for_org('canEditShifts', p_org_id)
  THEN
    RAISE EXCEPTION 'Unauthorized: you do not have permission to edit shifts'
      USING ERRCODE = '42501';
  END IF;

  IF p_date IS NULL OR p_date < public.org_today(p_org_id) THEN
    RAISE EXCEPTION 'Open shifts are added from today on'
      USING ERRCODE = '22023';
  END IF;

  -- A timed, active shift in the area with an active job that goes on it.
  IF NOT EXISTS (
    SELECT 1
    FROM public.focus_areas AS area
    JOIN public.shift_categories AS shift
      ON shift.org_id = area.org_id AND shift.id = p_shift_id
    JOIN public.jobs AS job
      ON job.org_id = area.org_id AND job.id = p_job_id
    WHERE area.org_id = p_org_id
      AND area.id = p_focus_area_id
      AND area.archived_at IS NULL
      AND shift.archived_at IS NULL
      AND shift.start_time IS NOT NULL
      AND shift.end_time IS NOT NULL
      AND (shift.focus_area_id IS NULL OR shift.focus_area_id = area.id)
      AND job.archived_at IS NULL
      AND job.assignment_mode <> 'shiftless'
      AND (cardinality(job.applicable_shift_ids) = 0 OR shift.id = ANY (job.applicable_shift_ids))
  ) THEN
    RAISE EXCEPTION 'That shift and job aren''t offered in this area'
      USING ERRCODE = '22023';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.refuse_staffing_need_write(UUID, BIGINT, DATE, BIGINT, BIGINT)
  FROM PUBLIC, anon, authenticated;

-- Adds p_count open shifts to the draft. p_base is the head count the caller
-- sees for the day (scheduled now, or more if a requirement asks for more);
-- the draft becomes the larger of that and the stored count, plus p_count.
-- Returns the new draft count.
CREATE OR REPLACE FUNCTION public.add_open_shifts(
  p_org_id UUID,
  p_focus_area_id BIGINT,
  p_date DATE,
  p_shift_id BIGINT,
  p_job_id BIGINT,
  p_base INTEGER,
  p_count INTEGER
)
RETURNS INTEGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_base INTEGER := GREATEST(COALESCE(p_base, 0), 0);
  v_draft INTEGER;
BEGIN
  IF p_count IS NULL OR p_count < 1 OR p_count > 10 THEN
    RAISE EXCEPTION 'Add between 1 and 10 open shifts' USING ERRCODE = '22023';
  END IF;
  PERFORM public.refuse_staffing_need_write(p_org_id, p_focus_area_id, p_date, p_shift_id, p_job_id);

  INSERT INTO public.day_staffing_needs AS need (
    org_id, focus_area_id, shift_id, job_id, date, needed, draft_needed, created_by, updated_by
  )
  VALUES (
    p_org_id, p_focus_area_id, p_shift_id, p_job_id, p_date, NULL,
    LEAST(v_base, 190) + p_count, auth.uid(), auth.uid()
  )
  ON CONFLICT (org_id, focus_area_id, shift_id, job_id, date) DO UPDATE
  SET draft_needed = LEAST(
        GREATEST(COALESCE(need.draft_needed, need.needed, 0), v_base),
        190
      ) + p_count,
      updated_by = auth.uid(),
      updated_at = now()
  RETURNING need.draft_needed INTO v_draft;

  RETURN v_draft;
END;
$$;

REVOKE ALL ON FUNCTION public.add_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER, INTEGER)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER, INTEGER)
  TO authenticated;

-- Takes p_count added open shifts back out of the draft. A need nobody has
-- published goes when it reaches nothing. Returns the new draft count.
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

  IF NOT FOUND OR COALESCE(v_need.draft_needed, v_need.needed, 0) = 0 THEN
    RAISE EXCEPTION 'No added open shift to remove' USING ERRCODE = 'P0002';
  END IF;

  v_draft := GREATEST(COALESCE(v_need.draft_needed, v_need.needed) - p_count, 0);

  IF v_draft = 0 AND v_need.needed IS NULL THEN
    DELETE FROM public.day_staffing_needs WHERE id = v_need.id;
  ELSE
    UPDATE public.day_staffing_needs
    SET draft_needed = v_draft, updated_by = auth.uid(), updated_at = now()
    WHERE id = v_need.id;
  END IF;

  RETURN v_draft;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_added_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_added_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER)
  TO authenticated;

-- The needs in a span. Editors (and the service role) also get the draft
-- count; everyone else sees only what was published, and nothing that wasn't.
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
         CASE WHEN v_editor THEN need.draft_needed END
  FROM public.day_staffing_needs AS need
  WHERE need.org_id = p_org_id
    AND need.date BETWEEN p_start_date AND p_end_date
    AND (need.needed IS NOT NULL OR v_editor)
  ORDER BY need.date, need.focus_area_id, need.shift_id, need.job_id;
END;
$$;

REVOKE ALL ON FUNCTION public.day_staffing_needs_in_range(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.day_staffing_needs_in_range(UUID, DATE, DATE)
  TO authenticated, service_role;

-- Realtime, as 140: one message per statement, no row data. A draft change
-- goes to the organization's editors; a publish, or a published need going
-- away, to everyone in it.
CREATE OR REPLACE FUNCTION public.broadcast_day_staffing_needs_change()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_keys JSONB;
  v_key JSONB;
  v_message JSONB := jsonb_build_object('table', TG_TABLE_NAME, 'op', TG_OP);
BEGIN
  -- A deleted need was a draft when nobody had published it; any other row is
  -- a draft while it holds a draft count.
  EXECUTE CASE TG_OP
    WHEN 'DELETE' THEN
      'SELECT jsonb_agg(DISTINCT jsonb_build_object(''org'', o.org_id, ''draft'', o.needed IS NULL))
         FROM old_rows o'
    ELSE
      'SELECT jsonb_agg(DISTINCT jsonb_build_object(
         ''org'', n.org_id, ''draft'', n.draft_needed IS NOT NULL OR n.needed IS NULL))
         FROM new_rows n'
  END INTO v_keys;

  IF v_keys IS NULL THEN
    RETURN NULL;
  END IF;

  FOR v_key IN SELECT k FROM jsonb_array_elements(v_keys) AS k LOOP
    PERFORM realtime.send(
      v_message || jsonb_build_object(
        'scope', CASE WHEN (v_key->>'draft')::BOOLEAN THEN 'drafts' ELSE 'org' END
      ),
      'change',
      'org:' || (v_key->>'org') || CASE WHEN (v_key->>'draft')::BOOLEAN THEN ':drafts' ELSE '' END,
      TRUE
    );
  END LOOP;

  PERFORM realtime.send(
    v_message || jsonb_build_object(
      'scope', 'platform',
      'org_ids', (SELECT jsonb_agg(DISTINCT k->>'org') FROM jsonb_array_elements(v_keys) AS k),
      'user_ids', '[]'::JSONB
    ),
    'change',
    'platform',
    TRUE
  );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_day_staffing_needs_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER broadcast_insert AFTER INSERT ON public.day_staffing_needs
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_day_staffing_needs_change();
CREATE TRIGGER broadcast_update AFTER UPDATE ON public.day_staffing_needs
  REFERENCING NEW TABLE AS new_rows OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_day_staffing_needs_change();
CREATE TRIGGER broadcast_delete AFTER DELETE ON public.day_staffing_needs
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_day_staffing_needs_change();

-- 160's publish, with added open shifts published and counted.
CREATE OR REPLACE FUNCTION public.publish_schedule_unguarded(p_org_id uuid, p_start_date date, p_end_date date, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $$
DECLARE
  v_changes JSONB[] := '{}'::JSONB[];
  v_change_count INTEGER := 0;
  v_history_id UUID;
  v_note_new INTEGER := 0;
  v_note_deleted INTEGER := 0;
  v_need_changes INTEGER := 0;
  v_actor_id UUID := COALESCE(auth.uid(), p_actor_id);
  v_is_gridmaster BOOLEAN := FALSE;
  v_org_role public.org_role := 'user'::public.org_role;
  r RECORD;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: missing actor identity';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = v_actor_id
      AND platform_role = 'gridmaster'
  )
  INTO v_is_gridmaster;

  SELECT COALESCE(
    (
      SELECT cm.org_role
      FROM public.organization_memberships cm
      WHERE cm.user_id = v_actor_id
        AND cm.org_id = p_org_id
        AND cm.archived_at IS NULL
      LIMIT 1
    ),
    'user'::public.org_role
  )
  INTO v_org_role;

  IF NOT (
    v_is_gridmaster
    OR v_org_role::TEXT IN ('super_admin', 'admin')
  ) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to publish schedule';
  END IF;

  -- Enforce canPublishSchedule for admins (super_admin and gridmaster bypass)
  IF v_org_role::TEXT = 'admin' AND NOT v_is_gridmaster THEN
    IF NOT COALESCE(
      (SELECT (cm.admin_permissions->>'canPublishSchedule')::BOOLEAN
       FROM public.organization_memberships cm
       WHERE cm.user_id = v_actor_id
         AND cm.org_id = p_org_id
         AND cm.archived_at IS NULL),
      FALSE
    ) THEN
      RAISE EXCEPTION 'Unauthorized: you do not have permission to publish the schedule';
    END IF;
  END IF;

  -- Advisory lock prevents concurrent publishes for same org
  PERFORM pg_advisory_xact_lock(hashtext('publish_schedule_' || p_org_id::TEXT));

  -- Capture draft changes from canonical schedule cells and promote them.
  FOR r IN
    SELECT
      c.id AS cell_id,
      c.emp_id,
      c.date,
      c.series_id,
      c.from_recurring,
      c.focus_area_id,
      c.updated_by,
      draft.state_kind AS draft_state_kind,
      draft.absence_type_id AS draft_absence_type_id,
      draft.custom_start_time AS draft_custom_start,
      draft.custom_end_time AS draft_custom_end,
      draft.shift_ids AS draft_shift_ids,
      draft.job_ids AS draft_job_ids,
      draft.is_mentored_flags AS draft_is_mentored_flags,
      draft.absence_start_time AS draft_absence_start,
      draft.absence_end_time AS draft_absence_end,
      published.state_kind AS published_state_kind,
      published.absence_type_id AS published_absence_type_id,
      published.custom_start_time AS published_custom_start,
      published.custom_end_time AS published_custom_end,
      published.shift_ids AS published_shift_ids,
      published.job_ids AS published_job_ids,
      published.is_mentored_flags AS published_is_mentored_flags,
      published.absence_start_time AS published_absence_start,
      published.absence_end_time AS published_absence_end
    FROM (
      SELECT c.*
      FROM public.schedule_cells c
      WHERE c.org_id = p_org_id
        AND c.date >= p_start_date
        AND c.date <= p_end_date
        AND EXISTS (
          SELECT 1 FROM public.schedule_cell_snapshots d
          WHERE d.cell_id = c.id AND d.org_id = c.org_id AND d.snapshot_kind = 'draft'
        )
      OFFSET 0
    ) c
    JOIN LATERAL public.get_schedule_cell_snapshot_payload(
      p_org_id,
      c.emp_id,
      c.date,
      'draft'
    ) AS draft ON TRUE
    LEFT JOIN LATERAL public.get_schedule_cell_snapshot_payload(
      p_org_id,
      c.emp_id,
      c.date,
      'published'
    ) AS published ON TRUE
    -- Same order discard_schedule_drafts takes its locks in. Without it the
    -- scan returned cells in date order while the discard locked them by id,
    -- so two overlapping ranges running at once took the same rows in
    -- opposite orders and Postgres killed one with a deadlock (reproduced on
    -- two connections, SQLSTATE 40P01). No data was ever lost; the caller
    -- just saw a 500 instead of waiting its turn.
    ORDER BY c.id
  LOOP
    -- A draft that matches its published snapshot (an edit that was undone
    -- before publishing) changes nothing: recording it made the history say
    -- "1 edited", tinted the cell in the change overlay with nothing to show,
    -- and told the employee their shift was changed. Drop the draft and move on.
    IF r.draft_state_kind <> 'deleted'
      AND r.published_state_kind IS NOT DISTINCT FROM r.draft_state_kind
      AND r.published_absence_type_id IS NOT DISTINCT FROM r.draft_absence_type_id
      AND r.published_custom_start IS NOT DISTINCT FROM r.draft_custom_start
      AND r.published_custom_end IS NOT DISTINCT FROM r.draft_custom_end
      AND r.published_absence_start IS NOT DISTINCT FROM r.draft_absence_start
      AND r.published_absence_end IS NOT DISTINCT FROM r.draft_absence_end
      AND COALESCE(r.published_shift_ids, '{}'::BIGINT[]) = COALESCE(r.draft_shift_ids, '{}'::BIGINT[])
      AND COALESCE(r.published_job_ids, '{}'::BIGINT[]) = COALESCE(r.draft_job_ids, '{}'::BIGINT[])
      AND COALESCE(r.published_is_mentored_flags, '{}'::BOOLEAN[]) = COALESCE(r.draft_is_mentored_flags, '{}'::BOOLEAN[])
    THEN
      DELETE FROM public.schedule_cell_snapshots
      WHERE cell_id = r.cell_id
        AND snapshot_kind = 'draft';
      CONTINUE;
    END IF;

    v_change_count := v_change_count + 1;
    v_changes := array_append(v_changes, jsonb_build_object(
      'empId', r.emp_id,
      'date', r.date,
      'kind', CASE
        WHEN r.draft_state_kind = 'deleted' THEN 'deleted'
        WHEN r.published_state_kind IS NULL THEN 'new'
        ELSE 'modified'
      END,
      'fromState', CASE
        WHEN r.published_state_kind IS NULL THEN NULL
        ELSE public.cell_state_with_shift_keys(
          public.build_schedule_cell_state_json(
          r.published_state_kind,
          r.published_shift_ids,
          r.published_job_ids,
          r.published_absence_type_id,
          r.published_custom_start,
          r.published_custom_end,
          r.series_id,
          r.from_recurring,
          COALESCE(r.published_is_mentored_flags, '{}'::BOOLEAN[]),
          p_absence_start_time => r.published_absence_start,
          p_absence_end_time => r.published_absence_end
        ),
          public.cell_snapshot_shift_keys(p_org_id, r.emp_id, r.date, 'published')
        )
      END,
      'toState', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE public.cell_state_with_shift_keys(
          public.build_schedule_cell_state_json(
          r.draft_state_kind,
          r.draft_shift_ids,
          r.draft_job_ids,
          r.draft_absence_type_id,
          r.draft_custom_start,
          r.draft_custom_end,
          r.series_id,
          r.from_recurring,
          COALESCE(r.draft_is_mentored_flags, '{}'::BOOLEAN[]),
          p_absence_start_time => r.draft_absence_start,
          p_absence_end_time => r.draft_absence_end
        ),
          public.cell_snapshot_shift_keys(p_org_id, r.emp_id, r.date, 'draft')
        )
      END,
      'fromAbsenceTypeId', r.published_absence_type_id,
      'toAbsenceTypeId', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE r.draft_absence_type_id
      END,
      'updatedBy', r.updated_by,
      'fromCustomStart', r.published_custom_start,
      'fromCustomEnd', r.published_custom_end,
      'toCustomStart', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE r.draft_custom_start
      END,
      'toCustomEnd', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE r.draft_custom_end
      END
    ));

    IF r.draft_state_kind = 'deleted' THEN
      DELETE FROM public.schedule_cells
      WHERE id = r.cell_id;
    ELSE
      PERFORM public.write_schedule_cell_snapshot_internal(
        p_org_id,
        r.emp_id,
        r.date,
        'published',
        r.draft_state_kind,
        COALESCE(r.draft_shift_ids, '{}'::BIGINT[]),
        COALESCE(r.draft_job_ids, '{}'::BIGINT[]),
        r.draft_absence_type_id,
        r.draft_custom_start,
        r.draft_custom_end,
        r.series_id,
        r.from_recurring,
        r.focus_area_id,
        NULL,
        v_actor_id,
        COALESCE(r.draft_is_mentored_flags, '{}'::BOOLEAN[]),
        p_absence_start_time => r.draft_absence_start,
        p_absence_end_time => r.draft_absence_end
      );

      DELETE FROM public.schedule_cell_snapshots
      WHERE cell_id = r.cell_id
        AND snapshot_kind = 'draft';

      PERFORM public.prune_empty_schedule_cell(r.cell_id);
    END IF;
  END LOOP;

  -- Count note changes
  SELECT COUNT(*) INTO v_note_new FROM public.schedule_notes
  WHERE org_id = p_org_id AND date >= p_start_date AND date <= p_end_date AND status = 'draft';
  SELECT COUNT(*) INTO v_note_deleted FROM public.schedule_notes
  WHERE org_id = p_org_id AND date >= p_start_date AND date <= p_end_date AND status = 'draft_deleted';

  v_change_count := v_change_count + v_note_new + v_note_deleted;

  -- Added open shifts (161): each need whose draft differs from what staff
  -- see is a change. The draft becomes the published count, and a need
  -- published at nothing goes.
  SELECT COUNT(*) INTO v_need_changes
  FROM public.day_staffing_needs
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND draft_needed IS NOT NULL
    AND draft_needed IS DISTINCT FROM COALESCE(needed, 0);

  UPDATE public.day_staffing_needs
  SET needed = draft_needed, draft_needed = NULL, updated_by = v_actor_id, updated_at = now()
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND draft_needed IS NOT NULL;

  DELETE FROM public.day_staffing_needs
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND needed = 0
    AND draft_needed IS NULL;

  v_change_count := v_change_count + v_need_changes;

  -- Insert publish_history record
  INSERT INTO public.publish_history (org_id, published_by, start_date, end_date, change_count)
  VALUES (p_org_id, v_actor_id, p_start_date, p_end_date, v_change_count)
  RETURNING id INTO v_history_id;

  -- Explode the in-memory changes array into one row per changed cell.
  INSERT INTO public.schedule_publish_changes (
    publish_history_id, org_id, emp_id, date, kind, from_state, to_state,
    from_absence_type_id, to_absence_type_id, updated_by,
    from_custom_start, from_custom_end, to_custom_start, to_custom_end
  )
  SELECT
    v_history_id,
    p_org_id,
    (c->>'empId')::UUID,
    (c->>'date')::DATE,
    c->>'kind',
    c->'fromState',
    c->'toState',
    NULLIF(c->>'fromAbsenceTypeId', '')::BIGINT,
    NULLIF(c->>'toAbsenceTypeId', '')::BIGINT,
    NULLIF(c->>'updatedBy', '')::UUID,
    -- Snapshot times are pipe-delimited per segment ("07:00|15:00" for a
    -- double shift). These TIME columns are a legacy summary the client only
    -- reads when a change carries no state JSON, so keep the first segment's
    -- time rather than failing the whole publish on the delimiter.
    NULLIF(split_part(COALESCE(c->>'fromCustomStart', ''), '|', 1), '')::TIME,
    NULLIF(split_part(COALESCE(c->>'fromCustomEnd', ''), '|', 1), '')::TIME,
    NULLIF(split_part(COALESCE(c->>'toCustomStart', ''), '|', 1), '')::TIME,
    NULLIF(split_part(COALESCE(c->>'toCustomEnd', ''), '|', 1), '')::TIME
  FROM unnest(v_changes) AS c;

  -- Notes: draft → published
  UPDATE public.schedule_notes
  SET status = 'published', updated_at = NOW()
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND status = 'draft';

  -- Notes: finalize deletions
  DELETE FROM public.schedule_notes
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND status = 'draft_deleted';

  -- Purge old history (keep last 100 per org)
  DELETE FROM public.publish_history
  WHERE org_id = p_org_id
    AND id NOT IN (
      SELECT id FROM public.publish_history
      WHERE org_id = p_org_id
      ORDER BY published_at DESC
      LIMIT 100
    );

  RETURN v_history_id;
END;
$$;

-- 143's discard, with added open shifts dropped.
CREATE OR REPLACE FUNCTION public.discard_schedule_drafts(
  p_org_id     UUID,
  p_user_id    UUID DEFAULT NULL,
  p_start_date DATE DEFAULT NULL,
  p_end_date   DATE DEFAULT NULL
) RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_cell RECORD;
BEGIN
  FOR v_cell IN
    SELECT c.id
    FROM public.schedule_cells c
    WHERE c.org_id = p_org_id
      AND (p_start_date IS NULL OR c.date >= p_start_date)
      AND (p_end_date IS NULL OR c.date <= p_end_date)
      AND (p_user_id IS NULL OR c.updated_by = p_user_id)
      AND EXISTS (
        SELECT 1 FROM public.schedule_cell_snapshots d
        WHERE d.cell_id = c.id AND d.org_id = c.org_id AND d.snapshot_kind = 'draft'
      )
      -- A status change's own draft stays: see above.
      AND public.employee_schedulable_on(c.emp_id, c.date)
    ORDER BY c.id
    FOR UPDATE OF c
  LOOP
    -- Decided under the lock, not from the selection above.
    IF EXISTS (
      SELECT 1 FROM public.schedule_cell_snapshots p
      WHERE p.cell_id = v_cell.id AND p.org_id = p_org_id AND p.snapshot_kind = 'published'
    ) THEN
      DELETE FROM public.schedule_cell_snapshots
      WHERE cell_id = v_cell.id AND org_id = p_org_id AND snapshot_kind = 'draft';

      UPDATE public.schedule_cells
      SET version = version + 1, updated_by = p_user_id, updated_at = now()
      WHERE id = v_cell.id;
    ELSE
      DELETE FROM public.schedule_cells WHERE id = v_cell.id;
    END IF;
  END LOOP;

  DELETE FROM public.schedule_notes
  WHERE org_id = p_org_id
    AND status = 'draft'
    AND (p_start_date IS NULL OR date >= p_start_date)
    AND (p_end_date IS NULL OR date <= p_end_date)
    AND (p_user_id IS NULL OR updated_by = p_user_id);

  UPDATE public.schedule_notes
  SET status = 'published'
  WHERE org_id = p_org_id
    AND status = 'draft_deleted'
    AND (p_start_date IS NULL OR date >= p_start_date)
    AND (p_end_date IS NULL OR date <= p_end_date)
    AND (p_user_id IS NULL OR updated_by = p_user_id);

  -- Added open shifts (161): an unpublished need goes, a published one keeps
  -- what staff see.
  DELETE FROM public.day_staffing_needs
  WHERE org_id = p_org_id
    AND needed IS NULL
    AND (p_start_date IS NULL OR date >= p_start_date)
    AND (p_end_date IS NULL OR date <= p_end_date)
    AND (p_user_id IS NULL OR updated_by = p_user_id);

  UPDATE public.day_staffing_needs
  SET draft_needed = NULL, updated_at = now()
  WHERE org_id = p_org_id
    AND draft_needed IS NOT NULL
    AND (p_start_date IS NULL OR date >= p_start_date)
    AND (p_end_date IS NULL OR date <= p_end_date)
    AND (p_user_id IS NULL OR updated_by = p_user_id);
END;
$$;
