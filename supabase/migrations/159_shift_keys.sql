-- 159: Every shift keeps one lasting key (item 65a, owner 2026-12-07).
--
-- A day's shifts were deleted and inserted again on every save, so a shift
-- had no identity beyond its slot or its shift and job. Everything that asked
-- "which shift changed" guessed, and a pickup beside a shift someone already
-- had was tagged on both. Now each shift carries `shift_key`:
--
-- * Every save goes through sync_schedule_cell_snapshot, which gives each
--   shift the key of the stored shift it matches: first the snapshot being
--   written, then the day's other snapshot (draft or published), so a draft
--   started from the published day and a publish of a draft both keep keys.
--   It matches on shift, job, mentoring and times, then on shift and job,
--   then on the same slot of the snapshot being written; anything else is a
--   new shift with a new key. Every writer gets keys without changing.
-- * An editor that knows which shift it changed names the keys through
--   write_schedule_cell_snapshot_with_keys, which checks them and stages them
--   for that one save. Existing functions keep their signatures, so older
--   migrations replayed by live tests still define the same functions.
-- * A request records the key of its shift when it's made, and an approval
--   gives the shift that arrives on the taker's day the key it had on the
--   giver's, so one shift keeps one key as it moves.
--
-- Recording changes per shift is 65b (migration 160); this only lays the
-- identity.

ALTER TABLE public.schedule_cell_segments
  ADD COLUMN shift_key UUID DEFAULT gen_random_uuid();

-- The day's stored shifts a save inherits keys from, in preference order:
-- the snapshot being written (or, when there is none, the other one), then
-- the other snapshot's shifts it doesn't share. Only the first group carries
-- a slot to match on.
CREATE OR REPLACE FUNCTION public.cell_shift_key_reference(p_cell_id UUID, p_snapshot_kind TEXT)
RETURNS JSONB
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH snaps AS (
    SELECT s.id, s.snapshot_kind, s.custom_start_time, s.custom_end_time
    FROM public.schedule_cell_snapshots s
    WHERE s.cell_id = p_cell_id
      AND s.state_kind = 'worked'
  ),
  first_kind AS (
    SELECT COALESCE(
      (SELECT snapshot_kind FROM snaps WHERE snapshot_kind = p_snapshot_kind),
      (SELECT snapshot_kind FROM snaps LIMIT 1)
    ) AS kind
  ),
  segs AS (
    SELECT
      seg.shift_key,
      seg.shift_id,
      seg.job_id,
      seg.is_mentored,
      seg.position,
      public.schedule_custom_time_at(s.custom_start_time, seg.position + 1) AS start_time,
      public.schedule_custom_time_at(s.custom_end_time, seg.position + 1) AS end_time,
      s.snapshot_kind = (SELECT kind FROM first_kind) AS is_first
    FROM snaps s
    JOIN public.schedule_cell_segments seg ON seg.snapshot_id = s.id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'key', s.shift_key,
        'shiftId', s.shift_id,
        'jobId', s.job_id,
        'mentored', COALESCE(s.is_mentored, FALSE),
        'start', s.start_time,
        'end', s.end_time,
        'position', CASE WHEN s.is_first THEN s.position END
      )
      ORDER BY s.is_first DESC, s.position
    ),
    '[]'::JSONB
  )
  FROM segs s
  WHERE s.is_first
     OR NOT EXISTS (SELECT 1 FROM segs f WHERE f.is_first AND f.shift_key = s.shift_key);
$$;

-- One key per incoming shift. Given keys stand; the rest inherit the key of
-- the first unclaimed reference shift that matches in three passes (shift,
-- job, mentoring and times; then shift and job; then the same slot), and
-- anything left is new.
CREATE OR REPLACE FUNCTION public.match_cell_shift_keys(
  p_reference JSONB,
  p_shift_ids BIGINT[],
  p_job_ids BIGINT[],
  p_is_mentored_flags BOOLEAN[],
  p_custom_start TEXT,
  p_custom_end TEXT,
  p_given UUID[] DEFAULT NULL
)
RETURNS UUID[]
LANGUAGE plpgsql
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := COALESCE(array_length(p_job_ids, 1), 0);
  v_reference JSONB := COALESCE(p_reference, '[]'::JSONB);
  v_reference_count INTEGER := jsonb_array_length(COALESCE(p_reference, '[]'::JSONB));
  v_keys UUID[];
  v_claimed BOOLEAN[];
  v_item JSONB;
  v_key UUID;
  v_pass INTEGER;
  v_index INTEGER;
  v_ref INTEGER;
BEGIN
  IF v_count = 0 THEN
    RETURN '{}'::UUID[];
  END IF;
  v_keys := array_fill(NULL::UUID, ARRAY[v_count]);
  v_claimed := array_fill(FALSE, ARRAY[GREATEST(v_reference_count, 1)]);

  FOR v_index IN 1..v_count LOOP
    v_key := p_given[v_index];
    CONTINUE WHEN v_key IS NULL;
    IF v_key = ANY (v_keys) THEN
      RAISE EXCEPTION 'A shift appears twice on one day' USING ERRCODE = '22023';
    END IF;
    v_keys[v_index] := v_key;
    FOR v_ref IN 1..v_reference_count LOOP
      IF (v_reference -> (v_ref - 1) ->> 'key')::UUID = v_key THEN
        v_claimed[v_ref] := TRUE;
      END IF;
    END LOOP;
  END LOOP;

  FOR v_pass IN 1..3 LOOP
    FOR v_index IN 1..v_count LOOP
      CONTINUE WHEN v_keys[v_index] IS NOT NULL;
      FOR v_ref IN 1..v_reference_count LOOP
        CONTINUE WHEN v_claimed[v_ref];
        v_item := v_reference -> (v_ref - 1);
        IF (
          v_pass = 1
          AND (v_item ->> 'jobId')::BIGINT = p_job_ids[v_index]
          AND (v_item ->> 'shiftId')::BIGINT IS NOT DISTINCT FROM p_shift_ids[v_index]
          AND (v_item ->> 'mentored')::BOOLEAN = COALESCE(p_is_mentored_flags[v_index], FALSE)
          AND (v_item ->> 'start') IS NOT DISTINCT FROM public.schedule_custom_time_at(p_custom_start, v_index)
          AND (v_item ->> 'end') IS NOT DISTINCT FROM public.schedule_custom_time_at(p_custom_end, v_index)
        ) OR (
          v_pass = 2
          AND (v_item ->> 'jobId')::BIGINT = p_job_ids[v_index]
          AND (v_item ->> 'shiftId')::BIGINT IS NOT DISTINCT FROM p_shift_ids[v_index]
        ) OR (
          v_pass = 3
          AND (v_item ->> 'position')::INTEGER = v_index - 1
        ) THEN
          v_keys[v_index] := (v_item ->> 'key')::UUID;
          v_claimed[v_ref] := TRUE;
          EXIT;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;

  FOR v_index IN 1..v_count LOOP
    IF v_keys[v_index] IS NULL THEN
      v_keys[v_index] := gen_random_uuid();
    END IF;
  END LOOP;
  RETURN v_keys;
END;
$$;

REVOKE ALL ON FUNCTION public.cell_shift_key_reference(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.match_cell_shift_keys(JSONB, BIGINT[], BIGINT[], BOOLEAN[], TEXT, TEXT, UUID[])
  FROM PUBLIC, anon, authenticated;

-- Backfill: every shift already has a key from the column default. A draft
-- shares its published copy's keys, matched the way a save matches them.
DO $$
DECLARE
  v_draft RECORD;
  v_keys UUID[];
BEGIN
  FOR v_draft IN
    SELECT
      s.id AS snapshot_id,
      s.cell_id,
      s.custom_start_time,
      s.custom_end_time,
      array_agg(seg.id ORDER BY seg.position) AS segment_ids,
      array_agg(seg.shift_id ORDER BY seg.position) AS shift_ids,
      array_agg(seg.job_id ORDER BY seg.position) AS job_ids,
      array_agg(COALESCE(seg.is_mentored, FALSE) ORDER BY seg.position) AS mentored
    FROM public.schedule_cell_snapshots s
    JOIN public.schedule_cell_segments seg ON seg.snapshot_id = s.id
    WHERE s.snapshot_kind = 'draft'
      AND s.state_kind = 'worked'
      AND EXISTS (
        SELECT 1 FROM public.schedule_cell_snapshots p
        WHERE p.cell_id = s.cell_id AND p.snapshot_kind = 'published' AND p.state_kind = 'worked'
      )
    GROUP BY s.id, s.cell_id, s.custom_start_time, s.custom_end_time
  LOOP
    -- The published shifts alone, with their slots, as a fresh draft sees them.
    v_keys := public.match_cell_shift_keys(
      (
        SELECT COALESCE(jsonb_agg(
          jsonb_build_object(
            'key', seg.shift_key,
            'shiftId', seg.shift_id,
            'jobId', seg.job_id,
            'mentored', COALESCE(seg.is_mentored, FALSE),
            'start', public.schedule_custom_time_at(p.custom_start_time, seg.position + 1),
            'end', public.schedule_custom_time_at(p.custom_end_time, seg.position + 1),
            'position', seg.position
          )
          ORDER BY seg.position
        ), '[]'::JSONB)
        FROM public.schedule_cell_snapshots p
        JOIN public.schedule_cell_segments seg ON seg.snapshot_id = p.id
        WHERE p.cell_id = v_draft.cell_id AND p.snapshot_kind = 'published'
      ),
      v_draft.shift_ids,
      v_draft.job_ids,
      v_draft.mentored,
      v_draft.custom_start_time,
      v_draft.custom_end_time
    );
    UPDATE public.schedule_cell_segments seg
    SET shift_key = k.key
    FROM unnest(v_draft.segment_ids, v_keys) AS k(segment_id, key)
    WHERE seg.id = k.segment_id;
  END LOOP;
END;
$$;

ALTER TABLE public.schedule_cell_segments
  ALTER COLUMN shift_key SET NOT NULL;
ALTER TABLE public.schedule_cell_segments
  ADD CONSTRAINT schedule_cell_segments_snapshot_shift_key_key UNIQUE (snapshot_id, shift_key);
CREATE INDEX idx_schedule_cell_segments_shift_key ON public.schedule_cell_segments(shift_key);

-- Body as in 158, which keeps its sort. Each shift now keeps its key: the
-- keys a caller staged for this day (sorted with their shifts), else the key
-- of the stored shift it matches, else a new one.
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
  v_reference JSONB;
  v_staged JSONB;
  v_given UUID[];
  v_keys UUID[];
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
  -- Keys a caller staged for this day apply to this write alone.
  v_staged := NULLIF(current_setting('dubgrid.cell_shift_keys', TRUE), '')::JSONB;
  IF v_staged IS NOT NULL AND v_staged->>'kind' = p_snapshot_kind AND EXISTS (
    SELECT 1 FROM public.schedule_cells c
    WHERE c.id = p_cell_id
      AND c.emp_id = (v_staged->>'empId')::UUID
      AND c.date = (v_staged->>'date')::DATE
  ) THEN
    v_given := ARRAY(
      SELECT e.value::UUID
      FROM jsonb_array_elements_text(v_staged->'keys') WITH ORDINALITY AS e(value, n)
      ORDER BY e.n
    );
    PERFORM set_config('dubgrid.cell_shift_keys', '', TRUE);
    IF COALESCE(array_length(v_given, 1), 0) <> COALESCE(array_length(p_job_ids, 1), 0) THEN
      RAISE EXCEPTION 'Each shift needs one key' USING ERRCODE = '22023';
    END IF;
  END IF;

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
      IF v_given IS NOT NULL THEN
        v_given := ARRAY(
          SELECT v_given[o.old] FROM unnest(v_order) WITH ORDINALITY AS o(old, slot) ORDER BY o.slot
        );
      END IF;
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

  -- Read before this snapshot's shifts are replaced below.
  IF p_state_kind = 'worked' THEN
    v_reference := public.cell_shift_key_reference(p_cell_id, p_snapshot_kind);
    v_keys := public.match_cell_shift_keys(
      v_reference, p_shift_ids, p_job_ids, p_is_mentored_flags,
      p_custom_start_time, p_custom_end_time, v_given
    );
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
      is_mentored,
      shift_key
    )
    VALUES (
      v_snapshot_id,
      p_org_id,
      v_index - 1,
      p_shift_ids[v_index],
      p_job_ids[v_index],
      COALESCE(p_is_mentored_flags[v_index], false),
      v_keys[v_index]
    );
  END LOOP;
END;
$$;


-- The keyed save for editors: the same save as write_schedule_cell_snapshot,
-- with the key of each shift the editor kept or changed (NULL for a new one).
-- A key must already be on this person's day.
CREATE OR REPLACE FUNCTION public.write_schedule_cell_snapshot_with_keys(
  p_org_id UUID,
  p_emp_id UUID,
  p_date DATE,
  p_snapshot_kind TEXT,
  p_state_kind TEXT,
  p_shift_ids BIGINT[] DEFAULT '{}'::BIGINT[],
  p_job_ids BIGINT[] DEFAULT '{}'::BIGINT[],
  p_absence_type_id BIGINT DEFAULT NULL,
  p_custom_start_time TEXT DEFAULT NULL,
  p_custom_end_time TEXT DEFAULT NULL,
  p_series_id UUID DEFAULT NULL,
  p_from_recurring BOOLEAN DEFAULT FALSE,
  p_focus_area_id BIGINT DEFAULT NULL,
  p_expected_version BIGINT DEFAULT NULL,
  p_is_mentored_flags BOOLEAN[] DEFAULT '{}'::BOOLEAN[],
  p_absence_start_time TEXT DEFAULT NULL,
  p_absence_end_time TEXT DEFAULT NULL,
  p_allow_untimed_absence BOOLEAN DEFAULT FALSE,
  p_shift_keys UUID[] DEFAULT NULL
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_version BIGINT;
BEGIN
  PERFORM public.refuse_caller_outside_org(p_org_id);

  IF p_state_kind = 'worked' AND p_shift_keys IS NOT NULL THEN
    IF COALESCE(array_length(p_shift_keys, 1), 0) <> COALESCE(array_length(p_job_ids, 1), 0) THEN
      RAISE EXCEPTION 'Each shift needs one key' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM unnest(p_shift_keys) AS given(key)
      WHERE given.key IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM public.schedule_cells c
          JOIN public.schedule_cell_snapshots s ON s.cell_id = c.id
          JOIN public.schedule_cell_segments seg ON seg.snapshot_id = s.id
          WHERE c.org_id = p_org_id
            AND c.emp_id = p_emp_id
            AND c.date = p_date
            AND seg.shift_key = given.key
        )
    ) THEN
      RAISE EXCEPTION 'That shift isn''t on this day' USING ERRCODE = '22023';
    END IF;
    PERFORM set_config(
      'dubgrid.cell_shift_keys',
      jsonb_build_object(
        'empId', p_emp_id,
        'date', p_date,
        'kind', p_snapshot_kind,
        'keys', to_jsonb(p_shift_keys)
      )::TEXT,
      TRUE
    );
  END IF;

  v_version := public.write_schedule_cell_snapshot(
    p_org_id, p_emp_id, p_date, p_snapshot_kind, p_state_kind, p_shift_ids, p_job_ids,
    p_absence_type_id, p_custom_start_time, p_custom_end_time, p_series_id, p_from_recurring,
    p_focus_area_id, p_expected_version, p_is_mentored_flags, p_absence_start_time,
    p_absence_end_time, p_allow_untimed_absence
  );
  PERFORM set_config('dubgrid.cell_shift_keys', '', TRUE);
  RETURN v_version;
END;
$$;

REVOKE ALL ON FUNCTION public.write_schedule_cell_snapshot_with_keys(
  UUID, UUID, DATE, TEXT, TEXT, BIGINT[], BIGINT[], BIGINT, TEXT, TEXT, UUID, BOOLEAN, BIGINT,
  BIGINT, BOOLEAN[], TEXT, TEXT, BOOLEAN, UUID[]
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.write_schedule_cell_snapshot_with_keys(
  UUID, UUID, DATE, TEXT, TEXT, BIGINT[], BIGINT[], BIGINT, TEXT, TEXT, UUID, BOOLEAN, BIGINT,
  BIGINT, BOOLEAN[], TEXT, TEXT, BOOLEAN, UUID[]
) TO authenticated;

-- A request remembers the key of the shift it is about.
ALTER TABLE public.shift_requests
  ADD COLUMN requester_shift_key UUID,
  ADD COLUMN target_shift_key UUID;

-- The published shift a request's one-shift state names. A request is made
-- from the published day and two shifts on a day can't share their times, so
-- the match is the shift itself.
CREATE OR REPLACE FUNCTION public.published_shift_key_for_state(
  p_org_id UUID,
  p_emp_id UUID,
  p_date DATE,
  p_state JSONB
)
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT seg.shift_key
  FROM public.schedule_cells c
  JOIN public.schedule_cell_snapshots s
    ON s.cell_id = c.id AND s.snapshot_kind = 'published' AND s.state_kind = 'worked'
  JOIN public.schedule_cell_segments seg ON seg.snapshot_id = s.id
  WHERE c.org_id = p_org_id
    AND c.emp_id = p_emp_id
    AND c.date = p_date
    AND jsonb_array_length(COALESCE(p_state -> 'segments', '[]'::JSONB)) = 1
    AND seg.job_id = (p_state -> 'segments' -> 0 ->> 'jobId')::BIGINT
    AND seg.shift_id IS NOT DISTINCT FROM (p_state -> 'segments' -> 0 ->> 'shiftId')::BIGINT
    AND COALESCE(seg.is_mentored, FALSE)
      = COALESCE((p_state -> 'segments' -> 0 ->> 'isMentored')::BOOLEAN, FALSE)
    AND public.schedule_custom_time_at(s.custom_start_time, seg.position + 1)
      IS NOT DISTINCT FROM NULLIF(p_state ->> 'customStartTime', '')
    AND public.schedule_custom_time_at(s.custom_end_time, seg.position + 1)
      IS NOT DISTINCT FROM NULLIF(p_state ->> 'customEndTime', '')
  ORDER BY seg.position
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.published_shift_key_for_state(UUID, UUID, DATE, JSONB)
  FROM PUBLIC, anon, authenticated;

-- Fills a request's keys as it is made and as a teammate's shift joins it.
-- The open shift a call-off leaves is the call-off's own shift.
CREATE OR REPLACE FUNCTION public.shift_request_shift_keys()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.requester_shift_key IS NULL THEN
    IF NEW.parent_request_id IS NOT NULL THEN
      SELECT parent.requester_shift_key
      INTO NEW.requester_shift_key
      FROM public.shift_requests parent
      WHERE parent.id = NEW.parent_request_id;
    END IF;
    IF NEW.requester_shift_key IS NULL AND NEW.requester_state IS NOT NULL THEN
      NEW.requester_shift_key := public.published_shift_key_for_state(
        NEW.org_id, NEW.requester_emp_id, NEW.requester_shift_date, NEW.requester_state
      );
    END IF;
  END IF;
  IF NEW.target_shift_key IS NULL
     AND NEW.target_state IS NOT NULL
     AND NEW.target_emp_id IS NOT NULL
     AND NEW.target_shift_date IS NOT NULL THEN
    NEW.target_shift_key := public.published_shift_key_for_state(
      NEW.org_id, NEW.target_emp_id, NEW.target_shift_date, NEW.target_state
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_shift_request_shift_keys ON public.shift_requests;
CREATE TRIGGER trigger_shift_request_shift_keys
  BEFORE INSERT OR UPDATE OF requester_state, target_state, target_emp_id, target_shift_date
  ON public.shift_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.shift_request_shift_keys();
REVOKE ALL ON FUNCTION public.shift_request_shift_keys() FROM PUBLIC, anon, authenticated;

-- Requests still waiting get their keys now; settled ones keep none.
UPDATE public.shift_requests sr
SET requester_shift_key = public.published_shift_key_for_state(
      sr.org_id, sr.requester_emp_id, sr.requester_shift_date, sr.requester_state
    ),
    target_shift_key = CASE
      WHEN sr.target_state IS NOT NULL AND sr.target_emp_id IS NOT NULL AND sr.target_shift_date IS NOT NULL
      THEN public.published_shift_key_for_state(
        sr.org_id, sr.target_emp_id, sr.target_shift_date, sr.target_state
      )
    END
WHERE sr.status IN ('open', 'pending_approval')
  AND sr.parent_request_id IS NULL
  AND sr.requester_state IS NOT NULL;

UPDATE public.shift_requests sr
SET requester_shift_key = parent.requester_shift_key
FROM public.shift_requests parent
WHERE sr.parent_request_id = parent.id
  AND sr.status IN ('open', 'pending_approval')
  AND sr.requester_shift_key IS NULL;

-- Every key on the published days a request touches.
CREATE OR REPLACE FUNCTION public.shift_request_published_shift_keys(p_request_id UUID)
RETURNS UUID[]
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(array_agg(seg.shift_key), '{}'::UUID[])
  FROM public.shift_request_published_cells(p_request_id) AS cell
  JOIN public.schedule_cells c
    ON c.org_id = cell.org_id AND c.emp_id = cell.emp_id AND c.date = cell.shift_date
  JOIN public.schedule_cell_snapshots s
    ON s.cell_id = c.id AND s.snapshot_kind = 'published'
  JOIN public.schedule_cell_segments seg ON seg.snapshot_id = s.id;
$$;
REVOKE ALL ON FUNCTION public.shift_request_published_shift_keys(UUID) FROM PUBLIC, anon, authenticated;

-- After an approval, the shift that arrived on a day takes the key it had on
-- the day it left: the requester's day receives the target's shift and the
-- target's day the requester's. A shift with no key to carry (a volunteer
-- for an open shift) keeps the new one it was given.
CREATE OR REPLACE FUNCTION public.rekey_request_moved_shifts(
  p_request_id UUID,
  p_before_keys UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request RECORD;
  v_arrived RECORD;
  v_moved UUID;
BEGIN
  SELECT requester_emp_id, requester_shift_date, requester_shift_key,
         target_emp_id, target_shift_date, target_shift_key
  INTO v_request
  FROM public.shift_requests
  WHERE id = p_request_id;

  FOR v_arrived IN
    SELECT seg.id, seg.snapshot_id, c.emp_id, c.date
    FROM public.shift_request_published_cells(p_request_id) AS cell
    JOIN public.schedule_cells c
      ON c.org_id = cell.org_id AND c.emp_id = cell.emp_id AND c.date = cell.shift_date
    JOIN public.schedule_cell_snapshots s
      ON s.cell_id = c.id AND s.snapshot_kind = 'published'
    JOIN public.schedule_cell_segments seg ON seg.snapshot_id = s.id
    WHERE NOT (seg.shift_key = ANY (COALESCE(p_before_keys, '{}'::UUID[])))
    ORDER BY c.emp_id, c.date, seg.position
  LOOP
    v_moved := CASE
      WHEN v_arrived.emp_id = v_request.requester_emp_id
       AND v_arrived.date = v_request.requester_shift_date
        THEN v_request.target_shift_key
      WHEN v_arrived.emp_id = v_request.target_emp_id
       AND v_arrived.date = v_request.target_shift_date
        THEN v_request.requester_shift_key
    END;
    IF v_moved IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.schedule_cell_segments other
      WHERE other.snapshot_id = v_arrived.snapshot_id AND other.shift_key = v_moved
    ) THEN
      UPDATE public.schedule_cell_segments SET shift_key = v_moved WHERE id = v_arrived.id;
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.rekey_request_moved_shifts(UUID, UUID[]) FROM PUBLIC, anon, authenticated;

-- Body as in 145, with the keys read before the approval and carried after.
CREATE OR REPLACE FUNCTION public.resolve_shift_request_checked(p_request_id uuid, p_approved boolean, p_note text, p_admin_user_id uuid)
 RETURNS void
 LANGUAGE PLPGSQL
 SECURITY DEFINER
 SET search_path = 'public'
AS $$
DECLARE
  v_request RECORD;
  v_reason TEXT;
  v_cell RECORD;
  v_before JSONB := '[]'::JSONB;
  v_before_keys UUID[] := '{}'::UUID[];
BEGIN
  PERFORM public.refuse_request_outside_session_org(p_request_id);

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
$$;

