-- 213: A publish can refuse to put out anything its publisher didn't review.
--
-- Publishing sent only dates, so a draft saved after the summary was read went
-- live unseen. schedule_drafts_fingerprint names the exact drafts and notes in
-- a period; publish_reviewed_schedule takes the one the publisher reviewed and
-- compares it once every drafted day and note is locked. A difference publishes
-- nothing. publish_schedule still works without one, for pages already open.
--
-- Moving a shift and saving a repeating one now lock a day the way a publish
-- does (211): the day's lock before its row, days by date and then person.
-- Notes lock by status first, the order a discard takes them.

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.schedule_drafts_fingerprint(
  p_org_id UUID,
  p_start_date DATE,
  p_end_date DATE
)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- Days before today are discarded by a publish, never published.
  WITH days AS (
    SELECT GREATEST(p_start_date, public.org_today(p_org_id)) AS first, p_end_date AS last
  )
  SELECT md5(
    COALESCE((
      SELECT string_agg(
        c.id::TEXT || ':' || c.version::TEXT || ':' || d.id::TEXT || ':'
          || COALESCE(extract(epoch FROM d.updated_at)::TEXT, ''),
        ',' ORDER BY c.id
      )
      FROM days
      JOIN public.schedule_cells c
        ON c.org_id = p_org_id AND c.date BETWEEN days.first AND days.last
      JOIN public.schedule_cell_snapshots d
        ON d.cell_id = c.id AND d.org_id = c.org_id AND d.snapshot_kind = 'draft'
    ), '')
    || '|' ||
    COALESCE((
      SELECT string_agg(n.id::TEXT || ':' || n.status, ',' ORDER BY n.id)
      FROM days
      JOIN public.schedule_notes n
        ON n.org_id = p_org_id AND n.date BETWEEN days.first AND days.last
      WHERE n.status IN ('draft', 'draft_deleted')
    ), '')
  );
$$;

REVOKE ALL ON FUNCTION public.schedule_drafts_fingerprint(UUID, DATE, DATE)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_drafts_fingerprint(UUID, DATE, DATE) TO service_role;

CREATE OR REPLACE FUNCTION public.publish_reviewed_schedule(
  p_org_id UUID,
  p_start_date DATE,
  p_end_date DATE,
  p_actor_id UUID,
  p_reviewed TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '45s'
AS $$
DECLARE
  v_history_id UUID;
BEGIN
  IF COALESCE(p_reviewed, '') = '' THEN
    RAISE EXCEPTION 'A reviewed publish needs what was reviewed';
  END IF;
  -- Read by publish_schedule_unguarded, for this transaction only.
  PERFORM set_config('dubgrid.reviewed_drafts', p_reviewed, TRUE);
  v_history_id := public.publish_schedule(p_org_id, p_start_date, p_end_date, p_actor_id);
  PERFORM set_config('dubgrid.reviewed_drafts', '', TRUE);
  RETURN v_history_id;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_reviewed_schedule(UUID, DATE, DATE, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_reviewed_schedule(UUID, DATE, DATE, UUID, TEXT)
  TO service_role;

DO $migration$
DECLARE
  v_target RECORD;
  v_patch RECORD;
  v_def TEXT;
BEGIN
  FOR v_target IN
    SELECT * FROM (VALUES
      ('publish_schedule_unguarded', 'v_note_ids'),
      ('move_shift', '''schedule_cell_'''),
      ('create_shift_series', '''schedule_cell_'''),
      ('reschedule_shift_series', '''schedule_cell_''')
    ) AS targets(name, done_when)
  LOOP
    SELECT pg_get_functiondef(p.oid) INTO STRICT v_def
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = v_target.name;
    CONTINUE WHEN position(v_target.done_when IN v_def) > 0;

    FOR v_patch IN
      SELECT * FROM (VALUES
        ('publish_schedule_unguarded',
$old$  v_cell_ids UUID[] := '{}';
$old$,
$new$  v_cell_ids UUID[] := '{}';
  v_note_ids BIGINT[] := '{}';
  v_reviewed TEXT := COALESCE(current_setting('dubgrid.reviewed_drafts', TRUE), '');
$new$),
        ('publish_schedule_unguarded',
$old$  -- Capture draft changes from canonical schedule cells and promote them.
$old$,
$new$  SELECT COALESCE(array_agg(locked.id), '{}')
  INTO v_note_ids
  FROM (
    SELECT n.id
    FROM public.schedule_notes n
    WHERE n.org_id = p_org_id
      AND n.date >= p_start_date
      AND n.date <= p_end_date
      AND n.status IN ('draft', 'draft_deleted')
    ORDER BY n.status, n.id
    FOR UPDATE
  ) AS locked;

  -- Every draft and note published below is locked and named in the two lists,
  -- so what matches here is exactly what goes live (213). Open shift counts are
  -- left out: adding or removing one is live at once (171).
  IF v_reviewed <> '' AND v_reviewed IS DISTINCT FROM
    public.schedule_drafts_fingerprint(p_org_id, p_start_date, p_end_date) THEN
    RAISE EXCEPTION 'Schedule drafts changed since they were reviewed';
  END IF;

  -- Capture draft changes from canonical schedule cells and promote them.
$new$),
        ('publish_schedule_unguarded',
$old$date <= p_end_date AND status = 'draft';$old$,
$new$date <= p_end_date AND status = 'draft' AND id = ANY(v_note_ids);$new$),
        ('publish_schedule_unguarded',
$old$date <= p_end_date AND status = 'draft_deleted';$old$,
$new$date <= p_end_date AND status = 'draft_deleted' AND id = ANY(v_note_ids);$new$),
        ('publish_schedule_unguarded',
$old$
    AND status = 'draft';$old$,
$new$
    AND status = 'draft'
    AND id = ANY(v_note_ids);$new$),
        ('publish_schedule_unguarded',
$old$
    AND status = 'draft_deleted';$old$,
$new$
    AND status = 'draft_deleted'
    AND id = ANY(v_note_ids);$new$),
        ('move_shift',
$old$  -- Validate source schedule cell exists and belongs to org
$old$,
$new$  -- Each day's lock before its row, in the order a publish takes them (213).
  IF (p_source_date, p_source_emp_id) <= (p_target_date, p_target_emp_id) THEN
    PERFORM pg_advisory_xact_lock(
      hashtext('schedule_cell_' || p_source_emp_id::TEXT || '_' || p_source_date::TEXT));
    PERFORM pg_advisory_xact_lock(
      hashtext('schedule_cell_' || p_target_emp_id::TEXT || '_' || p_target_date::TEXT));
  ELSE
    PERFORM pg_advisory_xact_lock(
      hashtext('schedule_cell_' || p_target_emp_id::TEXT || '_' || p_target_date::TEXT));
    PERFORM pg_advisory_xact_lock(
      hashtext('schedule_cell_' || p_source_emp_id::TEXT || '_' || p_source_date::TEXT));
  END IF;

  -- Validate source schedule cell exists and belongs to org
$new$),
        ('create_shift_series',
$old$    SELECT c.id, c.version
    INTO v_existing_cell_id, v_existing_version
$old$,
$new$    -- The day's lock before its row, as a publish takes them (213).
    PERFORM pg_advisory_xact_lock(
      hashtext('schedule_cell_' || p_emp_id::TEXT || '_' || v_current_date::TEXT));

    SELECT c.id, c.version
    INTO v_existing_cell_id, v_existing_version
$new$),
        ('reschedule_shift_series',
$old$  FOR v_cell IN
    SELECT c.id, c.emp_id, c.date, c.version
$old$,
$new$  -- Every day this touches, by date, before any row, as a publish does (213).
  FOR v_date IN
    SELECT days.day
    FROM (
      SELECT unnest(v_dates) AS day
      UNION
      SELECT c.date
      FROM public.schedule_cells c
      WHERE c.org_id = p_org_id AND c.series_id = p_series_id
    ) AS days
    WHERE days.day >= v_today
    ORDER BY days.day
  LOOP
    PERFORM pg_advisory_xact_lock(
      hashtext('schedule_cell_' || v_series.emp_id::TEXT || '_' || v_date::TEXT));
  END LOOP;

  FOR v_cell IN
    SELECT c.id, c.emp_id, c.date, c.version
$new$)
      ) AS patches(name, old_text, new_text)
      WHERE patches.name = v_target.name
    LOOP
      IF (length(v_def) - length(replace(v_def, v_patch.old_text, ''))) <> length(v_patch.old_text) THEN
        RAISE EXCEPTION '213: % does not hold the expected text once', v_target.name;
      END IF;
      v_def := replace(v_def, v_patch.old_text, v_patch.new_text);
    END LOOP;

    EXECUTE v_def;
  END LOOP;
END;
$migration$;
