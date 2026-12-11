-- 172: Publishing leaves open shifts as editors see them.
--
-- 171 keeps, beside the open shifts staff see, what they become once the
-- day's drafts publish, and reads it only while the day has a draft. Publish
-- still applied it after the drafts were undone one at a time, which showed
-- staff open shifts nobody added. A day with no draft left has nothing to
-- publish, so the count goes first.

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.publish_schedule(
  p_org_id UUID,
  p_start_date DATE,
  p_end_date DATE,
  p_actor_id UUID DEFAULT NULL
) RETURNS UUID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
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
  SET draft_needed = NULL
  WHERE need.org_id = p_org_id
    AND need.date BETWEEN p_start_date AND p_end_date
    AND need.needed IS NOT NULL
    AND need.draft_needed IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.schedule_cells AS cell
      JOIN public.schedule_cell_snapshots AS draft
        ON draft.cell_id = cell.id AND draft.org_id = cell.org_id
       AND draft.snapshot_kind = 'draft'
      WHERE cell.org_id = need.org_id AND cell.date = need.date
    );

  RETURN public.publish_schedule_unguarded(p_org_id, p_start_date, p_end_date, p_actor_id);
END;
$$;
