-- Requests run until their shift starts, and a teammate can take back a yes
-- until a manager approves it (owner, 2026-12-24).
--
-- 1. A request used to end 72 hours after it was asked, or at its shift's
--    start if that came first, so asking weeks ahead gave people three days to
--    answer. It now ends only when its shift starts; a swap ends when the
--    earlier of its two shifts does.
-- 2. Someone who claimed a shift or accepted a request had no way back while a
--    manager decided. withdraw_shift_request_answer gives them one: a claimed
--    shift goes back up for others, and a swap or a cover closes. The step is
--    recorded as 'withdrawn', in the request's history and the activity log.

-- When a request about this shift ends: at its start, or, for a shift with no
-- set hours, at the end of its day where the organization is.
CREATE OR REPLACE FUNCTION public.shift_request_ends_at(
  p_org_id UUID,
  p_shift_date DATE,
  p_state JSONB
) RETURNS TIMESTAMPTZ
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT COALESCE(
    public.shift_request_starts_at(p_org_id, p_shift_date, p_state),
    (p_shift_date + 1)::TIMESTAMP AT TIME ZONE COALESCE(
      (SELECT timezone FROM public.organizations WHERE id = p_org_id), 'UTC'
    )
  );
$$;
REVOKE ALL ON FUNCTION public.shift_request_ends_at(UUID, DATE, JSONB)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.shift_request_expires_at_shift_start()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  -- LEAST skips a NULL: the other shift of a request that isn't a swap. The
  -- table requires expiry after creation.
  NEW.expires_at := GREATEST(
    LEAST(
      NEW.expires_at,
      public.shift_request_ends_at(NEW.org_id, NEW.requester_shift_date, NEW.requester_state),
      CASE WHEN NEW.type = 'swap' THEN
        public.shift_request_ends_at(NEW.org_id, NEW.target_shift_date, NEW.target_state)
      END
    ),
    NEW.created_at + INTERVAL '1 second'
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.shift_request_expires_at_shift_start()
  FROM PUBLIC, anon, authenticated;

-- No limit of its own: the trigger brings it down to the shift.
ALTER TABLE public.shift_requests ALTER COLUMN expires_at SET DEFAULT 'infinity';

-- Requests still waiting run until their shift too. One already out of time
-- stays that way for the sweeper to close.
UPDATE public.shift_requests
SET expires_at = GREATEST(
  LEAST(
    public.shift_request_ends_at(org_id, requester_shift_date, requester_state),
    CASE WHEN type = 'swap' THEN
      public.shift_request_ends_at(org_id, target_shift_date, target_state)
    END
  ),
  created_at + INTERVAL '1 second'
)
WHERE status IN ('open', 'pending_approval')
  AND expires_at > now();

ALTER TABLE public.shift_request_events DROP CONSTRAINT shift_request_events_kind_check;
ALTER TABLE public.shift_request_events ADD CONSTRAINT shift_request_events_kind_check
  CHECK (kind IN (
    'asked', 'accepted', 'declined', 'claim_declined', 'withdrawn', 'approved', 'rejected',
    'canceled', 'expired'
  ));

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
  v_ended public.shift_requests;
BEGIN
  SELECT user_id INTO v_requester_user FROM public.employees WHERE id = NEW.requester_emp_id;
  IF NEW.target_emp_id IS NOT NULL THEN
    SELECT user_id INTO v_target_user FROM public.employees WHERE id = NEW.target_emp_id;
  END IF;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.shift_request_events (org_id, shift_request_id, kind, actor_role, actor_user_id, target_emp_id, at)
    VALUES (
      NEW.org_id, NEW.id, 'asked',
      CASE
        WHEN v_actor IS NULL OR v_actor = v_requester_user THEN 'requester'
        ELSE 'manager'
      END,
      COALESCE(v_actor, v_requester_user),
      NEW.target_emp_id,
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

  -- A claim is over and the shift is open again: a manager declined it, or
  -- the claimer backed out. The row no longer names who claimed it, so the
  -- step does.
  IF TG_OP = 'UPDATE' AND NEW.status = 'open' AND OLD.status = 'pending_approval'
    AND OLD.target_emp_id IS NOT NULL AND NEW.target_emp_id IS NULL THEN
    v_ended := NEW;
    v_ended.target_emp_id := OLD.target_emp_id;
    IF NEW.admin_user_id IS NOT NULL THEN
      INSERT INTO public.shift_request_events (org_id, shift_request_id, kind, actor_role, actor_user_id, target_emp_id, at)
      VALUES (
        NEW.org_id, NEW.id, 'claim_declined', 'manager', NEW.admin_user_id, OLD.target_emp_id, now()
      );
      PERFORM public.log_shift_request_action(
        v_ended, 'shift_request.resolved', NEW.admin_user_id,
        jsonb_build_object('approved', FALSE, 'claim', TRUE)
      );
    ELSE
      INSERT INTO public.shift_request_events (org_id, shift_request_id, kind, actor_role, actor_user_id, target_emp_id, at)
      VALUES (NEW.org_id, NEW.id, 'withdrawn', 'target', v_actor, OLD.target_emp_id, now());
      PERFORM public.log_shift_request_action(
        v_ended, 'shift_request.withdrawn', v_actor, jsonb_build_object('claim', TRUE)
      );
    END IF;
    RETURN NULL;
  END IF;

  -- The teammate who had said yes ended it: they backed out.
  IF TG_OP = 'UPDATE' AND NEW.status = 'cancelled' AND OLD.status = 'pending_approval'
    AND v_actor IS NOT NULL AND v_actor = v_target_user
    AND v_actor IS DISTINCT FROM v_requester_user
    AND NOT COALESCE(v_note ~ '^Auto-cancelled: ', FALSE) THEN
    INSERT INTO public.shift_request_events (org_id, shift_request_id, kind, actor_role, actor_user_id, target_emp_id, at)
    VALUES (NEW.org_id, NEW.id, 'withdrawn', 'target', v_actor, NEW.target_emp_id, now());
    PERFORM public.log_shift_request_action(
      NEW, 'shift_request.withdrawn', v_actor, '{}'::JSONB
    );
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
  ELSIF v_kind = 'expired'
    OR (v_kind = 'canceled' AND COALESCE(v_note ~ '^Auto-cancelled: ', FALSE)) THEN
    -- Nobody did it: time ran out, or an approval made it impossible.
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

  INSERT INTO public.shift_request_events (org_id, shift_request_id, kind, actor_role, actor_user_id, target_emp_id, at)
  VALUES (
    NEW.org_id, NEW.id, v_kind, v_role, v_actor, NEW.target_emp_id,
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
      NEW, 'shift_request.canceled', v_actor, '{}'::JSONB
    );
  ELSIF v_kind = 'expired' THEN
    PERFORM public.log_shift_request_action(NEW, 'shift_request.expired', NULL, '{}'::JSONB);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.record_shift_request_event() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.withdraw_shift_request_answer(
  p_request_id UUID,
  p_emp_id UUID
) RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_request public.shift_requests;
BEGIN
  PERFORM public.refuse_gridmaster_outside_org(public.shift_request_org_id(p_request_id));
  PERFORM public.refuse_request_outside_session_org(p_request_id);

  SELECT * INTO v_request
  FROM public.shift_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;

  -- Only the person who said yes takes it back, never someone for them.
  IF v_request.target_emp_id IS DISTINCT FROM p_emp_id
     OR NOT EXISTS (
       SELECT 1 FROM public.employees
       WHERE id = p_emp_id AND org_id = v_request.org_id AND user_id = auth.uid()
     ) THEN
    RAISE EXCEPTION 'Unauthorized: only the person who accepted can back out';
  END IF;

  IF v_request.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'Request is not pending approval (status: %)', v_request.status;
  END IF;

  IF v_request.expires_at < now() THEN
    RAISE EXCEPTION 'Request has expired';
  END IF;

  -- A claim has no shift of its own on the request, so its shift goes back up
  -- for anyone, as when a manager declines the claim.
  IF v_request.type = 'pickup' AND v_request.target_state IS NULL THEN
    UPDATE public.shift_requests
    SET status = 'open',
        target_emp_id = NULL,
        target_shift_date = NULL,
        admin_user_id = NULL,
        admin_note = NULL,
        resolved_at = NULL,
        updated_at = now()
    WHERE id = p_request_id;
    RETURN;
  END IF;

  UPDATE public.shift_requests
  SET status = 'cancelled', resolved_at = now(), updated_at = now()
  WHERE id = p_request_id;
END;
$$;
REVOKE ALL ON FUNCTION public.withdraw_shift_request_answer(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_shift_request_answer(UUID, UUID) TO authenticated;
