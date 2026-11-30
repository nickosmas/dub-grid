-- 148: The draft writer checks who is asking before it answers anything
-- (F-235), and the department permissions column says what it is (F-251).
--
-- write_schedule_cell_snapshot ran adds_shift_without_job and adds_archived_job
-- with owner rights before write_schedule_cell_snapshot_any_kind checked the
-- caller, so a signed-in user of any organization could pass another's id and
-- a job id and read from the error whether that job was archived, or whether
-- that organization had shifts without a job turned off. The caller is now
-- refused first, as volunteer_for_open_shift already does (129). The body is
-- otherwise 130's.

CREATE OR REPLACE FUNCTION public.write_schedule_cell_snapshot(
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
  p_allow_untimed_absence BOOLEAN DEFAULT FALSE
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.refuse_caller_outside_org(p_org_id);
  IF p_snapshot_kind IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'Published cells are written by publishing, approvals and corrections';
  END IF;
  IF p_date < public.org_today(p_org_id) THEN
    RAISE EXCEPTION 'Past days are corrected, not drafted';
  END IF;
  IF p_state_kind = 'worked'
     AND public.adds_shift_without_job(p_org_id, p_emp_id, p_date, p_shift_ids, p_job_ids) THEN
    RAISE EXCEPTION 'Shifts without a job are off for this organization';
  END IF;
  IF p_state_kind = 'worked'
     AND public.adds_archived_job(p_org_id, p_emp_id, p_date, p_shift_ids, p_job_ids) THEN
    RAISE EXCEPTION 'An archived job stays on the shifts that already have it and can''t be added to another';
  END IF;
  RETURN public.write_schedule_cell_snapshot_any_kind(
    p_org_id, p_emp_id, p_date, p_snapshot_kind, p_state_kind, p_shift_ids, p_job_ids,
    p_absence_type_id, p_custom_start_time, p_custom_end_time, p_series_id, p_from_recurring,
    p_focus_area_id, p_expected_version, p_is_mentored_flags, p_absence_start_time,
    p_absence_end_time, p_allow_untimed_absence
  );
END;
$$;

-- Nothing reads this column and the app no longer writes it; admin permissions
-- live per person on organization_memberships.admin_permissions.
COMMENT ON COLUMN public.departments.permissions IS
  'Unused. Not read and no longer written; never grant anything from it. Admin permissions are per person (organization_memberships.admin_permissions).';
