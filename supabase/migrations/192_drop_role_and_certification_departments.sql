-- 192: roles and certifications hold no departments.
--
-- Nothing reads these links: they limited neither who holds a role nor who works
-- a job. The app stopped using them in the release before this one, which works
-- with the columns or without them. Departments on jobs and people stay.

DROP TRIGGER trg_certifications_refuse_foreign_ids ON public.certifications;
DROP FUNCTION public.refuse_foreign_certification_ids();

DROP TRIGGER trg_organization_roles_refuse_foreign_ids ON public.organization_roles;
CREATE OR REPLACE FUNCTION public.refuse_foreign_role_ids()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  PERFORM public.refuse_foreign_org_ids('public.certifications', NEW.org_id,
    NEW.required_certification_ids,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.required_certification_ids END,
    'required_certification_ids');
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_organization_roles_refuse_foreign_ids
  BEFORE INSERT OR UPDATE OF required_certification_ids
  ON public.organization_roles
  FOR EACH ROW EXECUTE FUNCTION public.refuse_foreign_role_ids();

CREATE OR REPLACE FUNCTION public.save_named_settings(p_table text, p_org_id uuid, p_delete_ids bigint[], p_archive_ids bigint[], p_updates jsonb, p_inserts jsonb, p_delete_focus_area_ids bigint[] DEFAULT '{}'::bigint[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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
    WHEN 'certifications' THEN ARRAY['name', 'abbr', 'sort_order']
    WHEN 'organization_roles' THEN ARRAY[
      'name', 'abbr', 'is_schedule_role', 'required_certification_ids', 'sort_order'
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

ALTER TABLE public.certifications DROP COLUMN department_ids;
ALTER TABLE public.organization_roles DROP COLUMN department_ids;
