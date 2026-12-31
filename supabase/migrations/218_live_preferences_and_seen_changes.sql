-- Three changes no open page heard about:
-- a person's shift and job preferences, and "Your schedule changed" once it
-- was read on another device. A message carries no row data (140).

DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['employee_shift_preferences', 'employee_job_preferences']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS broadcast_insert ON public.%I', v_table);
    EXECUTE format('DROP TRIGGER IF EXISTS broadcast_update ON public.%I', v_table);
    EXECUTE format('DROP TRIGGER IF EXISTS broadcast_delete ON public.%I', v_table);
    EXECUTE format(
      'CREATE TRIGGER broadcast_insert AFTER INSERT ON public.%I
         REFERENCING NEW TABLE AS new_rows
         FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_table_change()', v_table);
    EXECUTE format(
      'CREATE TRIGGER broadcast_update AFTER UPDATE ON public.%I
         REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
         FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_table_change()', v_table);
    EXECUTE format(
      'CREATE TRIGGER broadcast_delete AFTER DELETE ON public.%I
         REFERENCING OLD TABLE AS old_rows
         FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_table_change()', v_table);
  END LOOP;
END;
$$;

-- Only the person's own devices are told, so it stays off the organization's
-- topic, which broadcast_table_change would use.
CREATE OR REPLACE FUNCTION public.broadcast_schedule_change_view()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID;
BEGIN
  FOR v_user IN SELECT DISTINCT user_id FROM new_rows
  LOOP
    PERFORM public.broadcast_once(
      jsonb_build_object('table', TG_TABLE_NAME, 'op', TG_OP, 'scope', 'user'),
      'change',
      'user:' || v_user,
      TRUE
    );
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_schedule_change_view() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS broadcast_insert ON public.schedule_change_views;
DROP TRIGGER IF EXISTS broadcast_update ON public.schedule_change_views;
CREATE TRIGGER broadcast_insert AFTER INSERT ON public.schedule_change_views
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_schedule_change_view();
CREATE TRIGGER broadcast_update AFTER UPDATE ON public.schedule_change_views
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_schedule_change_view();
