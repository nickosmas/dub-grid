-- 166: Two gaps left around the F-197 and F-214 repairs (F-221).
--
-- 1. 122 revoked writes on the schedule tables from authenticated but kept the
--    admin_write_* FOR ALL policies, so one broad grant (the post-reset
--    GRANT ALL in supabase/AGENTS.md) would reopen F-197. Its reason was wrong:
--    members_select_* already lets editors read drafts. They go.
DROP POLICY IF EXISTS admin_write_schedule_cells ON public.schedule_cells;
DROP POLICY IF EXISTS admin_write_schedule_cell_snapshots ON public.schedule_cell_snapshots;
DROP POLICY IF EXISTS admin_write_schedule_cell_segments ON public.schedule_cell_segments;

-- 2. validate_job_shift_override copied the job's org_id onto the row, so
--    changing job_id to another organization's job moved the row without
--    naming org_id in the UPDATE, past refuse_org_id_change. The row keeps
--    its organization; a job or shift from another one is refused.
CREATE OR REPLACE FUNCTION public.validate_job_shift_override()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  v_job public.jobs;
  v_shift public.shift_categories;
BEGIN
  SELECT * INTO v_job FROM public.jobs WHERE id = NEW.job_id;
  IF v_job.id IS NULL THEN
    RAISE EXCEPTION 'Job override must reference an existing job';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.org_id IS NULL THEN
    NEW.org_id := v_job.org_id;
  END IF;
  IF NEW.org_id IS DISTINCT FROM v_job.org_id THEN
    RAISE EXCEPTION 'Job override must reference a job in its own organization';
  END IF;

  SELECT * INTO v_shift FROM public.shift_categories WHERE id = NEW.shift_id;
  IF v_shift.id IS NULL OR v_shift.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Job overrides can only reference existing shifts';
  END IF;
  IF v_shift.org_id IS DISTINCT FROM NEW.org_id THEN
    RAISE EXCEPTION 'Job override must reference a shift in its own organization';
  END IF;

  IF array_length(v_job.focus_area_ids, 1) IS NOT NULL
     AND (v_shift.focus_area_id IS NULL OR NOT (v_shift.focus_area_id = ANY(v_job.focus_area_ids)))
  THEN
    RAISE EXCEPTION 'Job overrides must target shifts inside the selected placement';
  ELSIF array_length(v_job.focus_area_ids, 1) IS NULL
        AND array_length(v_job.department_ids, 1) IS NOT NULL
  THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.focus_areas fa
      WHERE fa.id = v_shift.focus_area_id AND fa.department_id = ANY(v_job.department_ids)
    ) THEN
      RAISE EXCEPTION 'Job overrides must target shifts inside the selected placement';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;
