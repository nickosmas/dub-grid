-- 170: Removing an added open shift takes effect at once (owner, 2026-12-10).
--
-- An open shift added from Day goes into the draft and publishes with the
-- period (161). Removing one went through the draft too, so staff kept seeing,
-- and could still offer to cover, an opening the scheduler had already taken
-- away. It belongs to nobody, so there is nothing to publish: removing lowers
-- the published count as well. Open shifts staff haven't seen yet go first.

SET lock_timeout = '5s';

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
  v_left INTEGER;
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

  v_left := GREATEST(COALESCE(v_need.draft_needed, v_need.needed) - p_count, 0);

  IF v_left = 0 THEN
    DELETE FROM public.day_staffing_needs WHERE id = v_need.id;
  ELSE
    -- What's left beyond the published count is still a draft.
    UPDATE public.day_staffing_needs
    SET needed = CASE WHEN needed IS NULL THEN NULL ELSE LEAST(needed, v_left) END,
        draft_needed = CASE WHEN needed IS NULL OR v_left > needed THEN v_left END,
        updated_by = auth.uid(),
        updated_at = now()
    WHERE id = v_need.id;
  END IF;

  RETURN v_left;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_added_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_added_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER)
  TO authenticated;
