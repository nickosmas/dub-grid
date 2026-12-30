-- 207: Nobody decides their own request, and a yes is final.
--
-- The API accepted answers that belong to somebody else:
-- 1. Someone who approves requests could approve their own, and could decline
--    one they had already accepted or claimed. The open shift a call-off left
--    is nobody's own request, so whoever called off may still decide a claim.
-- 2. Someone asked to swap or cover, who is also an Admin, could cancel the
--    request instead of answering it.
-- 3. Whoever called off a shift could cancel the open shift it left, which was
--    never their request.
--
-- Automatic approvals call resolve_shift_request_checked themselves, so these
-- rules never reach them.
CREATE OR REPLACE FUNCTION public.refuse_deciding_own_shift_request(
  p_request_id UUID,
  p_action TEXT
)
RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_request RECORD;
  v_asked BOOLEAN;
  v_was_asked BOOLEAN;
BEGIN
  -- Held to the end of the action, so the people on it can't change in between.
  SELECT requester_emp_id, target_emp_id, parent_request_id
    INTO v_request
    FROM public.shift_requests
   WHERE id = p_request_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_asked := EXISTS (
    SELECT 1 FROM public.employees
     WHERE id = v_request.requester_emp_id AND user_id = auth.uid()
  );
  v_was_asked := EXISTS (
    SELECT 1 FROM public.employees
     WHERE id = v_request.target_emp_id AND user_id = auth.uid()
  );

  IF p_action IN ('approve', 'decline') AND v_asked AND v_request.parent_request_id IS NULL THEN
    RAISE EXCEPTION 'You can''t answer your own request.' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'decline' AND v_was_asked THEN
    RAISE EXCEPTION 'You already said yes to this request.' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'cancel' AND v_was_asked AND NOT v_asked THEN
    RAISE EXCEPTION 'Only the person who asked can cancel this request.' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'cancel' AND v_asked AND v_request.parent_request_id IS NOT NULL THEN
    RAISE EXCEPTION 'You called off this shift, so you can''t cancel its open shift.'
      USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.refuse_deciding_own_shift_request(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.resolve_shift_request(
  p_request_id UUID,
  p_approved BOOLEAN,
  p_note TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  PERFORM public.refuse_gridmaster_outside_org(public.shift_request_org_id(p_request_id));
  -- Before anything about the request is read or said (126).
  PERFORM public.refuse_request_outside_session_org(p_request_id);
  PERFORM public.refuse_deciding_own_shift_request(
    p_request_id, CASE WHEN p_approved THEN 'approve' ELSE 'decline' END
  );
  PERFORM public.resolve_shift_request_unguarded(p_request_id, p_approved, p_note);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_shift_request(
  p_request_id UUID,
  p_emp_id UUID,
  p_note TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  PERFORM public.refuse_gridmaster_outside_org(public.shift_request_org_id(p_request_id));
  PERFORM public.refuse_request_outside_session_org(p_request_id);
  PERFORM public.refuse_deciding_own_shift_request(p_request_id, 'cancel');
  PERFORM public.cancel_shift_request_unguarded(p_request_id, p_emp_id, p_note);
END;
$$;
