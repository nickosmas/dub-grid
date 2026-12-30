-- 210: The phone's schedule reads come from one function.
--
-- A phone open reads the whole team's schedule several times, and that one read
-- took about two thirds of the database's time (F-309): PostgREST looked up each
-- day's snapshots, segments and person one by one, and sent the person again
-- with every day. This reads them together and names each person once. It is
-- PL/pgSQL so a connection keeps the plan between calls.

SET lock_timeout = '5s';

-- One entry in `shifts` for each worked shift, or one with no position for an
-- absence or a deleted draft, in this order: person, date, schedule area,
-- snapshot kind, state kind, absence type, custom start and end, absence start
-- and end, position, shift, job, mentored, shift key. `staff` holds the people
-- named in them. Drafts are included, so the caller applies the viewer's rule.
CREATE OR REPLACE FUNCTION public.team_schedule_in_range(
  p_org_id UUID,
  p_start_date DATE,
  p_end_date DATE,
  p_emp_id UUID DEFAULT NULL,
  p_hidden_user_ids UUID[] DEFAULT '{}'
)
RETURNS JSON
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN (
    WITH shifts AS MATERIALIZED (
      SELECT
        cell.emp_id, cell.date, cell.focus_area_id,
        snapshot.snapshot_kind, snapshot.state_kind, snapshot.absence_type_id,
        snapshot.custom_start_time, snapshot.custom_end_time,
        snapshot.absence_start_time, snapshot.absence_end_time,
        segment.position, segment.shift_id, segment.job_id, segment.is_mentored,
        segment.shift_key
      FROM public.schedule_cells cell
      JOIN public.employees employee
        ON employee.id = cell.emp_id AND employee.org_id = cell.org_id
      JOIN public.schedule_cell_snapshots snapshot
        ON snapshot.cell_id = cell.id AND snapshot.org_id = cell.org_id
      LEFT JOIN public.schedule_cell_segments segment
        ON segment.snapshot_id = snapshot.id AND segment.org_id = snapshot.org_id
      WHERE cell.org_id = p_org_id
        AND cell.date BETWEEN p_start_date AND p_end_date
        AND (p_emp_id IS NULL OR cell.emp_id = p_emp_id)
        AND (
          employee.user_id IS NULL
          OR employee.user_id <> ALL(COALESCE(p_hidden_user_ids, '{}'::UUID[]))
        )
    )
    SELECT json_build_object(
      'shifts', (
        SELECT COALESCE(json_agg(json_build_array(
          entry.emp_id, entry.date, entry.focus_area_id,
          entry.snapshot_kind, entry.state_kind, entry.absence_type_id,
          entry.custom_start_time, entry.custom_end_time,
          entry.absence_start_time, entry.absence_end_time,
          entry.position, entry.shift_id, entry.job_id, entry.is_mentored,
          entry.shift_key
        ) ORDER BY entry.date, entry.emp_id, entry.snapshot_kind, entry.position), '[]'::JSON)
        FROM shifts entry
      ),
      'staff', (
        SELECT COALESCE(json_agg(json_build_object(
          'id', employee.id,
          'first_name', employee.first_name,
          'last_name', employee.last_name,
          'org_id', employee.org_id,
          'seniority', employee.seniority,
          'focus_area_ids', employee.focus_area_ids,
          'avatar_color', employee.avatar_color
        )), '[]'::JSON)
        FROM public.employees employee
        WHERE employee.org_id = p_org_id
          AND employee.id IN (SELECT entry.emp_id FROM shifts entry)
      )
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.team_schedule_in_range(UUID, DATE, DATE, UUID, UUID[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.team_schedule_in_range(UUID, DATE, DATE, UUID, UUID[])
  TO service_role;
