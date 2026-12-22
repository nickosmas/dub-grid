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
-- The same trigger writes each of those actions to the activity log
-- (`audit_log`), which no request action reached before: the routes never
-- wrote it, and the browser's old writes were refused since migration 056.
-- An expiry and a cancel the database made by itself have no actor, so the
-- log reads them as automatic updates. Requests that ended before this get
-- no rows: the log holds only what was recorded as it happened.
--
-- An expired request is also dated no later than its deadline, so the list
-- and its receipt agree on when it lapsed, on the web and the phone.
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

-- One activity log row for what a request just did, named so the log can
-- read it as a sentence after the people on it are renamed or leave. A
-- reason the database wrote itself ("Auto-approved: ...") is kept apart from
-- a manager's note. Written here rather than by each route, so the hourly
-- expiry, a suspension and every other path that settles a request leave a
-- row too.
CREATE OR REPLACE FUNCTION public.log_shift_request_action(
  p_request public.shift_requests,
  p_action TEXT,
  p_actor UUID,
  p_details JSONB
)
RETURNS VOID
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_requester public.employees;
  v_target public.employees;
  v_note TEXT := NULLIF(btrim(p_request.admin_note), '');
  v_system BOOLEAN;
BEGIN
  SELECT * INTO v_requester FROM public.employees WHERE id = p_request.requester_emp_id;
  IF p_request.target_emp_id IS NOT NULL THEN
    SELECT * INTO v_target FROM public.employees WHERE id = p_request.target_emp_id;
  END IF;
  v_system := v_note ~ '^Auto-(approved|cancelled): ' OR v_note = 'Assigned through the published schedule';

  INSERT INTO public.audit_log (
    org_id, actor_id, actor_email, action, resource_type, resource_id, details,
    impersonation_session_id
  )
  VALUES (
    p_request.org_id,
    p_actor,
    (SELECT email FROM auth.users WHERE id = p_actor),
    p_action,
    'shift_request',
    p_request.id::TEXT,
    jsonb_strip_nulls(jsonb_build_object(
      'type', p_request.type::TEXT,
      'status', p_request.status::TEXT,
      'first_name', v_requester.first_name,
      'last_name', v_requester.last_name,
      'requester_emp_id', p_request.requester_emp_id,
      'target_emp_id', p_request.target_emp_id,
      'target_name', NULLIF(btrim(concat_ws(' ', v_target.first_name, v_target.last_name)), ''),
      'shift_date', p_request.requester_shift_date,
      'target_shift_date', p_request.target_shift_date,
      'open_shift', p_request.type = 'pickup' AND (
        p_request.parent_request_id IS NOT NULL
        OR (p_request.target_emp_id IS NULL AND p_request.status <> 'open')
      ),
      'cover', p_request.type = 'pickup' AND p_request.target_emp_id IS NOT NULL
        AND p_request.absence_type_id IS NOT NULL AND p_request.parent_request_id IS NULL,
      'managerNote', CASE WHEN v_system THEN NULL ELSE v_note END,
      'reason', CASE WHEN v_system THEN v_note END
    )) || p_details,
    (
      SELECT session.session_id
      FROM public.impersonation_sessions AS session
      WHERE session.gridmaster_id = p_actor
        AND session.target_org_id = p_request.org_id
        AND session.ended_at IS NULL
        AND session.expires_at > now()
      ORDER BY session.created_at DESC
      LIMIT 1
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_shift_request_action(public.shift_requests, TEXT, UUID, JSONB)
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
  v_note TEXT := NULLIF(btrim(NEW.admin_note), '');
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
    PERFORM public.log_shift_request_action(
      NEW, 'shift_request.created', COALESCE(v_actor, v_requester_user), '{}'::JSONB
    );
    -- An open shift's volunteer is asked straight to a manager: waiting on
    -- them isn't a step of its own.
    IF NEW.status IN ('open', 'pending_approval') THEN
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

  -- The activity log: a claim of an offered shift, a teammate's answer, a
  -- decision (one the database made as it was asked says so), a cancel (one
  -- the database made by itself has no actor, so it reads as automatic) and
  -- an expiry, which nobody does.
  IF v_kind = 'accepted' AND TG_OP = 'UPDATE' AND OLD.target_emp_id IS NULL THEN
    PERFORM public.log_shift_request_action(
      NEW, 'shift_request.claimed', COALESCE(v_actor, v_target_user), '{}'::JSONB
    );
  ELSIF v_kind IN ('accepted', 'declined') THEN
    PERFORM public.log_shift_request_action(
      NEW, 'shift_request.responded', COALESCE(v_actor, v_target_user),
      jsonb_build_object('accept', v_kind = 'accepted')
    );
  ELSIF v_kind IN ('approved', 'rejected') THEN
    PERFORM public.log_shift_request_action(
      NEW, 'shift_request.resolved', v_actor,
      jsonb_build_object(
        'approved', v_kind = 'approved',
        'automatic', v_kind = 'approved' AND COALESCE(
          v_note ~ '^Auto-approved: ' OR v_note = 'Assigned through the published schedule',
          FALSE
        )
      )
    );
  ELSIF v_kind = 'canceled' THEN
    PERFORM public.log_shift_request_action(
      NEW, 'shift_request.canceled',
      CASE WHEN COALESCE(v_note ~ '^Auto-cancelled: ', FALSE) THEN NULL ELSE v_actor END,
      '{}'::JSONB
    );
  ELSIF v_kind = 'expired' THEN
    PERFORM public.log_shift_request_action(NEW, 'shift_request.expired', NULL, '{}'::JSONB);
  END IF;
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

-- 174 dated an expiry only when it had no answered time, so one a path had
-- stamped with its own run (a sweep hours or days late) said it expired after
-- its shift. A request lapses at its deadline, so turning expired now always
-- dates it no later than that, and those already stored are put right.
CREATE OR REPLACE FUNCTION public.shift_request_expired_at()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SET search_path = 'public'
AS $$
BEGIN
  IF NEW.status = 'expired'
    AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'expired') THEN
    NEW.resolved_at := LEAST(COALESCE(NEW.resolved_at, now()), NEW.expires_at);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.shift_request_expired_at() FROM PUBLIC, anon, authenticated;

UPDATE public.shift_requests
SET resolved_at = expires_at
WHERE status = 'expired' AND resolved_at > expires_at;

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
