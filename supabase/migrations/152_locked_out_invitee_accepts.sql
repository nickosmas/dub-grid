-- 152: Someone who can't enter any organization accepts an invitation (F-229).
--
-- Accepting needs a session, and the sign-in hook refuses one to a person
-- suspended or offboarded everywhere they belong: the new membership doesn't
-- exist until they accept, so the hook's fallback (127) finds nothing. For
-- that person alone, the invitation link carries them through: the server
-- accepts on their behalf, and their next sign-in lands in the new
-- organization. Joining grants nothing until they sign in with their password.
--
-- A person who can enter an organization signs in and accepts as before, and
-- an account disabled across the platform is never carried through.

CREATE OR REPLACE FUNCTION public.accept_invitation_while_locked_out(p_token UUID)
RETURNS JSONB
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_email TEXT;
  v_uid   UUID;
BEGIN
  SELECT email INTO v_email
  FROM public.invitations
  WHERE token = p_token
    AND accepted_at IS NULL
    AND revoked_at IS NULL
    AND expires_at >= NOW();
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  SELECT u.id INTO v_uid
  FROM auth.users AS u
  JOIN public.profiles AS p ON p.id = u.id
  WHERE lower(u.email) = lower(v_email)
    AND p.deactivated_at IS NULL
    AND p.terminated_at IS NULL;
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'INVITATION_INVALID';
  END IF;

  -- The same organizations the hook would let them into (127).
  IF EXISTS (
    SELECT 1
    FROM public.organization_memberships AS membership
    JOIN public.organizations AS organization ON organization.id = membership.org_id
    WHERE membership.user_id = v_uid
      AND membership.archived_at IS NULL
      AND organization.archived_at IS NULL
      AND organization.suspended_at IS NULL
      AND organization.workspace_kind <> 'sandbox'
      AND NOT EXISTS (
        SELECT 1
        FROM public.employees AS employee
        WHERE employee.org_id = membership.org_id
          AND employee.user_id = v_uid
          AND (employee.suspended_at IS NOT NULL OR employee.status = 'removed')
      )
  ) THEN
    RAISE EXCEPTION 'SIGN_IN_TO_ACCEPT';
  END IF;

  -- accept_invitation reads the invitee from the request's claims; these hold
  -- for this transaction only.
  PERFORM set_config('request.jwt.claim.sub', v_uid::TEXT, true);
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_uid, 'role', 'authenticated')::TEXT,
    true
  );
  RETURN public.accept_invitation(p_token) || jsonb_build_object('user_id', v_uid);
END;
$$;

REVOKE ALL ON FUNCTION public.accept_invitation_while_locked_out(UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_invitation_while_locked_out(UUID) TO service_role;
