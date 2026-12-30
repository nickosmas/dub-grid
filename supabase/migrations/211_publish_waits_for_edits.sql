-- 211: A publish waits for the edits being saved, and publishes them as saved.
--
-- publish_schedule_unguarded read every draft up front with nothing locked,
-- then published those copies and deleted whatever draft each day held by then.
-- An edit saved in between was reported as saved and lost (F-372). It now takes
-- each drafted day's lock, the one every schedule write takes, and only then
-- reads the drafts. Days are locked by date and person, the order
-- import_previous_schedule uses, so the two wait for each other instead of
-- deadlocking (F-401). The rows are locked next by id, the order
-- discard_schedule_drafts uses.
--
-- A day first drafted after the locks are taken stays a draft for next time.

SET lock_timeout = '5s';

DO $migration$
DECLARE
  v_name CONSTANT REGPROCEDURE := 'public.publish_schedule_unguarded(uuid,date,date,uuid)';
  v_def TEXT := pg_get_functiondef(v_name);
  v_patch RECORD;
BEGIN
  IF position('v_cell_ids' IN v_def) > 0 THEN
    RETURN;
  END IF;

  FOR v_patch IN
    SELECT * FROM (VALUES
      (
$old$  r RECORD;
BEGIN$old$,
$new$  v_cell_ids UUID[] := '{}';
  r RECORD;
BEGIN$new$
      ),
      (
$old$  -- Capture draft changes from canonical schedule cells and promote them.
$old$,
$new$  -- Lock every drafted day before reading any (211): first the lock each
  -- schedule write takes, then the rows. Read before that, an edit saved
  -- meanwhile was published over and its draft deleted.
  FOR r IN
    SELECT c.id, c.emp_id, c.date
    FROM public.schedule_cells c
    WHERE c.org_id = p_org_id
      AND c.date >= p_start_date
      AND c.date <= p_end_date
      AND EXISTS (
        SELECT 1 FROM public.schedule_cell_snapshots d
        WHERE d.cell_id = c.id AND d.org_id = c.org_id AND d.snapshot_kind = 'draft'
      )
    ORDER BY c.date, c.emp_id
  LOOP
    PERFORM pg_advisory_xact_lock(
      hashtext('schedule_cell_' || r.emp_id::TEXT || '_' || r.date::TEXT)
    );
    v_cell_ids := array_append(v_cell_ids, r.id);
  END LOOP;

  PERFORM 1
  FROM public.schedule_cells c
  WHERE c.id = ANY(v_cell_ids)
  ORDER BY c.id
  FOR UPDATE;

  -- Capture draft changes from canonical schedule cells and promote them.
$new$
      ),
      (
$old$        AND c.date <= p_end_date
        AND EXISTS ($old$,
$new$        AND c.date <= p_end_date
        AND c.id = ANY(v_cell_ids)
        AND EXISTS ($new$
      )
    ) AS patches(old_text, new_text)
  LOOP
    IF (length(v_def) - length(replace(v_def, v_patch.old_text, ''))) <> length(v_patch.old_text) THEN
      RAISE EXCEPTION '211: publish_schedule_unguarded does not hold the expected text once';
    END IF;
    v_def := replace(v_def, v_patch.old_text, v_patch.new_text);
  END LOOP;

  EXECUTE v_def;
END;
$migration$;
