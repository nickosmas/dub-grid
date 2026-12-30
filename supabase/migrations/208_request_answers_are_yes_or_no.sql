-- 208: An answer to a shift request is yes or no.
--
-- With neither, a manager's answer counted as an approval that skipped the swap
-- checks and the record of what changed, and a teammate's counted as a no. The
-- app always sends one or the other; only a direct call could leave it out.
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
  IF p_approved IS NULL THEN
    RAISE EXCEPTION 'Answer the request with yes or no.' USING ERRCODE = '22004';
  END IF;
  PERFORM public.refuse_gridmaster_outside_org(public.shift_request_org_id(p_request_id));
  -- Before anything about the request is read or said (126).
  PERFORM public.refuse_request_outside_session_org(p_request_id);
  PERFORM public.refuse_deciding_own_shift_request(
    p_request_id, CASE WHEN p_approved THEN 'approve' ELSE 'decline' END
  );
  PERFORM public.resolve_shift_request_unguarded(p_request_id, p_approved, p_note);
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_to_shift_request(
  p_request_id UUID,
  p_emp_id UUID,
  p_accept BOOLEAN
)
RETURNS VOID
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'Answer the request with yes or no.' USING ERRCODE = '22004';
  END IF;
  PERFORM public.refuse_gridmaster_outside_org(public.shift_request_org_id(p_request_id));
  PERFORM public.refuse_request_outside_session_org(p_request_id);
  PERFORM public.refuse_acting_for_another_employee(
    public.shift_request_org_id(p_request_id), p_emp_id
  );
  PERFORM public.respond_to_shift_request_unguarded(p_request_id, p_emp_id, p_accept);
END;
$$;
