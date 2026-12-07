-- A day's shifts are stored in time order (owner, 2026-12-06).
--
-- The grid on web and the phone draw a cell's shifts in the order they were
-- stored. The shift editor and open-shift staffing sorted them before saving,
-- but other saves (drag, paste, request approvals, corrections, imports,
-- recurring fills) kept whatever order they built, so a day could read
-- Evening before Day. The one function every cell write goes through now
-- sorts them by start time, and cells already stored out of order are sorted
-- once here. 12:00 AM is the start of the day, so a shift starting then comes
-- first, as the editor already sorts it.
--
-- A shift's start is its own custom time, else its job's hours for the shift,
-- the rule the overlap checks use. When any shift has no start (a general
-- shift, an archived job) the order stays as given. Equal starts keep it too.
--
-- Schedule notes belong to a shift and job, not a position, so none move or
-- clear; only positions and the `|`-joined custom times change.

-- The old 1-based positions in start-time order, or NULL when the order
-- already holds or can't be told.
CREATE OR REPLACE FUNCTION public.cell_segments_time_order(
  p_shift_ids BIGINT[],
  p_job_ids BIGINT[],
  p_custom_start TEXT,
  p_custom_end TEXT
)
RETURNS INTEGER[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := COALESCE(array_length(p_job_ids, 1), 0);
  v_order INTEGER[];
BEGIN
  IF v_count < 2 OR COALESCE(array_length(p_shift_ids, 1), 0) <> v_count THEN
    RETURN NULL;
  END IF;

  SELECT array_agg(r.segment_position ORDER BY r.start_time, r.segment_position)
  INTO v_order
  FROM public.resolve_work_assignment_time_ranges(
    p_shift_ids, p_job_ids, p_custom_start, p_custom_end
  ) r;

  IF COALESCE(array_length(v_order, 1), 0) <> v_count
    OR v_order = ARRAY(SELECT generate_series(1, v_count))
  THEN
    RETURN NULL;
  END IF;

  RETURN v_order;
END;
$$;

-- `|`-joined per-shift times put in a new order; NULL stays NULL.
CREATE OR REPLACE FUNCTION public.reorder_cell_times(p_times TEXT, p_order INTEGER[])
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_times IS NULL THEN NULL
    ELSE NULLIF(
      array_to_string(
        ARRAY(
          SELECT COALESCE((string_to_array(p_times, '|'))[o.old], '')
          FROM unnest(p_order) WITH ORDINALITY AS o(old, slot)
          ORDER BY o.slot
        ),
        '|'
      ),
      repeat('|', array_length(p_order, 1) - 1)
    )
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.cell_segments_time_order(BIGINT[], BIGINT[], TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reorder_cell_times(TEXT, INTEGER[])
  FROM PUBLIC, anon, authenticated;

-- Body as in 092, with the sort added before anything reads a position.
CREATE OR REPLACE FUNCTION public.sync_schedule_cell_snapshot(
  p_cell_id UUID,
  p_org_id UUID,
  p_snapshot_kind TEXT,
  p_state_kind TEXT,
  p_absence_type_id BIGINT,
  p_custom_start_time TEXT,
  p_custom_end_time TEXT,
  p_shift_ids BIGINT[],
  p_job_ids BIGINT[],
  p_is_mentored_flags BOOLEAN[] DEFAULT '{}'::BOOLEAN[],
  p_absence_start_time TEXT DEFAULT NULL,
  p_absence_end_time TEXT DEFAULT NULL,
  p_require_absence_times BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_snapshot_id UUID;
  v_segment_count INTEGER;
  v_index INTEGER;
  v_absence_start TEXT;
  v_absence_end TEXT;
  v_order INTEGER[];
BEGIN
  IF p_state_kind IS NULL THEN
    DELETE FROM public.schedule_cell_snapshots
    WHERE cell_id = p_cell_id
      AND snapshot_kind = p_snapshot_kind;
    RETURN;
  END IF;

  -- A day's shifts are stored in time order, whichever way the save sent
  -- them, each carrying its own times and mentored flag. Done first, so the
  -- absence below measures from the shift that really ends the day.
  IF p_state_kind = 'worked' THEN
    v_order := public.cell_segments_time_order(
      p_shift_ids, p_job_ids, p_custom_start_time, p_custom_end_time
    );
    IF v_order IS NOT NULL THEN
      p_shift_ids := ARRAY(
        SELECT p_shift_ids[o.old] FROM unnest(v_order) WITH ORDINALITY AS o(old, slot) ORDER BY o.slot
      );
      p_job_ids := ARRAY(
        SELECT p_job_ids[o.old] FROM unnest(v_order) WITH ORDINALITY AS o(old, slot) ORDER BY o.slot
      );
      p_is_mentored_flags := ARRAY(
        SELECT COALESCE(p_is_mentored_flags[o.old], false)
        FROM unnest(v_order) WITH ORDINALITY AS o(old, slot) ORDER BY o.slot
      );
      p_custom_start_time := public.reorder_cell_times(p_custom_start_time, v_order);
      p_custom_end_time := public.reorder_cell_times(p_custom_end_time, v_order);
    END IF;
  END IF;

  IF p_state_kind = 'worked' AND p_absence_type_id IS NOT NULL THEN
    v_absence_start := to_char(NULLIF(TRIM(p_absence_start_time), '')::TIME, 'HH24:MI');
    v_absence_end := to_char(NULLIF(TRIM(p_absence_end_time), '')::TIME, 'HH24:MI');

    IF (v_absence_start IS NULL) <> (v_absence_end IS NULL) THEN
      RAISE EXCEPTION 'An absence needs both a start and an end time'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_absence_start IS NULL THEN
      SELECT fill.start_time, fill.end_time
      INTO v_absence_start, v_absence_end
      FROM public.rest_of_day_absence_fill_times(
        p_shift_ids, p_job_ids, p_custom_start_time, p_custom_end_time
      ) fill
      WHERE NOT public.absence_times_overlap_work(
        p_shift_ids, p_job_ids, p_custom_start_time, p_custom_end_time,
        fill.start_time, fill.end_time
      );
    ELSIF v_absence_start = v_absence_end
      OR public.absence_times_overlap_work(
        p_shift_ids, p_job_ids, p_custom_start_time, p_custom_end_time,
        v_absence_start, v_absence_end
      )
    THEN
      RAISE EXCEPTION 'The absence has to cover some of the shift''s time, apart from the time worked'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_absence_start IS NULL AND p_require_absence_times THEN
      RAISE EXCEPTION 'The absence has to cover some of the shift''s time, apart from the time worked'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  INSERT INTO public.schedule_cell_snapshots (
    cell_id,
    org_id,
    snapshot_kind,
    state_kind,
    absence_type_id,
    custom_start_time,
    custom_end_time,
    absence_start_time,
    absence_end_time
  )
  VALUES (
    p_cell_id,
    p_org_id,
    p_snapshot_kind,
    p_state_kind,
    p_absence_type_id,
    p_custom_start_time,
    p_custom_end_time,
    v_absence_start,
    v_absence_end
  )
  ON CONFLICT (cell_id, snapshot_kind)
  DO UPDATE SET
    org_id = EXCLUDED.org_id,
    state_kind = EXCLUDED.state_kind,
    absence_type_id = EXCLUDED.absence_type_id,
    custom_start_time = EXCLUDED.custom_start_time,
    custom_end_time = EXCLUDED.custom_end_time,
    absence_start_time = EXCLUDED.absence_start_time,
    absence_end_time = EXCLUDED.absence_end_time,
    updated_at = now()
  RETURNING id INTO v_snapshot_id;

  DELETE FROM public.schedule_cell_segments
  WHERE snapshot_id = v_snapshot_id;

  IF p_state_kind <> 'worked' THEN
    RETURN;
  END IF;

  v_segment_count := COALESCE(array_length(p_job_ids, 1), 0);
  IF v_segment_count <= 0 THEN
    RETURN;
  END IF;

  FOR v_index IN 1..v_segment_count LOOP
    INSERT INTO public.schedule_cell_segments (
      snapshot_id,
      org_id,
      position,
      shift_id,
      job_id,
      is_mentored
    )
    VALUES (
      v_snapshot_id,
      p_org_id,
      v_index - 1,
      p_shift_ids[v_index],
      p_job_ids[v_index],
      COALESCE(p_is_mentored_flags[v_index], false)
    );
  END LOOP;
END;
$$;

-- Cells already stored out of order. As in 092, the schedulable-employee
-- triggers are off for these statements, since they would refuse a row of
-- someone since made inactive, and the deferred notes trigger fires now
-- rather than at commit. No shift is lost, so it clears no note.
ALTER TABLE public.schedule_cell_snapshots DISABLE TRIGGER trg_schedule_cell_snapshots_schedulable;
ALTER TABLE public.schedule_cell_segments DISABLE TRIGGER trg_schedule_cell_segments_schedulable;
SET CONSTRAINTS public.trigger_schedule_notes_follow_snapshots IMMEDIATE;

CREATE TEMP TABLE cell_shift_reorder ON COMMIT DROP AS
SELECT s.id AS snapshot_id, s.custom_start_time, s.custom_end_time, o.new_order
FROM public.schedule_cell_snapshots s
CROSS JOIN LATERAL (
  SELECT
    array_agg(seg.shift_id ORDER BY seg.position) AS shift_ids,
    array_agg(seg.job_id ORDER BY seg.position) AS job_ids
  FROM public.schedule_cell_segments seg
  WHERE seg.snapshot_id = s.id
) segs
CROSS JOIN LATERAL (
  SELECT public.cell_segments_time_order(
    segs.shift_ids, segs.job_ids, s.custom_start_time, s.custom_end_time
  ) AS new_order
) o
WHERE s.state_kind = 'worked'
  AND o.new_order IS NOT NULL;

UPDATE public.schedule_cell_snapshots s
SET custom_start_time = public.reorder_cell_times(r.custom_start_time, r.new_order),
    custom_end_time = public.reorder_cell_times(r.custom_end_time, r.new_order)
FROM cell_shift_reorder r
WHERE s.id = r.snapshot_id;

-- Two steps, so no position collides with one not yet moved.
UPDATE public.schedule_cell_segments seg
SET position = seg.position + 1000
FROM cell_shift_reorder r
WHERE seg.snapshot_id = r.snapshot_id;

UPDATE public.schedule_cell_segments seg
SET position = array_position(r.new_order, seg.position - 1000 + 1) - 1
FROM cell_shift_reorder r
WHERE seg.snapshot_id = r.snapshot_id;

ALTER TABLE public.schedule_cell_snapshots ENABLE TRIGGER trg_schedule_cell_snapshots_schedulable;
ALTER TABLE public.schedule_cell_segments ENABLE TRIGGER trg_schedule_cell_segments_schedulable;
SET CONSTRAINTS public.trigger_schedule_notes_follow_snapshots DEFERRED;
