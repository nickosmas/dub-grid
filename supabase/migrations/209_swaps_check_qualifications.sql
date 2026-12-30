-- 209: Nobody swaps into, or is asked to cover, a shift they don't qualify for.
--
-- Claiming a shift checks the roles and certifications its job asks for. A swap
-- checked only schedule areas, when it was asked for and when it was approved,
-- and asking one teammate to cover checked the rest only at approval, after they
-- had said yes. Both now ask what a claim asks.

SET lock_timeout = '5s';

-- The rule in claim_shift_request_unguarded: any listed role and any listed
-- certification, joined by the job's eligibility_mode. Archived roles and jobs
-- ask nothing.
CREATE OR REPLACE FUNCTION public.employee_meets_job_requirements(
  p_emp_id UUID, p_job_ids BIGINT[]
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.employees e
    JOIN public.jobs j
      ON j.id = ANY(COALESCE(p_job_ids, '{}'::BIGINT[]))
     AND j.org_id = e.org_id
     AND j.archived_at IS NULL
    CROSS JOIN LATERAL (
      SELECT COALESCE(array_agg(role.id), '{}'::BIGINT[]) AS role_ids
      FROM public.organization_roles role
      WHERE role.org_id = j.org_id
        AND role.id = ANY(j.eligible_role_ids)
        AND role.archived_at IS NULL
        AND role.is_schedule_role IS DISTINCT FROM FALSE
    ) eligible
    CROSS JOIN LATERAL (
      SELECT
        cardinality(eligible.role_ids) > 0 AS asks_role,
        COALESCE(cardinality(j.required_certification_ids), 0) > 0 AS asks_certification,
        COALESCE(e.role_ids, '{}'::BIGINT[]) && eligible.role_ids AS has_role,
        COALESCE(e.certification_id = ANY(j.required_certification_ids), FALSE)
          AS has_certification
    ) gate
    WHERE e.id = p_emp_id
      AND NOT CASE
        WHEN gate.asks_role AND gate.asks_certification
          AND COALESCE(j.eligibility_mode, 'and') = 'or'
        THEN gate.has_role OR gate.has_certification
        ELSE (NOT gate.asks_role OR gate.has_role)
          AND (NOT gate.asks_certification OR gate.has_certification)
      END
  );
$$;
REVOKE ALL ON FUNCTION public.employee_meets_job_requirements(UUID, BIGINT[])
  FROM PUBLIC, anon, authenticated;

-- As in 202, with the two qualification checks first.
CREATE OR REPLACE FUNCTION public.swap_request_conflict(p_org_id uuid, p_requester_emp_id uuid, p_requester_shift_date date, p_requester_state jsonb, p_target_emp_id uuid, p_target_shift_date date, p_target_state jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
  v_requester RECORD;
  v_target RECORD;
  v_requester_start TEXT := NULLIF(p_requester_state->>'customStartTime', '');
  v_requester_end TEXT := NULLIF(p_requester_state->>'customEndTime', '');
  v_target_start TEXT := NULLIF(p_target_state->>'customStartTime', '');
  v_target_end TEXT := NULLIF(p_target_state->>'customEndTime', '');
  v_existing RECORD;
BEGIN
  SELECT * INTO v_requester
  FROM public.resolve_existing_schedule_state_storage(p_org_id, p_requester_state);
  SELECT * INTO v_target
  FROM public.resolve_existing_schedule_state_storage(p_org_id, p_target_state);

  IF NOT public.employee_meets_job_requirements(p_requester_emp_id, v_target.job_ids) THEN
    RETURN 'The requester does not qualify for the shift they would take over';
  END IF;
  IF NOT public.employee_meets_job_requirements(p_target_emp_id, v_requester.job_ids) THEN
    RETURN 'The other person does not qualify for the shift they would take over';
  END IF;

  -- An overnight shift the day before, or an early one the day after, less the
  -- shift each gives away.
  IF public.works_overlapping_adjacent_day(
    p_org_id, p_requester_emp_id, p_target_shift_date,
    v_target.shift_ids, v_target.job_ids, v_target_start, v_target_end,
    p_requester_shift_date, v_requester.shift_ids, v_requester.job_ids
  ) THEN
    RETURN 'The requester already works overlapping hours the day before or after';
  END IF;
  IF public.works_overlapping_adjacent_day(
    p_org_id, p_target_emp_id, p_requester_shift_date,
    v_requester.shift_ids, v_requester.job_ids, v_requester_start, v_requester_end,
    p_target_shift_date, v_target.shift_ids, v_target.job_ids
  ) THEN
    RETURN 'The other person already works overlapping hours the day before or after';
  END IF;

  IF p_requester_shift_date = p_target_shift_date THEN
    IF public.work_assignment_times_overlap(
      COALESCE(v_requester.shift_ids, '{}'::BIGINT[]),
      COALESCE(v_requester.job_ids, '{}'::BIGINT[]),
      v_requester_start,
      v_requester_end,
      COALESCE(v_target.shift_ids, '{}'::BIGINT[]),
      COALESCE(v_target.job_ids, '{}'::BIGINT[]),
      v_target_start,
      v_target_end
    ) THEN
      RETURN 'These shifts overlap in time, so swapping them would change nothing';
    END IF;
    RETURN NULL;
  END IF;

  -- The requester takes the target's shift on the target's date.
  SELECT * INTO v_existing
  FROM public.get_schedule_cell_snapshot_payload(
    p_org_id, p_requester_emp_id, p_target_shift_date, 'published'
  );
  IF FOUND THEN
    IF v_existing.state_kind = 'absence' THEN
      RETURN 'The requester has time off on the date they would take over';
    END IF;
    IF v_existing.state_kind = 'worked'
       AND array_length(v_existing.job_ids, 1) IS NOT NULL
       AND public.work_assignment_times_overlap(
         COALESCE(v_existing.shift_ids, '{}'::BIGINT[]),
         COALESCE(v_existing.job_ids, '{}'::BIGINT[]),
         v_existing.custom_start_time,
         v_existing.custom_end_time,
         COALESCE(v_target.shift_ids, '{}'::BIGINT[]),
         COALESCE(v_target.job_ids, '{}'::BIGINT[]),
         v_target_start,
         v_target_end
       ) THEN
      RETURN 'The requester already works overlapping hours on the date they would take over';
    END IF;
  END IF;

  -- The target takes the requester's shift on the requester's date.
  SELECT * INTO v_existing
  FROM public.get_schedule_cell_snapshot_payload(
    p_org_id, p_target_emp_id, p_requester_shift_date, 'published'
  );
  IF FOUND THEN
    IF v_existing.state_kind = 'absence' THEN
      RETURN 'The other person has time off on the date they would take over';
    END IF;
    IF v_existing.state_kind = 'worked'
       AND array_length(v_existing.job_ids, 1) IS NOT NULL
       AND public.work_assignment_times_overlap(
         COALESCE(v_existing.shift_ids, '{}'::BIGINT[]),
         COALESCE(v_existing.job_ids, '{}'::BIGINT[]),
         v_existing.custom_start_time,
         v_existing.custom_end_time,
         COALESCE(v_requester.shift_ids, '{}'::BIGINT[]),
         COALESCE(v_requester.job_ids, '{}'::BIGINT[]),
         v_requester_start,
         v_requester_end
       ) THEN
      RETURN 'The other person already works overlapping hours on the date they would take over';
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.refuse_unqualified_cover_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_state RECORD;
BEGIN
  SELECT * INTO v_state
  FROM public.resolve_existing_schedule_state_storage(NEW.org_id, NEW.requester_state);
  IF NOT public.employee_meets_job_requirements(NEW.target_emp_id, v_state.job_ids) THEN
    RAISE EXCEPTION 'The other person does not qualify for the shift they would take over';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.refuse_unqualified_cover_request() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_refuse_unqualified_cover_request ON public.shift_requests;
CREATE TRIGGER trigger_refuse_unqualified_cover_request
  BEFORE INSERT ON public.shift_requests
  FOR EACH ROW
  WHEN (NEW.type = 'pickup' AND NEW.target_emp_id IS NOT NULL)
  EXECUTE FUNCTION public.refuse_unqualified_cover_request();
