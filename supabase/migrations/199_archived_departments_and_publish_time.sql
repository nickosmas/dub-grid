-- 199: Archived departments stay on their people, and a large publish has time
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

-- An invitation keeps the id too, and accepting it adds the ids to a new
-- membership, so only its active departments go along.
DO $migration$
DECLARE
  v_definition TEXT := pg_get_functiondef('public.accept_invitation(uuid)'::REGPROCEDURE);
  v_before CONSTANT TEXT := '  SELECT email::TEXT INTO v_user_email';
BEGIN
  IF array_length(string_to_array(v_definition, v_before), 1) IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'accept_invitation is not the version this migration changes';
  END IF;
  EXECUTE replace(v_definition, v_before, $new$  v_invite.department_ids := ARRAY(
    SELECT d.id
    FROM unnest(v_invite.department_ids) WITH ORDINALITY AS invited(id, place)
    JOIN public.departments d
      ON d.id = invited.id AND d.org_id = v_invite.org_id AND d.archived_at IS NULL
    ORDER BY invited.place
  );

$new$ || v_before);
END;
$migration$;

-- A publish is one transaction over every changed day. Around 3,500 days it
-- passed the API's 8 second limit and nothing was published. PostgREST applies
-- a function's own statement_timeout to the call. The route has 60 seconds, so
-- this leaves it time for the activity log and alerts.
ALTER FUNCTION public.publish_schedule(UUID, DATE, DATE, UUID)
  SET statement_timeout = '45s';
