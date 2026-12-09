-- 168: Settings saves that write more than once run as one transaction (F-272).
--
-- /api/settings/config wrote these as separate statements, so a failure part
-- way left the organization half-changed: replacing a coverage entry deleted
-- its rows before inserting the new ones, a new job's overrides were written
-- after the job (a retry then created the job twice), archiving a focus area
-- took three writes, and a list save deleted, archived, updated and inserted
-- one statement at a time. Each is now one function, so it applies whole or
-- not at all.
--
-- The route authorizes the caller first and calls these with the service
-- role, which carries no user. They refuse anyone else even if a broad grant
-- reopens them (the post-reset GRANT ALL in supabase/AGENTS.md).

CREATE OR REPLACE FUNCTION public.refuse_unless_service_role()
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Unauthorized: server only' USING ERRCODE = '42501';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.refuse_unless_service_role() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refuse_unless_service_role() TO service_role;

-- One job and shift option's requirements in a focus area, replaced whole.
CREATE OR REPLACE FUNCTION public.replace_coverage_requirements(
  p_org_id uuid,
  p_focus_area_id bigint,
  p_job_id bigint,
  p_preferred_shift_id bigint,
  p_requirements jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_written integer;
BEGIN
  PERFORM public.refuse_unless_service_role();
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'An organization is required' USING ERRCODE = '22004';
  END IF;

  DELETE FROM public.coverage_requirements
  WHERE org_id = p_org_id
    AND focus_area_id = p_focus_area_id
    AND job_id = p_job_id
    AND preferred_shift_id IS NOT DISTINCT FROM p_preferred_shift_id;

  INSERT INTO public.coverage_requirements (
    org_id, focus_area_id, job_id, preferred_shift_id, day_of_week, min_staff, max_staff
  )
  SELECT
    p_org_id,
    p_focus_area_id,
    p_job_id,
    p_preferred_shift_id,
    (requirement ->> 'day_of_week')::smallint,
    (requirement ->> 'min_staff')::integer,
    (requirement ->> 'max_staff')::integer
  FROM jsonb_array_elements(COALESCE(p_requirements, '[]'::jsonb)) AS requirement
  WHERE (requirement ->> 'min_staff')::integer > 0;
  GET DIAGNOSTICS v_written = ROW_COUNT;

  RETURN v_written;
END;
$function$;

REVOKE ALL ON FUNCTION public.replace_coverage_requirements(uuid, bigint, bigint, bigint, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_coverage_requirements(uuid, bigint, bigint, bigint, jsonb)
  TO service_role;

-- A focus area something still refers to: its shifts and the area are
-- archived and it leaves everyone's focus areas, together.
CREATE OR REPLACE FUNCTION public.archive_focus_area(p_org_id uuid, p_focus_area_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  PERFORM public.refuse_unless_service_role();
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'An organization is required' USING ERRCODE = '22004';
  END IF;

  UPDATE public.shift_categories
  SET archived_at = now()
  WHERE org_id = p_org_id
    AND focus_area_id = p_focus_area_id
    AND archived_at IS NULL;

  PERFORM public.remove_focus_area_from_employees(p_focus_area_id, p_org_id);

  UPDATE public.focus_areas
  SET archived_at = now()
  WHERE org_id = p_org_id
    AND id = p_focus_area_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.archive_focus_area(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_focus_area(uuid, bigint) TO service_role;

-- A job and its per-shift overrides. A null job id creates the job.
CREATE OR REPLACE FUNCTION public.save_job_definition(
  p_org_id uuid,
  p_job_id bigint,
  p_job jsonb,
  p_time_overrides jsonb,
  p_color_overrides jsonb,
  p_actor_id uuid
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_job_id bigint;
BEGIN
  PERFORM public.refuse_unless_service_role();
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'An organization is required' USING ERRCODE = '22004';
  END IF;

  IF p_job_id IS NULL THEN
    INSERT INTO public.jobs (
      org_id, name, abbr, show_on_grid, assignment_mode, eligibility_mode,
      focus_area_ids, department_ids, applicable_shift_ids, eligible_role_ids,
      required_certification_ids, color, border_color, text_color,
      default_start_time, default_end_time, default_duration_hours,
      default_duration_minutes, sort_order, system_key
    )
    SELECT
      p_org_id, r.name, r.abbr, r.show_on_grid, r.assignment_mode, r.eligibility_mode,
      r.focus_area_ids, r.department_ids, r.applicable_shift_ids, r.eligible_role_ids,
      r.required_certification_ids, r.color, r.border_color, r.text_color,
      r.default_start_time, r.default_end_time, r.default_duration_hours,
      r.default_duration_minutes, r.sort_order, r.system_key
    FROM jsonb_populate_record(NULL::public.jobs, p_job) AS r
    RETURNING id INTO v_job_id;
  ELSE
    UPDATE public.jobs AS j
    SET
      name = r.name,
      abbr = r.abbr,
      show_on_grid = r.show_on_grid,
      assignment_mode = r.assignment_mode,
      eligibility_mode = r.eligibility_mode,
      focus_area_ids = r.focus_area_ids,
      department_ids = r.department_ids,
      applicable_shift_ids = r.applicable_shift_ids,
      eligible_role_ids = r.eligible_role_ids,
      required_certification_ids = r.required_certification_ids,
      color = r.color,
      border_color = r.border_color,
      text_color = r.text_color,
      default_start_time = r.default_start_time,
      default_end_time = r.default_end_time,
      default_duration_hours = r.default_duration_hours,
      default_duration_minutes = r.default_duration_minutes,
      sort_order = r.sort_order,
      system_key = r.system_key
    FROM jsonb_populate_record(NULL::public.jobs, p_job) AS r
    WHERE j.org_id = p_org_id
      AND j.id = p_job_id
    RETURNING j.id INTO v_job_id;
    IF v_job_id IS NULL THEN
      RAISE EXCEPTION 'Job not found' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  PERFORM public.set_job_shift_overrides_unguarded(
    v_job_id, p_time_overrides, p_color_overrides, p_actor_id
  );
  RETURN v_job_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.save_job_definition(uuid, bigint, jsonb, jsonb, jsonb, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_job_definition(uuid, bigint, jsonb, jsonb, jsonb, uuid)
  TO service_role;

-- A Settings list (certifications, roles or departments) saved whole: removed
-- rows deleted or archived, changed rows updated, and new rows inserted, each
-- reusing an archived row of the same name when there is one. A department's
-- unreferenced focus areas go first, since the departments they sit under are
-- deleted with them.
CREATE OR REPLACE FUNCTION public.save_named_settings(
  p_table text,
  p_org_id uuid,
  p_delete_ids bigint[],
  p_archive_ids bigint[],
  p_updates jsonb,
  p_inserts jsonb,
  p_delete_focus_area_ids bigint[] DEFAULT '{}'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_columns text[];
  v_set text;
  v_select text;
  v_update jsonb;
  v_insert jsonb;
  v_archived_id bigint;
  v_used_ids bigint[] := '{}';
  v_updated integer := 0;
  v_created integer := 0;
BEGIN
  PERFORM public.refuse_unless_service_role();
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'An organization is required' USING ERRCODE = '22004';
  END IF;

  v_columns := CASE p_table
    WHEN 'certifications' THEN ARRAY['name', 'abbr', 'department_ids', 'sort_order']
    WHEN 'organization_roles' THEN ARRAY[
      'name', 'abbr', 'is_schedule_role', 'department_ids', 'required_certification_ids', 'sort_order'
    ]
    WHEN 'departments' THEN ARRAY['name', 'abbr', 'type', 'sort_order']
  END;
  IF v_columns IS NULL THEN
    RAISE EXCEPTION 'Not a settings list: %', p_table USING ERRCODE = '22023';
  END IF;
  IF p_table <> 'departments' AND cardinality(COALESCE(p_delete_focus_area_ids, '{}')) > 0 THEN
    RAISE EXCEPTION 'Only departments delete focus areas' USING ERRCODE = '22023';
  END IF;

  SELECT string_agg(format('%1$I = r.%1$I', c), ', '), string_agg(format('r.%I', c), ', ')
  INTO v_set, v_select
  FROM unnest(v_columns) AS c;

  IF cardinality(COALESCE(p_delete_focus_area_ids, '{}')) > 0 THEN
    DELETE FROM public.focus_areas
    WHERE org_id = p_org_id AND id = ANY (p_delete_focus_area_ids);
  END IF;

  EXECUTE format('DELETE FROM public.%I WHERE org_id = $1 AND id = ANY ($2)', p_table)
  USING p_org_id, COALESCE(p_delete_ids, '{}');

  EXECUTE format(
    'UPDATE public.%I SET archived_at = now() WHERE org_id = $1 AND id = ANY ($2)',
    p_table
  )
  USING p_org_id, COALESCE(p_archive_ids, '{}');

  FOR v_update IN SELECT value FROM jsonb_array_elements(COALESCE(p_updates, '[]'::jsonb)) LOOP
    EXECUTE format(
      'UPDATE public.%1$I AS t SET %2$s FROM jsonb_populate_record(NULL::public.%1$I, $1) AS r '
      'WHERE t.org_id = $2 AND t.id = $3',
      p_table, v_set
    )
    USING v_update -> 'row', p_org_id, (v_update ->> 'id')::bigint;
    v_updated := v_updated + 1;
  END LOOP;

  FOR v_insert IN SELECT value FROM jsonb_array_elements(COALESCE(p_inserts, '[]'::jsonb)) LOOP
    EXECUTE format(
      'SELECT id FROM public.%I WHERE org_id = $1 AND name = $2 AND archived_at IS NOT NULL '
      'AND NOT (id = ANY ($3)) ORDER BY id LIMIT 1',
      p_table
    )
    INTO v_archived_id
    USING p_org_id, v_insert ->> 'name', v_used_ids;

    IF v_archived_id IS NOT NULL THEN
      v_used_ids := v_used_ids || v_archived_id;
      EXECUTE format(
        'UPDATE public.%1$I AS t SET %2$s, archived_at = NULL '
        'FROM jsonb_populate_record(NULL::public.%1$I, $1) AS r WHERE t.org_id = $2 AND t.id = $3',
        p_table, v_set
      )
      USING v_insert, p_org_id, v_archived_id;
    ELSE
      EXECUTE format(
        'INSERT INTO public.%1$I (org_id, %2$s) SELECT $2, %3$s '
        'FROM jsonb_populate_record(NULL::public.%1$I, $1) AS r',
        p_table, array_to_string(ARRAY(SELECT format('%I', c) FROM unnest(v_columns) AS c), ', '),
        v_select
      )
      USING v_insert, p_org_id;
    END IF;
    v_created := v_created + 1;
  END LOOP;

  RETURN jsonb_build_object('created', v_created, 'updated', v_updated);
END;
$function$;

REVOKE ALL ON FUNCTION public.save_named_settings(text, uuid, bigint[], bigint[], jsonb, jsonb, bigint[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_named_settings(text, uuid, bigint[], bigint[], jsonb, jsonb, bigint[])
  TO service_role;
