-- 212: A shift that moves to someone already working keeps its own times.
--
-- A day's own times are one text with a place for each shift ("|14:00" is the
-- second shift's). Approving a request joined the two sides without their
-- places, so when only the moved shift had times of its own they landed on the
-- shift the person already had, and the moved one went back to its regular
-- hours (F-373). Pickups, covers and both sides of a swap now join them through
-- one function that keeps every place.

SET lock_timeout = '5s';

-- The times of two groups of shifts put side by side, a place for each shift.
CREATE OR REPLACE FUNCTION public.joined_schedule_custom_times(
  p_first TEXT,
  p_first_count INTEGER,
  p_second TEXT,
  p_second_count INTEGER
)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  WITH parts AS (
    SELECT 1 AS side, idx, split_part(COALESCE(p_first, ''), '|', idx) AS value
    FROM generate_series(1, COALESCE(p_first_count, 0)) AS idx
    UNION ALL
    SELECT 2, idx, split_part(COALESCE(p_second, ''), '|', idx)
    FROM generate_series(1, COALESCE(p_second_count, 0)) AS idx
  )
  SELECT CASE WHEN bool_or(value <> '') THEN string_agg(value, '|' ORDER BY side, idx) END
  FROM parts;
$$;
REVOKE ALL ON FUNCTION public.joined_schedule_custom_times(TEXT, INTEGER, TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.joined_schedule_custom_times(TEXT, INTEGER, TEXT, INTEGER)
  TO service_role;

DO $migration$
DECLARE
  v_name CONSTANT REGPROCEDURE :=
    'public.resolve_shift_request_unchecked(uuid,boolean,text,uuid)';
  v_def TEXT := pg_get_functiondef(v_name);
  v_patch RECORD;
BEGIN
  IF position('joined_schedule_custom_times' IN v_def) > 0 THEN
    RETURN;
  END IF;

  FOR v_patch IN
    SELECT * FROM (VALUES
      (
$old$
          CASE
            WHEN v_tgt_shift.custom_start_time IS NOT NULL AND v_requester_custom_start IS NOT NULL
              THEN v_tgt_shift.custom_start_time || '|' || v_requester_custom_start
            WHEN v_requester_custom_start IS NOT NULL THEN v_requester_custom_start
            ELSE v_tgt_shift.custom_start_time
          END,$old$,
$new$
          public.joined_schedule_custom_times(
            v_tgt_shift.custom_start_time, cardinality(v_tgt_shift.job_ids),
            v_requester_custom_start, cardinality(v_requester_state.job_ids)
          ),$new$,
        2
      ),
      (
$old$
          CASE
            WHEN v_tgt_shift.custom_end_time IS NOT NULL AND v_requester_custom_end IS NOT NULL
              THEN v_tgt_shift.custom_end_time || '|' || v_requester_custom_end
            WHEN v_requester_custom_end IS NOT NULL THEN v_requester_custom_end
            ELSE v_tgt_shift.custom_end_time
          END,$old$,
$new$
          public.joined_schedule_custom_times(
            v_tgt_shift.custom_end_time, cardinality(v_tgt_shift.job_ids),
            v_requester_custom_end, cardinality(v_requester_state.job_ids)
          ),$new$,
        2
      ),
      (
$old$
        CASE
          WHEN v_tgt_shift.custom_start_time IS NOT NULL AND v_requester_custom_start IS NOT NULL
            THEN v_tgt_shift.custom_start_time || '|' || v_requester_custom_start
          WHEN v_requester_custom_start IS NOT NULL THEN v_requester_custom_start
          ELSE v_tgt_shift.custom_start_time
        END,$old$,
$new$
        public.joined_schedule_custom_times(
          v_tgt_shift.custom_start_time, cardinality(v_tgt_shift.job_ids),
          v_requester_custom_start, cardinality(v_requester_state.job_ids)
        ),$new$,
        1
      ),
      (
$old$
        CASE
          WHEN v_tgt_shift.custom_end_time IS NOT NULL AND v_requester_custom_end IS NOT NULL
            THEN v_tgt_shift.custom_end_time || '|' || v_requester_custom_end
          WHEN v_requester_custom_end IS NOT NULL THEN v_requester_custom_end
          ELSE v_tgt_shift.custom_end_time
        END,$old$,
$new$
        public.joined_schedule_custom_times(
          v_tgt_shift.custom_end_time, cardinality(v_tgt_shift.job_ids),
          v_requester_custom_end, cardinality(v_requester_state.job_ids)
        ),$new$,
        1
      ),
      (
$old$
        CASE
          WHEN v_req_shift.custom_start_time IS NOT NULL AND v_target_custom_start IS NOT NULL
            THEN v_req_shift.custom_start_time || '|' || v_target_custom_start
          WHEN v_target_custom_start IS NOT NULL THEN v_target_custom_start
          ELSE v_req_shift.custom_start_time
        END,$old$,
$new$
        public.joined_schedule_custom_times(
          v_req_shift.custom_start_time, cardinality(v_req_shift.job_ids),
          v_target_custom_start, cardinality(v_target_state.job_ids)
        ),$new$,
        1
      ),
      (
$old$
        CASE
          WHEN v_req_shift.custom_end_time IS NOT NULL AND v_target_custom_end IS NOT NULL
            THEN v_req_shift.custom_end_time || '|' || v_target_custom_end
          WHEN v_target_custom_end IS NOT NULL THEN v_target_custom_end
          ELSE v_req_shift.custom_end_time
        END,$old$,
$new$
        public.joined_schedule_custom_times(
          v_req_shift.custom_end_time, cardinality(v_req_shift.job_ids),
          v_target_custom_end, cardinality(v_target_state.job_ids)
        ),$new$,
        1
      )
    ) AS patches(old_text, new_text, times)
  LOOP
    IF (length(v_def) - length(replace(v_def, v_patch.old_text, '')))
      <> length(v_patch.old_text) * v_patch.times
    THEN
      RAISE EXCEPTION '212: resolve_shift_request_unchecked does not hold the expected text';
    END IF;
    v_def := replace(v_def, v_patch.old_text, v_patch.new_text);
  END LOOP;

  EXECUTE v_def;
END;
$migration$;
