-- 218: Publishing keeps who last edited a day, and when.
--
-- A publish copies each draft through the same write an edit uses, which
-- stamped the day with the publisher and the publish time. Once Dana's edit was
-- published by someone else, nothing on the day named Dana. The publish itself
-- is recorded in publish_history, so the day now keeps its own last edit.
--
-- Days published before this keep the stamp they have: when they were last
-- edited isn't recorded anywhere.

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.keep_cell_editor_while_publishing()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
BEGIN
  IF current_setting('dubgrid.publishing', TRUE) = 'on' THEN
    NEW.updated_by := OLD.updated_by;
    NEW.updated_at := OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.keep_cell_editor_while_publishing() FROM PUBLIC, anon, authenticated;

-- Triggers fire in name order, so this runs after trigger_schedule_cells_audit.
CREATE OR REPLACE TRIGGER trigger_schedule_cells_keep_editor
  BEFORE UPDATE ON public.schedule_cells
  FOR EACH ROW EXECUTE FUNCTION public.keep_cell_editor_while_publishing();

-- As it stood at 216, but for the setting around the publish.
CREATE OR REPLACE FUNCTION public.publish_schedule(p_org_id uuid, p_start_date date, p_end_date date, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
 SET statement_timeout TO '45s'
AS $function$
DECLARE
  v_today DATE;
  v_history_id UUID;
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
  SET draft_needed = public.staffing_need_after_drafts(need)
  WHERE need.org_id = p_org_id
    AND need.date BETWEEN p_start_date AND p_end_date
    AND need.needed IS NOT NULL
    AND need.draft_needed IS NOT NULL;

  PERFORM set_config('dubgrid.publishing', 'on', TRUE);
  v_history_id := public.publish_schedule_unguarded(p_org_id, p_start_date, p_end_date, p_actor_id);
  PERFORM set_config('dubgrid.publishing', '', TRUE);
  RETURN v_history_id;
END;
$function$;
