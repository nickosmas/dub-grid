-- 145: Approving a request records the cells it changed (item 57b).
--
-- An approval publishes at once (030), but only a publish recorded its cells,
-- so "since you last looked" and Highlight changes missed every approval.
-- Each approval now records the published cells it changed, linked to the
-- request and credited to the approver, in the shape a publish uses
-- (schedule_publish_changes), so the app reads both the same way.
--
-- Approvals get their own table rather than a publish_history row. Publish
-- History keeps the last 100 rows per organization and is what tells staff a
-- week is published, so approvals there would push real publishes out sooner
-- and could hide old weeks from staff.
--
-- The cells are the ones approval already settles drafts for
-- (shift_request_published_cells). Each is read before and after the
-- approval and recorded only if its published state changed. Declining
-- records nothing. Rows go with their request and their organization.

SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.shift_request_changes (
  id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id                UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  shift_request_id      UUID NOT NULL,
  approved_by           UUID,
  approved_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  emp_id                UUID NOT NULL,
  date                  DATE NOT NULL,
  kind                  TEXT NOT NULL CHECK (kind IN ('new', 'modified', 'deleted')),
  from_state            JSONB,
  to_state              JSONB,
  from_absence_type_id  BIGINT,
  to_absence_type_id    BIGINT,
  updated_by            UUID,
  from_custom_start     TIME,
  from_custom_end       TIME,
  to_custom_start       TIME,
  to_custom_end         TIME,
  CONSTRAINT shift_request_changes_shift_request_id_fkey FOREIGN KEY (org_id, shift_request_id)
    REFERENCES public.shift_requests (org_id, id) ON DELETE CASCADE,
  CONSTRAINT shift_request_changes_emp_id_fkey FOREIGN KEY (org_id, emp_id)
    REFERENCES public.employees (org_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_shift_request_changes_org_approved
  ON public.shift_request_changes (org_id, approved_at DESC);
CREATE INDEX IF NOT EXISTS idx_shift_request_changes_org_date
  ON public.shift_request_changes (org_id, date);
CREATE INDEX IF NOT EXISTS idx_shift_request_changes_request
  ON public.shift_request_changes (shift_request_id);

DROP TRIGGER IF EXISTS trg_refuse_org_id_change ON public.shift_request_changes;
CREATE TRIGGER trg_refuse_org_id_change BEFORE UPDATE OF org_id ON public.shift_request_changes
  FOR EACH ROW EXECUTE FUNCTION public.refuse_org_id_change();

-- Written only by the approval below; read only by the server, which masks
-- change details and hidden staff the way it does for a publish.
ALTER TABLE public.shift_request_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shift_request_changes FROM anon, authenticated;

-- One row per cell the request touches, with its published state as JSON.
-- A published tombstone ('deleted') reads as no shift, as publish records it.
CREATE OR REPLACE FUNCTION public.shift_request_cell_states(p_request_id UUID)
RETURNS TABLE (
  emp_id UUID,
  shift_date DATE,
  state JSONB,
  absence_type_id BIGINT,
  custom_start TEXT,
  custom_end TEXT
)
LANGUAGE SQL STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT
    cell.emp_id,
    cell.shift_date,
    CASE WHEN COALESCE(published.state_kind, 'deleted') = 'deleted' THEN NULL
      ELSE public.build_schedule_cell_state_json(
        published.state_kind,
        published.shift_ids,
        published.job_ids,
        published.absence_type_id,
        published.custom_start_time,
        published.custom_end_time,
        published.series_id,
        published.from_recurring,
        COALESCE(published.is_mentored_flags, '{}'::BOOLEAN[]),
        p_absence_start_time => published.absence_start_time,
        p_absence_end_time => published.absence_end_time
      )
    END,
    CASE WHEN published.state_kind <> 'deleted' THEN published.absence_type_id END,
    CASE WHEN published.state_kind <> 'deleted' THEN published.custom_start_time END,
    CASE WHEN published.state_kind <> 'deleted' THEN published.custom_end_time END
  FROM public.shift_request_published_cells(p_request_id) AS cell
  LEFT JOIN LATERAL public.get_schedule_cell_snapshot_payload(
    cell.org_id, cell.emp_id, cell.shift_date, 'published'
  ) AS published ON TRUE;
$$;
REVOKE ALL ON FUNCTION public.shift_request_cell_states(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.resolve_shift_request_checked(p_request_id uuid, p_approved boolean, p_note text, p_admin_user_id uuid)
 RETURNS void
 LANGUAGE PLPGSQL
 SECURITY DEFINER
 SET search_path = 'public'
AS $$
DECLARE
  v_request RECORD;
  v_reason TEXT;
  v_cell RECORD;
  v_before JSONB := '[]'::JSONB;
BEGIN
  PERFORM public.refuse_request_outside_session_org(p_request_id);

  IF p_approved THEN
    SELECT org_id, type, requester_emp_id, requester_shift_date, requester_state,
           target_emp_id, target_shift_date, target_state
    INTO v_request
    FROM public.shift_requests
    WHERE id = p_request_id;

    IF FOUND
       AND v_request.type = 'swap'
       AND v_request.target_emp_id IS NOT NULL
       AND v_request.target_shift_date IS NOT NULL
       AND v_request.target_state IS NOT NULL THEN
      v_reason := public.swap_request_conflict(
        v_request.org_id,
        v_request.requester_emp_id,
        v_request.requester_shift_date,
        v_request.requester_state,
        v_request.target_emp_id,
        v_request.target_shift_date,
        v_request.target_state
      );
      IF v_reason IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot approve: %', v_reason;
      END IF;
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(cell)), '[]'::JSONB)
    INTO v_before
    FROM public.shift_request_cell_states(p_request_id) AS cell;
  END IF;

  PERFORM public.resolve_shift_request_unchecked(p_request_id, p_approved, p_note, p_admin_user_id);

  IF p_approved AND EXISTS (
    SELECT 1 FROM public.shift_requests
    WHERE id = p_request_id AND status = 'approved'
  ) THEN
    INSERT INTO public.shift_request_changes (
      org_id, shift_request_id, approved_by, emp_id, date, kind, from_state, to_state,
      from_absence_type_id, to_absence_type_id, updated_by,
      from_custom_start, from_custom_end, to_custom_start, to_custom_end
    )
    SELECT
      v_request.org_id,
      p_request_id,
      p_admin_user_id,
      after.emp_id,
      after.shift_date,
      CASE
        WHEN before.state IS NULL THEN 'new'
        WHEN after.state IS NULL THEN 'deleted'
        ELSE 'modified'
      END,
      before.state,
      after.state,
      before.absence_type_id,
      after.absence_type_id,
      p_admin_user_id,
      -- The first segment's time, as publish keeps it (092).
      NULLIF(split_part(COALESCE(before.custom_start, ''), '|', 1), '')::TIME,
      NULLIF(split_part(COALESCE(before.custom_end, ''), '|', 1), '')::TIME,
      NULLIF(split_part(COALESCE(after.custom_start, ''), '|', 1), '')::TIME,
      NULLIF(split_part(COALESCE(after.custom_end, ''), '|', 1), '')::TIME
    FROM public.shift_request_cell_states(p_request_id) AS after
    LEFT JOIN jsonb_to_recordset(v_before) AS before(
      emp_id UUID, shift_date DATE, state JSONB, absence_type_id BIGINT,
      custom_start TEXT, custom_end TEXT
    ) ON before.emp_id = after.emp_id AND before.shift_date = after.shift_date
    WHERE before.state IS DISTINCT FROM after.state;

    FOR v_cell IN
      SELECT * FROM public.shift_request_published_cells(p_request_id)
      ORDER BY emp_id, shift_date
    LOOP
      PERFORM public.discard_schedule_cell_draft_internal(
        v_cell.org_id, v_cell.emp_id, v_cell.shift_date, p_admin_user_id
      );
    END LOOP;
  END IF;
END;
$$;
