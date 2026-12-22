-- 175: Every step a request takes is recorded, with who took it and when.
--
-- A request kept only when it was asked and when it ended, so a swap a
-- teammate accepted said nothing about when, and a past request could not
-- tell its own story. Each change of status now writes a row here, from the
-- request's own trigger, so every path is recorded alike: the app's answers,
-- a manager's decision, the hourly sweeper, a suspension closing requests.
--
-- Kinds: asked, accepted (the teammate said yes), declined (the teammate said
-- no), approved, rejected (a manager said no), canceled, expired. The actor's
-- role is worked out as it happens: the requester, the teammate (target), a
-- manager, or none when nobody acted (the sweeper). Read only by the server,
-- which decides what each viewer may see of a manager's name.
--
-- Existing requests get what is known of them: when they were asked, and how
-- and when they ended. When a teammate accepted an older swap was never kept,
-- so it isn't invented.

SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.shift_request_events (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id            UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  shift_request_id  UUID NOT NULL,
  kind              TEXT NOT NULL CHECK (
    kind IN ('asked', 'accepted', 'declined', 'approved', 'rejected', 'canceled', 'expired')
  ),
  actor_role        TEXT CHECK (actor_role IN ('requester', 'target', 'manager')),
  actor_user_id     UUID,
  at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT shift_request_events_shift_request_id_fkey FOREIGN KEY (org_id, shift_request_id)
    REFERENCES public.shift_requests (org_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_shift_request_events_request
  ON public.shift_request_events (shift_request_id, at);

DROP TRIGGER IF EXISTS trg_refuse_org_id_change ON public.shift_request_events;
CREATE TRIGGER trg_refuse_org_id_change BEFORE UPDATE OF org_id ON public.shift_request_events
  FOR EACH ROW EXECUTE FUNCTION public.refuse_org_id_change();

ALTER TABLE public.shift_request_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shift_request_events FROM anon, authenticated;

-- What a request's status says happened; NULL for one still waiting.
CREATE OR REPLACE FUNCTION public.shift_request_event_kind(
  p_status public.shift_request_status,
  p_admin_user_id UUID,
  p_target_emp_id UUID
)
RETURNS TEXT
LANGUAGE SQL IMMUTABLE
SET search_path = 'public'
AS $$
  SELECT CASE p_status
    WHEN 'pending_approval' THEN 'accepted'
    WHEN 'approved' THEN 'approved'
    -- A teammate's no is written without a manager.
    WHEN 'rejected' THEN CASE
      WHEN p_admin_user_id IS NULL AND p_target_emp_id IS NOT NULL THEN 'declined'
      ELSE 'rejected'
    END
    WHEN 'cancelled' THEN 'canceled'
    WHEN 'expired' THEN 'expired'
    ELSE NULL
  END
$$;

REVOKE ALL ON FUNCTION public.shift_request_event_kind(public.shift_request_status, UUID, UUID)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_shift_request_event()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_requester_user UUID;
  v_target_user UUID;
  v_kind TEXT;
  v_role TEXT;
BEGIN
  SELECT user_id INTO v_requester_user FROM public.employees WHERE id = NEW.requester_emp_id;
  IF NEW.target_emp_id IS NOT NULL THEN
    SELECT user_id INTO v_target_user FROM public.employees WHERE id = NEW.target_emp_id;
  END IF;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.shift_request_events (org_id, shift_request_id, kind, actor_role, actor_user_id, at)
    VALUES (
      NEW.org_id, NEW.id, 'asked',
      CASE
        WHEN v_actor IS NULL OR v_actor = v_requester_user THEN 'requester'
        ELSE 'manager'
      END,
      COALESCE(v_actor, v_requester_user),
      NEW.created_at
    );
    IF NEW.status = 'open' THEN
      RETURN NULL;
    END IF;
  ELSIF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NULL;
  END IF;

  v_kind := public.shift_request_event_kind(NEW.status, NEW.admin_user_id, NEW.target_emp_id);
  IF v_kind IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_kind IN ('approved', 'rejected') THEN
    v_actor := COALESCE(NEW.admin_user_id, v_actor);
    -- Someone who may approve their own request is approved by themselves.
    v_role := CASE
      WHEN v_actor IS NULL THEN NULL
      WHEN v_actor = v_requester_user THEN 'requester'
      ELSE 'manager'
    END;
  ELSIF v_kind = 'expired' THEN
    v_actor := NULL;
    v_role := NULL;
  ELSIF v_actor IS NULL THEN
    v_role := NULL;
  ELSIF v_actor = v_target_user THEN
    v_role := 'target';
  ELSIF v_actor = v_requester_user THEN
    v_role := 'requester';
  ELSE
    v_role := 'manager';
  END IF;

  INSERT INTO public.shift_request_events (org_id, shift_request_id, kind, actor_role, actor_user_id, at)
  VALUES (
    NEW.org_id, NEW.id, v_kind, v_role, v_actor,
    CASE
      WHEN v_kind = 'expired' THEN LEAST(COALESCE(NEW.resolved_at, now()), NEW.expires_at)
      WHEN TG_OP = 'INSERT' THEN COALESCE(NEW.resolved_at, NEW.updated_at, NEW.created_at)
      ELSE now()
    END
  );
  RETURN NULL;
END;
$$;

-- A trigger's function: nobody calls it directly.
REVOKE ALL ON FUNCTION public.record_shift_request_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_record_shift_request_event ON public.shift_requests;
CREATE TRIGGER trg_record_shift_request_event
  AFTER INSERT OR UPDATE OF status ON public.shift_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.record_shift_request_event();

-- What is known of the requests already there: when each was asked, and how
-- and when each that has ended ended.
INSERT INTO public.shift_request_events (org_id, shift_request_id, kind, actor_role, actor_user_id, at)
SELECT request.org_id, request.id, 'asked', 'requester', requester.user_id, request.created_at
FROM public.shift_requests AS request
LEFT JOIN public.employees AS requester ON requester.id = request.requester_emp_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.shift_request_events AS event WHERE event.shift_request_id = request.id
);

INSERT INTO public.shift_request_events (org_id, shift_request_id, kind, actor_role, actor_user_id, at)
SELECT
  request.org_id,
  request.id,
  ended.kind,
  CASE
    WHEN ended.kind IN ('approved', 'rejected') AND request.admin_user_id = requester.user_id THEN 'requester'
    WHEN ended.kind IN ('approved', 'rejected') AND request.admin_user_id IS NOT NULL THEN 'manager'
    WHEN ended.kind = 'declined' THEN 'target'
    ELSE NULL
  END,
  CASE
    WHEN ended.kind IN ('approved', 'rejected') THEN request.admin_user_id
    WHEN ended.kind = 'declined' THEN target.user_id
    ELSE NULL
  END,
  CASE
    WHEN ended.kind = 'expired'
      THEN LEAST(COALESCE(request.resolved_at, request.expires_at), request.expires_at)
    ELSE COALESCE(request.resolved_at, request.updated_at)
  END
FROM public.shift_requests AS request
LEFT JOIN public.employees AS requester ON requester.id = request.requester_emp_id
LEFT JOIN public.employees AS target ON target.id = request.target_emp_id
CROSS JOIN LATERAL (
  SELECT public.shift_request_event_kind(request.status, request.admin_user_id, request.target_emp_id) AS kind
) AS ended
WHERE request.status IN ('approved', 'rejected', 'cancelled', 'expired')
  AND NOT EXISTS (
    SELECT 1 FROM public.shift_request_events AS event
    WHERE event.shift_request_id = request.id AND event.kind = ended.kind
  );
