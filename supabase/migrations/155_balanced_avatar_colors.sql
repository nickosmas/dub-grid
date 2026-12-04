-- 155: Each staff member keeps a balanced avatar color (owner, 2026-12-03).
--
-- Avatars took their color from a hash of the person's id, which put about 18
-- of a 24-person team on a color someone else had. Each staff row now stores
-- avatar_color, an index into the 24-color palette B2 in
-- packages/design-tokens/src/avatar-tone.ts (AVATAR_PALETTE_SIZE). The
-- palette may restyle an entry but never reorder or remove one, and the 24
-- below changes only with it.
--
-- A new row gets the color the fewest of its organization's staff have,
-- counting everyone but Offboarded people (status 'removed'), so 24 staff
-- get 24 colors. Ties go to the tied color nearest an offset hashed from the
-- row's id, so equal counts don't all start at the first color. A value the
-- insert supplies is kept: the Test Sandbox clone copies its source's colors.
--
-- The trigger sorts after trg_employees_assign_number, which locks the
-- organization row, so concurrent inserts into one organization count one
-- after another, and a multi-row insert sees the rows before it.
--
-- Existing staff are colored once, per organization in creation order,
-- stepping through the palette by 5 (coprime with 24) from an offset hashed
-- from the organization's id, so people added together land in different
-- color families. Offboarded staff are numbered last, so the people on the
-- roster are as even as the palette allows. The backfill runs with the
-- table's user triggers disabled: it is not an edit, so it bumps no
-- updated_at or updated_by, runs none of the status or schedule triggers, and
-- broadcasts nothing; each app reads the new colors on its next load.

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS avatar_color SMALLINT
    CONSTRAINT employees_avatar_color_in_palette CHECK (avatar_color BETWEEN 0 AND 23);

CREATE OR REPLACE FUNCTION public.assign_employee_avatar_color()
RETURNS TRIGGER
LANGUAGE PLPGSQL SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_offset INTEGER;
BEGIN
  IF NEW.avatar_color IS NOT NULL THEN
    RETURN NEW;
  END IF;

  v_offset := mod(abs(hashtext(NEW.id::TEXT)::BIGINT), 24)::INTEGER;

  SELECT palette.color INTO NEW.avatar_color
  FROM generate_series(0, 23) AS palette(color)
  LEFT JOIN (
    SELECT e.avatar_color, count(*) AS holders
    FROM public.employees e
    WHERE e.org_id = NEW.org_id
      AND e.status <> 'removed'
      AND e.avatar_color IS NOT NULL
    GROUP BY e.avatar_color
  ) used ON used.avatar_color = palette.color
  ORDER BY coalesce(used.holders, 0), mod(palette.color - v_offset + 24, 24)
  LIMIT 1;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_employee_avatar_color() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_employees_avatar_color
  BEFORE INSERT ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_employee_avatar_color();

ALTER TABLE public.employees DISABLE TRIGGER USER;

WITH ranked AS (
  SELECT
    e.id,
    row_number() OVER (
      PARTITION BY e.org_id
      ORDER BY (e.status = 'removed'), e.created_at, e.id
    ) - 1 AS position,
    mod(abs(hashtext(e.org_id::TEXT)::BIGINT), 24) AS org_offset
  FROM public.employees e
)
UPDATE public.employees e
SET avatar_color = mod(ranked.org_offset + ranked.position * 5, 24)
FROM ranked
WHERE ranked.id = e.id;

ALTER TABLE public.employees ENABLE TRIGGER USER;

ALTER TABLE public.employees ALTER COLUMN avatar_color SET NOT NULL;

-- Colleagues see each other's avatars, so the color is readable wherever a
-- name is (036 grants employee columns one by one).
GRANT SELECT (avatar_color) ON public.employees TO authenticated;

-- The People directory reads its rows from get_org_directory, so it returns
-- each staff row's color too; members without a staff row and pending
-- invitations have none. Adding an output column changes the return type,
-- so the function is dropped and recreated with 081's body and grant.
DROP FUNCTION public.get_org_directory(UUID, INT, INT);

CREATE OR REPLACE FUNCTION public.get_org_directory(
  p_org_id UUID,
  p_limit INT DEFAULT 50,
  p_offset INT DEFAULT 0
)
RETURNS TABLE (
  person_id               TEXT,
  source                  TEXT,
  employee_id             UUID,
  employee_number         INTEGER,
  user_id                 UUID,
  first_name              TEXT,
  last_name               TEXT,
  email                   TEXT,
  phone                   TEXT,
  employee_status         TEXT,
  org_role                TEXT,
  has_app_access          BOOLEAN,
  focus_area_ids          BIGINT[],
  certification_id        BIGINT,
  role_ids                BIGINT[],
  seniority               INTEGER,
  last_sign_in_at         TIMESTAMPTZ,
  invitation_status       TEXT,
  scheduled_department_ids BIGINT[],
  scheduled_dept_admin_ids BIGINT[],
  management_department_ids BIGINT[],
  management_dept_admin_ids BIGINT[],
  membership_updated_at TIMESTAMPTZ,
  membership_admin_permissions JSONB,
  avatar_color            SMALLINT
)
LANGUAGE PLPGSQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_hidden UUID[] := public.hidden_internal_user_ids();
BEGIN
  IF NOT (
    -- Trusted backend path: API routes authorize the caller via
    -- requireOrgPermissions, then invoke this through the service-role client
    -- (where auth.uid()/JWT org claims are absent). Direct authenticated callers
    -- must still be a gridmaster or a super_admin/admin of the target org.
    (auth.jwt() ->> 'role') = 'service_role'
    OR public.is_gridmaster()
    OR (
      public.caller_org_id() = p_org_id
      AND public.caller_org_role() IN ('super_admin', 'admin')
    )
  ) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN QUERY

  -- All employees, enriched with management membership or pending employee-linked invite.
  SELECT
    e.id::TEXT AS person_id,
    'employee'::TEXT AS source,
    e.id AS employee_id,
    e.employee_number,
    e.user_id AS user_id,
    e.first_name,
    e.last_name,
    COALESCE(NULLIF(e.email, ''), au.email::TEXT, emp_inv.email, '') AS email,
    COALESCE(NULLIF(e.phone, ''), cm.phone, emp_inv.phone, '') AS phone,
    e.status::TEXT AS employee_status,
    COALESCE(cm.org_role::TEXT, emp_inv.role_to_assign::TEXT, NULL) AS org_role,
    (cm.user_id IS NOT NULL) AS has_app_access,
    e.focus_area_ids,
    e.certification_id,
    e.role_ids,
    e.seniority,
    au.last_sign_in_at,
    emp_inv.invitation_status,
    COALESCE(e.department_ids, '{}'::BIGINT[]) AS scheduled_department_ids,
    COALESCE(e.dept_admin_ids, '{}'::BIGINT[]) AS scheduled_dept_admin_ids,
    COALESCE(cm.department_ids, emp_inv.department_ids, '{}'::BIGINT[]) AS management_department_ids,
    COALESCE(cm.dept_admin_ids, emp_inv.dept_admin_ids, '{}'::BIGINT[]) AS management_dept_admin_ids,
    cm.updated_at AS membership_updated_at,
    cm.admin_permissions AS membership_admin_permissions,
    e.avatar_color
  FROM public.employees e
  LEFT JOIN public.organization_memberships cm
    ON cm.user_id = e.user_id AND cm.org_id = p_org_id AND cm.archived_at IS NULL
  LEFT JOIN auth.users au
    ON au.id = e.user_id
  LEFT JOIN LATERAL (
    SELECT
      inv.email,
      COALESCE(inv.phone, '') AS phone,
      inv.role_to_assign,
      inv.department_ids,
      inv.dept_admin_ids,
      CASE
        WHEN inv.expires_at < NOW() THEN 'expired'
        ELSE 'pending'
      END AS invitation_status
    FROM public.invitations inv
    WHERE inv.employee_id = e.id
      AND inv.org_id = p_org_id
      AND inv.accepted_at IS NULL
      AND inv.revoked_at IS NULL
    ORDER BY inv.created_at DESC
    LIMIT 1
  ) emp_inv ON TRUE
  WHERE e.org_id = p_org_id
    AND e.archived_at IS NULL
    AND (e.user_id IS NULL OR NOT e.user_id = ANY (v_hidden))

  UNION ALL

  -- Active org members without a linked employee.
  SELECT
    ('u:' || cm2.user_id::TEXT) AS person_id,
    'user_only'::TEXT AS source,
    NULL::UUID AS employee_id,
    NULL::INTEGER AS employee_number,
    cm2.user_id AS user_id,
    p.first_name,
    p.last_name,
    au2.email::TEXT AS email,
    COALESCE(cm2.phone, '') AS phone,
    NULL::TEXT AS employee_status,
    cm2.org_role::TEXT AS org_role,
    TRUE AS has_app_access,
    '{}'::BIGINT[] AS focus_area_ids,
    NULL::BIGINT AS certification_id,
    '{}'::BIGINT[] AS role_ids,
    NULL::INTEGER AS seniority,
    au2.last_sign_in_at,
    NULL::TEXT AS invitation_status,
    '{}'::BIGINT[] AS scheduled_department_ids,
    '{}'::BIGINT[] AS scheduled_dept_admin_ids,
    cm2.department_ids AS management_department_ids,
    cm2.dept_admin_ids AS management_dept_admin_ids,
    cm2.updated_at AS membership_updated_at,
    cm2.admin_permissions AS membership_admin_permissions,
    NULL::SMALLINT AS avatar_color
  FROM public.organization_memberships cm2
  JOIN public.profiles p ON p.id = cm2.user_id
  JOIN auth.users au2 ON au2.id = cm2.user_id
  WHERE cm2.org_id = p_org_id
    AND cm2.archived_at IS NULL
    AND NOT cm2.user_id = ANY (v_hidden)
    AND NOT EXISTS (
      SELECT 1 FROM public.employees emp
      WHERE emp.user_id = cm2.user_id
        AND emp.org_id = p_org_id
    )

  UNION ALL

  -- Pending app-only invitations with management assignments.
  SELECT
    ('inv:' || inv3.id::TEXT) AS person_id,
    'pending_invite'::TEXT AS source,
    NULL::UUID AS employee_id,
    NULL::INTEGER AS employee_number,
    NULL::UUID AS user_id,
    COALESCE(inv3.first_name, '') AS first_name,
    COALESCE(inv3.last_name, '') AS last_name,
    inv3.email,
    COALESCE(inv3.phone, '') AS phone,
    NULL::TEXT AS employee_status,
    inv3.role_to_assign::TEXT AS org_role,
    FALSE AS has_app_access,
    '{}'::BIGINT[] AS focus_area_ids,
    NULL::BIGINT AS certification_id,
    '{}'::BIGINT[] AS role_ids,
    NULL::INTEGER AS seniority,
    NULL::TIMESTAMPTZ AS last_sign_in_at,
    CASE WHEN inv3.expires_at < NOW() THEN 'expired' ELSE 'pending' END AS invitation_status,
    '{}'::BIGINT[] AS scheduled_department_ids,
    '{}'::BIGINT[] AS scheduled_dept_admin_ids,
    inv3.department_ids AS management_department_ids,
    inv3.dept_admin_ids AS management_dept_admin_ids,
    NULL::TIMESTAMPTZ AS membership_updated_at,
    NULL::JSONB AS membership_admin_permissions,
    NULL::SMALLINT AS avatar_color
  FROM public.invitations inv3
  WHERE inv3.org_id = p_org_id
    AND inv3.employee_id IS NULL
    AND inv3.accepted_at IS NULL
    AND inv3.revoked_at IS NULL

  ORDER BY seniority NULLS LAST, first_name, last_name
  LIMIT p_limit OFFSET p_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.get_org_directory(UUID, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_org_directory(UUID, INT, INT) TO authenticated, service_role;
