-- 146: Id arrays stay inside their organization (F-222).
--
-- An array can't carry a foreign key, so 124's composite keys left these
-- unchecked, and an Admin can write `jobs` through PostgREST:
--
--   jobs                 focus_area_ids, department_ids, applicable_shift_ids,
--                        eligible_role_ids, required_certification_ids
--   organization_roles   department_ids, required_certification_ids
--   certifications       department_ids
--
-- (Employees' role and focus-area arrays are checked by the server and only
-- the server writes them, since 065.)
--
-- Each write now refuses an id it adds that isn't a row of the same
-- organization. Only ids the write adds are checked, so a row that already
-- holds a foreign id (production was not checked) still saves when it is
-- edited for anything else. Archived rows still count: a job keeps archived
-- shifts on its history (130).

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.refuse_foreign_org_ids(
  p_table REGCLASS,
  p_org_id UUID,
  p_ids BIGINT[],
  p_previous_ids BIGINT[],
  p_column TEXT
) RETURNS VOID
LANGUAGE PLPGSQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_foreign_id BIGINT;
BEGIN
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
    RETURN;
  END IF;

  EXECUTE format(
    'SELECT added.id
       FROM unnest($1) AS added(id)
      WHERE NOT (added.id = ANY (COALESCE($2, ''{}''::BIGINT[])))
        AND NOT EXISTS (
          SELECT 1 FROM %s AS target WHERE target.id = added.id AND target.org_id = $3
        )
      LIMIT 1',
    p_table
  )
  INTO v_foreign_id
  USING p_ids, p_previous_ids, p_org_id;

  IF v_foreign_id IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid %: % is not in this organization', p_column, v_foreign_id
      USING ERRCODE = '23503';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.refuse_foreign_org_ids(REGCLASS, UUID, BIGINT[], BIGINT[], TEXT)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.refuse_foreign_job_ids()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_updating BOOLEAN := TG_OP = 'UPDATE';
BEGIN
  PERFORM public.refuse_foreign_org_ids('public.focus_areas', NEW.org_id, NEW.focus_area_ids,
    CASE WHEN v_updating THEN OLD.focus_area_ids END, 'focus_area_ids');
  PERFORM public.refuse_foreign_org_ids('public.departments', NEW.org_id, NEW.department_ids,
    CASE WHEN v_updating THEN OLD.department_ids END, 'department_ids');
  PERFORM public.refuse_foreign_org_ids('public.shift_categories', NEW.org_id,
    NEW.applicable_shift_ids, CASE WHEN v_updating THEN OLD.applicable_shift_ids END,
    'applicable_shift_ids');
  PERFORM public.refuse_foreign_org_ids('public.organization_roles', NEW.org_id,
    NEW.eligible_role_ids, CASE WHEN v_updating THEN OLD.eligible_role_ids END,
    'eligible_role_ids');
  PERFORM public.refuse_foreign_org_ids('public.certifications', NEW.org_id,
    NEW.required_certification_ids, CASE WHEN v_updating THEN OLD.required_certification_ids END,
    'required_certification_ids');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.refuse_foreign_job_ids() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.refuse_foreign_role_ids()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_updating BOOLEAN := TG_OP = 'UPDATE';
BEGIN
  PERFORM public.refuse_foreign_org_ids('public.departments', NEW.org_id, NEW.department_ids,
    CASE WHEN v_updating THEN OLD.department_ids END, 'department_ids');
  PERFORM public.refuse_foreign_org_ids('public.certifications', NEW.org_id,
    NEW.required_certification_ids, CASE WHEN v_updating THEN OLD.required_certification_ids END,
    'required_certification_ids');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.refuse_foreign_role_ids() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.refuse_foreign_certification_ids()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  PERFORM public.refuse_foreign_org_ids('public.departments', NEW.org_id, NEW.department_ids,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.department_ids END, 'department_ids');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.refuse_foreign_certification_ids() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_jobs_refuse_foreign_ids ON public.jobs;
CREATE TRIGGER trg_jobs_refuse_foreign_ids
  BEFORE INSERT OR UPDATE OF focus_area_ids, department_ids, applicable_shift_ids,
    eligible_role_ids, required_certification_ids
  ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.refuse_foreign_job_ids();

DROP TRIGGER IF EXISTS trg_organization_roles_refuse_foreign_ids ON public.organization_roles;
CREATE TRIGGER trg_organization_roles_refuse_foreign_ids
  BEFORE INSERT OR UPDATE OF department_ids, required_certification_ids
  ON public.organization_roles
  FOR EACH ROW EXECUTE FUNCTION public.refuse_foreign_role_ids();

DROP TRIGGER IF EXISTS trg_certifications_refuse_foreign_ids ON public.certifications;
CREATE TRIGGER trg_certifications_refuse_foreign_ids
  BEFORE INSERT OR UPDATE OF department_ids
  ON public.certifications
  FOR EACH ROW EXECUTE FUNCTION public.refuse_foreign_certification_ids();
