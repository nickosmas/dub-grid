-- Publishing never rewrites a day before today (F-253).
--
-- A past day changes only through Correct this day: a reason, the 14-day
-- Admin limit, no staff alert and a Corrected mark (item 53). New drafts on
-- past days are refused (111), but a draft written while its day was ahead
-- stayed in the table once the day passed, and publishing its period wrote it
-- to the published schedule. Publish now refuses a period that has wholly
-- passed and, for one that starts before today, discards the drafts on the
-- days before today (they can no longer be published) and publishes from
-- today on. The publish route reports how many it discarded.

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

  RETURN public.publish_schedule_unguarded(p_org_id, p_start_date, p_end_date, p_actor_id);
END;
$$;
