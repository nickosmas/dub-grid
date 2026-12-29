-- 198: Archived departments stay on their people, and a large publish has time
-- to finish (F-306, F-310).

SET lock_timeout = '5s';

-- Archiving a department leaves its id on the people, invitations and
-- memberships that hold it. Checking every id again on each save refused any
-- edit of them, so only an id the write adds has to be active.
CREATE OR REPLACE FUNCTION public.validate_department_ids()
RETURNS TRIGGER
LANGUAGE PLPGSQL AS $$
DECLARE
  v_held BIGINT[] := '{}';
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.org_id = NEW.org_id THEN
    v_held := COALESCE(OLD.department_ids, '{}');
  END IF;
  IF NEW.department_ids != '{}' THEN
    IF EXISTS (
      SELECT 1 FROM unnest(NEW.department_ids) AS did
      WHERE did != ALL (v_held)
        AND did NOT IN (
          SELECT id FROM public.departments
          WHERE archived_at IS NULL AND org_id = NEW.org_id
        )
    ) THEN
      RAISE EXCEPTION 'Invalid department_ids: one or more department IDs do not exist or are archived';
    END IF;
  END IF;
  -- Auto-prune dept_admin_ids to stay a subset of department_ids
  IF NEW.dept_admin_ids != '{}' THEN
    NEW.dept_admin_ids := ARRAY(
      SELECT aid FROM unnest(NEW.dept_admin_ids) AS aid
      WHERE aid = ANY(NEW.department_ids)
    );
  END IF;
  RETURN NEW;
END;
$$;

-- A publish is one transaction over every changed day. Around 3,500 days it
-- passed the API's 8 second limit and nothing was published. PostgREST applies
-- a function's own statement_timeout to the call.
ALTER FUNCTION public.publish_schedule(UUID, DATE, DATE, UUID)
  SET statement_timeout = '55s';
