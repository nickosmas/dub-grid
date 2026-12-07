-- 160: Changes are recorded per shift (item 65b, owner 2026-12-07).
--
-- A publish, an approval and leaving the grid each record a person's day as
-- one row, before and after. Readers then had to guess which shift on the day
-- changed, and an approval's outcome landed on every shift of the day. Now:
--
-- * Each recorded day carries every shift's key (159) in its before and
--   after, stamped by the writer while the keys are still on the snapshots.
-- * Every recorded day is split into schedule_shift_changes: one row per
--   shift or absence that was added, removed or changed, with the item
--   before and after, and for an approval the part that shift played (given,
--   taken, called off). A trigger on each record table writes them, so every
--   writer present and future produces them.
-- * History is stamped once: walking each day's records newest first from
--   its live keys, each older record takes the keys of the shifts it shares
--   with the next. Records from before 159 were never keyed, so this pairs
--   them by shift, job and slot, the rule readers used until now.
--
-- The day records stay: What changed, alerts and email read days.

-- A stored day state with each shift's key, in slot order.
CREATE OR REPLACE FUNCTION public.cell_state_with_shift_keys(p_state JSONB, p_keys UUID[])
RETURNS JSONB
LANGUAGE SQL
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_state IS NULL
      OR p_keys IS NULL
      OR jsonb_typeof(p_state -> 'segments') IS DISTINCT FROM 'array'
      OR jsonb_array_length(p_state -> 'segments') = 0
    THEN p_state
    ELSE jsonb_set(p_state, '{segments}', (
      SELECT COALESCE(jsonb_agg(
        CASE
          WHEN p_keys[s.slot] IS NULL THEN s.seg
          ELSE s.seg || jsonb_build_object('shiftKey', p_keys[s.slot])
        END
        ORDER BY s.slot
      ), '[]'::JSONB)
      FROM (
        SELECT e.seg, row_number() OVER (ORDER BY (e.seg ->> 'position')::INTEGER, e.ord) AS slot
        FROM jsonb_array_elements(p_state -> 'segments') WITH ORDINALITY AS e(seg, ord)
      ) s
    ))
  END;
$$;

-- The keys of a stored snapshot's shifts, in slot order.
CREATE OR REPLACE FUNCTION public.cell_snapshot_shift_keys(
  p_org_id UUID,
  p_emp_id UUID,
  p_date DATE,
  p_snapshot_kind TEXT
)
RETURNS UUID[]
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(array_agg(seg.shift_key ORDER BY seg.position), '{}'::UUID[])
  FROM public.schedule_cells c
  JOIN public.schedule_cell_snapshots s
    ON s.cell_id = c.id AND s.snapshot_kind = p_snapshot_kind
  JOIN public.schedule_cell_segments seg ON seg.snapshot_id = s.id
  WHERE c.org_id = p_org_id AND c.emp_id = p_emp_id AND c.date = p_date;
$$;

-- What a day state holds: each shift (with its own times) and its absence.
CREATE OR REPLACE FUNCTION public.cell_state_items(p_state JSONB)
RETURNS TABLE (item TEXT, shift_key UUID, slot INTEGER, payload JSONB)
LANGUAGE SQL
IMMUTABLE
SET search_path = public
AS $$
  SELECT
    'shift',
    NULLIF(s.seg ->> 'shiftKey', '')::UUID,
    s.slot::INTEGER,
    jsonb_build_object(
      'shiftId', s.seg -> 'shiftId',
      'jobId', s.seg -> 'jobId',
      'isMentored', COALESCE((s.seg ->> 'isMentored')::BOOLEAN, FALSE),
      'start', public.schedule_custom_time_at(p_state ->> 'customStartTime', s.slot::INTEGER),
      'end', public.schedule_custom_time_at(p_state ->> 'customEndTime', s.slot::INTEGER)
    )
  FROM (
    SELECT e.seg, row_number() OVER (ORDER BY (e.seg ->> 'position')::INTEGER, e.ord) AS slot
    FROM jsonb_array_elements(
      CASE
        WHEN p_state ->> 'kind' = 'worked' AND jsonb_typeof(p_state -> 'segments') = 'array'
          THEN p_state -> 'segments'
        ELSE '[]'::JSONB
      END
    ) WITH ORDINALITY AS e(seg, ord)
  ) s
  UNION ALL
  SELECT
    'absence',
    NULL,
    NULL,
    jsonb_build_object(
      'absenceTypeId', (p_state ->> 'absenceTypeId')::BIGINT,
      'scope', CASE WHEN p_state ->> 'kind' = 'worked' THEN 'restOfDay' ELSE 'allDay' END,
      'start', NULLIF(p_state ->> 'absenceStartTime', ''),
      'end', NULLIF(p_state ->> 'absenceEndTime', '')
    )
  WHERE p_state ->> 'kind' IN ('worked', 'absence')
    AND NULLIF(p_state ->> 'absenceTypeId', '') IS NOT NULL;
$$;

-- One row per shift or absence that differs between two day states. A shift
-- is the same shift when its key is; a shift stored without one never pairs.
CREATE OR REPLACE FUNCTION public.cell_item_changes(p_from JSONB, p_to JSONB)
RETURNS TABLE (item TEXT, shift_key UUID, kind TEXT, from_item JSONB, to_item JSONB)
LANGUAGE SQL
IMMUTABLE
SET search_path = public
AS $$
  WITH f AS (
    SELECT i.*, CASE
      WHEN i.item = 'absence' THEN 'absence'
      WHEN i.shift_key IS NOT NULL THEN i.shift_key::TEXT
      ELSE 'before-' || i.slot
    END AS pair
    FROM public.cell_state_items(p_from) i
  ),
  t AS (
    SELECT i.*, CASE
      WHEN i.item = 'absence' THEN 'absence'
      WHEN i.shift_key IS NOT NULL THEN i.shift_key::TEXT
      ELSE 'after-' || i.slot
    END AS pair
    FROM public.cell_state_items(p_to) i
  )
  SELECT
    COALESCE(f.item, t.item),
    COALESCE(f.shift_key, t.shift_key),
    CASE WHEN f.payload IS NULL THEN 'added' WHEN t.payload IS NULL THEN 'removed' ELSE 'changed' END,
    f.payload,
    t.payload
  FROM f
  FULL JOIN t ON f.pair = t.pair
  WHERE f.payload IS DISTINCT FROM t.payload;
$$;

-- A change per shift belongs to its day's record in the same organization
-- (124's org-bound references).
CREATE UNIQUE INDEX IF NOT EXISTS schedule_publish_changes_org_id_id_key
  ON public.schedule_publish_changes (org_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS shift_request_changes_org_id_id_key
  ON public.shift_request_changes (org_id, id);

CREATE TABLE public.schedule_shift_changes (
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id             UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  publish_change_id  BIGINT,
  request_change_id  BIGINT,
  emp_id             UUID NOT NULL,
  date               DATE NOT NULL,
  item               TEXT NOT NULL CHECK (item IN ('shift', 'absence')),
  shift_key          UUID,
  kind               TEXT NOT NULL CHECK (kind IN ('added', 'removed', 'changed')),
  from_item          JSONB,
  to_item            JSONB,
  request_role       TEXT CHECK (request_role IN ('given', 'taken', 'called_off')),
  CONSTRAINT schedule_shift_changes_one_source
    CHECK ((publish_change_id IS NULL) <> (request_change_id IS NULL)),
  CONSTRAINT schedule_shift_changes_role_on_requests
    CHECK (request_role IS NULL OR request_change_id IS NOT NULL),
  CONSTRAINT schedule_shift_changes_publish_change_id_fkey FOREIGN KEY (org_id, publish_change_id)
    REFERENCES public.schedule_publish_changes (org_id, id) ON DELETE CASCADE,
  CONSTRAINT schedule_shift_changes_request_change_id_fkey FOREIGN KEY (org_id, request_change_id)
    REFERENCES public.shift_request_changes (org_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_schedule_shift_changes_publish_change
  ON public.schedule_shift_changes (publish_change_id) WHERE publish_change_id IS NOT NULL;
CREATE INDEX idx_schedule_shift_changes_request_change
  ON public.schedule_shift_changes (request_change_id) WHERE request_change_id IS NOT NULL;
CREATE INDEX idx_schedule_shift_changes_org_emp_date
  ON public.schedule_shift_changes (org_id, emp_id, date);
CREATE INDEX idx_schedule_shift_changes_shift_key
  ON public.schedule_shift_changes (shift_key) WHERE shift_key IS NOT NULL;

DROP TRIGGER IF EXISTS trg_refuse_org_id_change ON public.schedule_shift_changes;
CREATE TRIGGER trg_refuse_org_id_change BEFORE UPDATE OF org_id ON public.schedule_shift_changes
  FOR EACH ROW EXECUTE FUNCTION public.refuse_org_id_change();

-- Read by the server alone, which masks details and hidden staff as it does
-- for the day records.
ALTER TABLE public.schedule_shift_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schedule_shift_changes FROM anon, authenticated;

-- The part a shift played in an approval: the shift that arrived was taken,
-- the one that left was given (or called off), and a call-off's absence is
-- the call-off itself.
CREATE OR REPLACE FUNCTION public.shift_change_request_role(
  p_request_type TEXT,
  p_item TEXT,
  p_kind TEXT
)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_item = 'shift' AND p_kind = 'added' THEN 'taken'
    WHEN p_item = 'shift' AND p_kind = 'removed' AND p_request_type = 'calloff' THEN 'called_off'
    WHEN p_item = 'shift' AND p_kind = 'removed' THEN 'given'
    WHEN p_item = 'absence' AND p_kind <> 'removed' AND p_request_type = 'calloff' THEN 'called_off'
  END;
$$;

CREATE OR REPLACE FUNCTION public.record_shift_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request_type TEXT;
BEGIN
  IF TG_TABLE_NAME = 'schedule_publish_changes' THEN
    IF COALESCE(NEW.from_state ->> 'type', NEW.to_state ->> 'type') = 'note' THEN
      RETURN NULL;
    END IF;
    INSERT INTO public.schedule_shift_changes (
      org_id, publish_change_id, emp_id, date, item, shift_key, kind, from_item, to_item
    )
    SELECT NEW.org_id, NEW.id, NEW.emp_id, NEW.date, c.item, c.shift_key, c.kind, c.from_item, c.to_item
    FROM public.cell_item_changes(NEW.from_state, NEW.to_state) c;
  ELSE
    SELECT sr.type::TEXT INTO v_request_type
    FROM public.shift_requests sr
    WHERE sr.id = NEW.shift_request_id;
    INSERT INTO public.schedule_shift_changes (
      org_id, request_change_id, emp_id, date, item, shift_key, kind, from_item, to_item,
      request_role
    )
    SELECT NEW.org_id, NEW.id, NEW.emp_id, NEW.date, c.item, c.shift_key, c.kind, c.from_item,
           c.to_item, public.shift_change_request_role(v_request_type, c.item, c.kind)
    FROM public.cell_item_changes(NEW.from_state, NEW.to_state) c;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_record_shift_changes ON public.schedule_publish_changes;
CREATE TRIGGER trg_record_shift_changes
  AFTER INSERT ON public.schedule_publish_changes
  FOR EACH ROW EXECUTE FUNCTION public.record_shift_changes();

DROP TRIGGER IF EXISTS trg_record_shift_changes ON public.shift_request_changes;
CREATE TRIGGER trg_record_shift_changes
  AFTER INSERT ON public.shift_request_changes
  FOR EACH ROW EXECUTE FUNCTION public.record_shift_changes();

REVOKE ALL ON FUNCTION public.cell_snapshot_shift_keys(UUID, UUID, DATE, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_shift_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cell_state_with_shift_keys(JSONB, UUID[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cell_state_items(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cell_item_changes(JSONB, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.shift_change_request_role(TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;

-- The writers stamp each shift's key while the snapshots still hold them.
-- Bodies as in 154, 116 and 145, with the states keyed.

CREATE OR REPLACE FUNCTION public.publish_schedule_unguarded(p_org_id uuid, p_start_date date, p_end_date date, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = 'public'
AS $$
DECLARE
  v_changes JSONB[] := '{}'::JSONB[];
  v_change_count INTEGER := 0;
  v_history_id UUID;
  v_note_new INTEGER := 0;
  v_note_deleted INTEGER := 0;
  v_actor_id UUID := COALESCE(auth.uid(), p_actor_id);
  v_is_gridmaster BOOLEAN := FALSE;
  v_org_role public.org_role := 'user'::public.org_role;
  r RECORD;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: missing actor identity';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = v_actor_id
      AND platform_role = 'gridmaster'
  )
  INTO v_is_gridmaster;

  SELECT COALESCE(
    (
      SELECT cm.org_role
      FROM public.organization_memberships cm
      WHERE cm.user_id = v_actor_id
        AND cm.org_id = p_org_id
        AND cm.archived_at IS NULL
      LIMIT 1
    ),
    'user'::public.org_role
  )
  INTO v_org_role;

  IF NOT (
    v_is_gridmaster
    OR v_org_role::TEXT IN ('super_admin', 'admin')
  ) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to publish schedule';
  END IF;

  -- Enforce canPublishSchedule for admins (super_admin and gridmaster bypass)
  IF v_org_role::TEXT = 'admin' AND NOT v_is_gridmaster THEN
    IF NOT COALESCE(
      (SELECT (cm.admin_permissions->>'canPublishSchedule')::BOOLEAN
       FROM public.organization_memberships cm
       WHERE cm.user_id = v_actor_id
         AND cm.org_id = p_org_id
         AND cm.archived_at IS NULL),
      FALSE
    ) THEN
      RAISE EXCEPTION 'Unauthorized: you do not have permission to publish the schedule';
    END IF;
  END IF;

  -- Advisory lock prevents concurrent publishes for same org
  PERFORM pg_advisory_xact_lock(hashtext('publish_schedule_' || p_org_id::TEXT));

  -- Capture draft changes from canonical schedule cells and promote them.
  FOR r IN
    SELECT
      c.id AS cell_id,
      c.emp_id,
      c.date,
      c.series_id,
      c.from_recurring,
      c.focus_area_id,
      c.updated_by,
      draft.state_kind AS draft_state_kind,
      draft.absence_type_id AS draft_absence_type_id,
      draft.custom_start_time AS draft_custom_start,
      draft.custom_end_time AS draft_custom_end,
      draft.shift_ids AS draft_shift_ids,
      draft.job_ids AS draft_job_ids,
      draft.is_mentored_flags AS draft_is_mentored_flags,
      draft.absence_start_time AS draft_absence_start,
      draft.absence_end_time AS draft_absence_end,
      published.state_kind AS published_state_kind,
      published.absence_type_id AS published_absence_type_id,
      published.custom_start_time AS published_custom_start,
      published.custom_end_time AS published_custom_end,
      published.shift_ids AS published_shift_ids,
      published.job_ids AS published_job_ids,
      published.is_mentored_flags AS published_is_mentored_flags,
      published.absence_start_time AS published_absence_start,
      published.absence_end_time AS published_absence_end
    FROM (
      SELECT c.*
      FROM public.schedule_cells c
      WHERE c.org_id = p_org_id
        AND c.date >= p_start_date
        AND c.date <= p_end_date
        AND EXISTS (
          SELECT 1 FROM public.schedule_cell_snapshots d
          WHERE d.cell_id = c.id AND d.org_id = c.org_id AND d.snapshot_kind = 'draft'
        )
      OFFSET 0
    ) c
    JOIN LATERAL public.get_schedule_cell_snapshot_payload(
      p_org_id,
      c.emp_id,
      c.date,
      'draft'
    ) AS draft ON TRUE
    LEFT JOIN LATERAL public.get_schedule_cell_snapshot_payload(
      p_org_id,
      c.emp_id,
      c.date,
      'published'
    ) AS published ON TRUE
    -- Same order discard_schedule_drafts takes its locks in. Without it the
    -- scan returned cells in date order while the discard locked them by id,
    -- so two overlapping ranges running at once took the same rows in
    -- opposite orders and Postgres killed one with a deadlock (reproduced on
    -- two connections, SQLSTATE 40P01). No data was ever lost; the caller
    -- just saw a 500 instead of waiting its turn.
    ORDER BY c.id
  LOOP
    -- A draft that matches its published snapshot (an edit that was undone
    -- before publishing) changes nothing: recording it made the history say
    -- "1 edited", tinted the cell in the change overlay with nothing to show,
    -- and told the employee their shift was changed. Drop the draft and move on.
    IF r.draft_state_kind <> 'deleted'
      AND r.published_state_kind IS NOT DISTINCT FROM r.draft_state_kind
      AND r.published_absence_type_id IS NOT DISTINCT FROM r.draft_absence_type_id
      AND r.published_custom_start IS NOT DISTINCT FROM r.draft_custom_start
      AND r.published_custom_end IS NOT DISTINCT FROM r.draft_custom_end
      AND r.published_absence_start IS NOT DISTINCT FROM r.draft_absence_start
      AND r.published_absence_end IS NOT DISTINCT FROM r.draft_absence_end
      AND COALESCE(r.published_shift_ids, '{}'::BIGINT[]) = COALESCE(r.draft_shift_ids, '{}'::BIGINT[])
      AND COALESCE(r.published_job_ids, '{}'::BIGINT[]) = COALESCE(r.draft_job_ids, '{}'::BIGINT[])
      AND COALESCE(r.published_is_mentored_flags, '{}'::BOOLEAN[]) = COALESCE(r.draft_is_mentored_flags, '{}'::BOOLEAN[])
    THEN
      DELETE FROM public.schedule_cell_snapshots
      WHERE cell_id = r.cell_id
        AND snapshot_kind = 'draft';
      CONTINUE;
    END IF;

    v_change_count := v_change_count + 1;
    v_changes := array_append(v_changes, jsonb_build_object(
      'empId', r.emp_id,
      'date', r.date,
      'kind', CASE
        WHEN r.draft_state_kind = 'deleted' THEN 'deleted'
        WHEN r.published_state_kind IS NULL THEN 'new'
        ELSE 'modified'
      END,
      'fromState', CASE
        WHEN r.published_state_kind IS NULL THEN NULL
        ELSE public.cell_state_with_shift_keys(
          public.build_schedule_cell_state_json(
          r.published_state_kind,
          r.published_shift_ids,
          r.published_job_ids,
          r.published_absence_type_id,
          r.published_custom_start,
          r.published_custom_end,
          r.series_id,
          r.from_recurring,
          COALESCE(r.published_is_mentored_flags, '{}'::BOOLEAN[]),
          p_absence_start_time => r.published_absence_start,
          p_absence_end_time => r.published_absence_end
        ),
          public.cell_snapshot_shift_keys(p_org_id, r.emp_id, r.date, 'published')
        )
      END,
      'toState', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE public.cell_state_with_shift_keys(
          public.build_schedule_cell_state_json(
          r.draft_state_kind,
          r.draft_shift_ids,
          r.draft_job_ids,
          r.draft_absence_type_id,
          r.draft_custom_start,
          r.draft_custom_end,
          r.series_id,
          r.from_recurring,
          COALESCE(r.draft_is_mentored_flags, '{}'::BOOLEAN[]),
          p_absence_start_time => r.draft_absence_start,
          p_absence_end_time => r.draft_absence_end
        ),
          public.cell_snapshot_shift_keys(p_org_id, r.emp_id, r.date, 'draft')
        )
      END,
      'fromAbsenceTypeId', r.published_absence_type_id,
      'toAbsenceTypeId', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE r.draft_absence_type_id
      END,
      'updatedBy', r.updated_by,
      'fromCustomStart', r.published_custom_start,
      'fromCustomEnd', r.published_custom_end,
      'toCustomStart', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE r.draft_custom_start
      END,
      'toCustomEnd', CASE
        WHEN r.draft_state_kind = 'deleted' THEN NULL
        ELSE r.draft_custom_end
      END
    ));

    IF r.draft_state_kind = 'deleted' THEN
      DELETE FROM public.schedule_cells
      WHERE id = r.cell_id;
    ELSE
      PERFORM public.write_schedule_cell_snapshot_internal(
        p_org_id,
        r.emp_id,
        r.date,
        'published',
        r.draft_state_kind,
        COALESCE(r.draft_shift_ids, '{}'::BIGINT[]),
        COALESCE(r.draft_job_ids, '{}'::BIGINT[]),
        r.draft_absence_type_id,
        r.draft_custom_start,
        r.draft_custom_end,
        r.series_id,
        r.from_recurring,
        r.focus_area_id,
        NULL,
        v_actor_id,
        COALESCE(r.draft_is_mentored_flags, '{}'::BOOLEAN[]),
        p_absence_start_time => r.draft_absence_start,
        p_absence_end_time => r.draft_absence_end
      );

      DELETE FROM public.schedule_cell_snapshots
      WHERE cell_id = r.cell_id
        AND snapshot_kind = 'draft';

      PERFORM public.prune_empty_schedule_cell(r.cell_id);
    END IF;
  END LOOP;

  -- Count note changes
  SELECT COUNT(*) INTO v_note_new FROM public.schedule_notes
  WHERE org_id = p_org_id AND date >= p_start_date AND date <= p_end_date AND status = 'draft';
  SELECT COUNT(*) INTO v_note_deleted FROM public.schedule_notes
  WHERE org_id = p_org_id AND date >= p_start_date AND date <= p_end_date AND status = 'draft_deleted';

  v_change_count := v_change_count + v_note_new + v_note_deleted;

  -- Insert publish_history record
  INSERT INTO public.publish_history (org_id, published_by, start_date, end_date, change_count)
  VALUES (p_org_id, v_actor_id, p_start_date, p_end_date, v_change_count)
  RETURNING id INTO v_history_id;

  -- Explode the in-memory changes array into one row per changed cell.
  INSERT INTO public.schedule_publish_changes (
    publish_history_id, org_id, emp_id, date, kind, from_state, to_state,
    from_absence_type_id, to_absence_type_id, updated_by,
    from_custom_start, from_custom_end, to_custom_start, to_custom_end
  )
  SELECT
    v_history_id,
    p_org_id,
    (c->>'empId')::UUID,
    (c->>'date')::DATE,
    c->>'kind',
    c->'fromState',
    c->'toState',
    NULLIF(c->>'fromAbsenceTypeId', '')::BIGINT,
    NULLIF(c->>'toAbsenceTypeId', '')::BIGINT,
    NULLIF(c->>'updatedBy', '')::UUID,
    -- Snapshot times are pipe-delimited per segment ("07:00|15:00" for a
    -- double shift). These TIME columns are a legacy summary the client only
    -- reads when a change carries no state JSON, so keep the first segment's
    -- time rather than failing the whole publish on the delimiter.
    NULLIF(split_part(COALESCE(c->>'fromCustomStart', ''), '|', 1), '')::TIME,
    NULLIF(split_part(COALESCE(c->>'fromCustomEnd', ''), '|', 1), '')::TIME,
    NULLIF(split_part(COALESCE(c->>'toCustomStart', ''), '|', 1), '')::TIME,
    NULLIF(split_part(COALESCE(c->>'toCustomEnd', ''), '|', 1), '')::TIME
  FROM unnest(v_changes) AS c;

  -- Notes: draft → published
  UPDATE public.schedule_notes
  SET status = 'published', updated_at = NOW()
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND status = 'draft';

  -- Notes: finalize deletions
  DELETE FROM public.schedule_notes
  WHERE org_id = p_org_id
    AND date >= p_start_date AND date <= p_end_date
    AND status = 'draft_deleted';

  -- Purge old history (keep last 100 per org)
  DELETE FROM public.publish_history
  WHERE org_id = p_org_id
    AND id NOT IN (
      SELECT id FROM public.publish_history
      WHERE org_id = p_org_id
      ORDER BY published_at DESC
      LIMIT 100
    );

  RETURN v_history_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.clear_schedule_for_departed_employee(
  p_emp_id UUID,
  p_actor_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id UUID;
  v_today DATE;
  v_until DATE;
  v_away_type BIGINT;
  v_off_grid BOOLEAN;
  v_actor_id UUID := COALESCE(auth.uid(), p_actor_id);
  v_changes JSONB := '[]'::JSONB;
  v_first DATE;
  v_last DATE;
  v_note_count INTEGER := 0;
  v_history_id UUID;
  v_today_started BOOLEAN := FALSE;
  v_started BOOLEAN;
  r RECORD;
  p RECORD;
BEGIN
  SELECT
    e.org_id,
    (now() AT TIME ZONE o.timezone)::DATE,
    CASE WHEN e.status = 'inactive' AND e.archived_at IS NULL THEN e.away_until END,
    CASE WHEN e.status = 'inactive' AND e.archived_at IS NULL THEN e.away_absence_type_id END,
    e.archived_at IS NOT NULL
      OR e.status = 'removed'
      OR (e.status = 'inactive' AND e.away_until IS NULL)
  INTO v_org_id, v_today, v_until, v_away_type, v_off_grid
  FROM public.employees e
  JOIN public.organizations o ON o.id = e.org_id
  WHERE e.id = p_emp_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_off_grid := v_off_grid AND v_actor_id IS NOT NULL;

  -- Publish's lock comes before the cell locks, as it does in publish, so a
  -- publish running at the same time waits instead of deadlocking.
  IF v_off_grid THEN
    PERFORM pg_advisory_xact_lock(hashtext('publish_schedule_' || v_org_id::TEXT));
  END IF;

  -- Id order, as publish_schedule and discard_schedule_drafts lock cells.
  FOR r IN
    SELECT
      c.id,
      c.date,
      c.series_id,
      c.from_recurring,
      EXISTS (
        SELECT 1
        FROM public.schedule_cell_snapshots s
        WHERE s.cell_id = c.id
          AND s.snapshot_kind = 'published'
      ) AS has_published,
      (
        SELECT s.state_kind
        FROM public.schedule_cell_snapshots s
        WHERE s.cell_id = c.id
          AND s.snapshot_kind = 'draft'
      ) AS draft_state
    FROM public.schedule_cells c
    WHERE c.org_id = v_org_id
      AND c.emp_id = p_emp_id
      AND (v_until IS NULL OR c.date < v_until)
      AND (
        c.date >= v_today
        OR EXISTS (
          SELECT 1
          FROM public.schedule_cell_snapshots s
          WHERE s.cell_id = c.id
            AND s.snapshot_kind = 'draft'
        )
        OR NOT EXISTS (
          SELECT 1
          FROM public.schedule_cell_snapshots s
          WHERE s.cell_id = c.id
            AND s.snapshot_kind = 'published'
        )
      )
      -- A day already holding their away absence (100) keeps it.
      AND NOT (
        v_away_type IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.schedule_cell_snapshots s
          WHERE s.cell_id = c.id
            AND s.state_kind = 'absence'
            AND s.absence_type_id = v_away_type
            AND s.absence_start_time IS NULL
            AND (
              s.snapshot_kind = 'draft'
              OR NOT EXISTS (
                SELECT 1
                FROM public.schedule_cell_snapshots d
                WHERE d.cell_id = c.id
                  AND d.snapshot_kind = 'draft'
              )
            )
        )
      )
    ORDER BY c.id
    FOR UPDATE OF c
  LOOP
    v_started := FALSE;
    IF r.has_published AND r.date >= v_today THEN
      SELECT *
      INTO p
      FROM public.get_schedule_cell_snapshot_payload(v_org_id, p_emp_id, r.date, 'published');

      v_started := r.date = v_today AND public.schedule_day_has_started(
        v_org_id,
        r.date,
        p.state_kind,
        p.shift_ids,
        p.job_ids,
        p.custom_start_time,
        p.custom_end_time,
        p.absence_start_time,
        p.absence_end_time
      );
    END IF;

    IF NOT r.has_published THEN
      DELETE FROM public.schedule_cells
      WHERE id = r.id;
    ELSIF v_started THEN
      -- Today, already under way: it stays published, with its notes and draft.
      v_today_started := TRUE;
    ELSIF r.date >= v_today AND v_off_grid THEN
      -- The change row publish_schedule_unguarded (092) writes for a removal.
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'date', r.date,
        'fromState', public.cell_state_with_shift_keys(
          public.build_schedule_cell_state_json(
          p.state_kind,
          p.shift_ids,
          p.job_ids,
          p.absence_type_id,
          p.custom_start_time,
          p.custom_end_time,
          r.series_id,
          r.from_recurring,
          COALESCE(p.is_mentored_flags, '{}'::BOOLEAN[]),
          p_absence_start_time => p.absence_start_time,
          p_absence_end_time => p.absence_end_time
        ),
          public.cell_snapshot_shift_keys(v_org_id, p_emp_id, r.date, 'published')
        ),
        'fromAbsenceTypeId', p.absence_type_id,
        'fromCustomStart', p.custom_start_time,
        'fromCustomEnd', p.custom_end_time
      ));
      v_first := LEAST(v_first, r.date);
      v_last := GREATEST(v_last, r.date);

      DELETE FROM public.schedule_cells
      WHERE id = r.id;
    ELSIF r.date >= v_today THEN
      IF r.draft_state IS DISTINCT FROM 'deleted' THEN
        UPDATE public.schedule_cells
        SET version = version + 1,
            updated_by = v_actor_id,
            updated_at = now()
        WHERE id = r.id;

        PERFORM public.sync_schedule_cell_snapshot(
          r.id, v_org_id, 'draft', 'deleted', NULL, NULL, NULL,
          '{}'::BIGINT[], '{}'::BIGINT[], '{}'::BOOLEAN[]
        );
      END IF;
    ELSIF r.draft_state IS NOT NULL AND r.draft_state <> 'deleted' THEN
      DELETE FROM public.schedule_cell_snapshots
      WHERE cell_id = r.id
        AND snapshot_kind = 'draft';
    END IF;
  END LOOP;

  IF v_off_grid THEN
    -- Their notes ahead go now too. Left to 064's trigger, a published note
    -- would only be marked for removal at the next publish.
    WITH gone AS (
      DELETE FROM public.schedule_notes
      WHERE org_id = v_org_id
        AND emp_id = p_emp_id
        AND (date > v_today OR (date = v_today AND NOT v_today_started))
      RETURNING status
    )
    SELECT COUNT(*) FILTER (WHERE status IN ('published', 'draft_deleted'))
    INTO v_note_count
    FROM gone;
  END IF;

  IF jsonb_array_length(v_changes) > 0 THEN
    INSERT INTO public.publish_history (org_id, published_by, start_date, end_date, change_count)
    VALUES (v_org_id, v_actor_id, v_first, v_last, jsonb_array_length(v_changes) + v_note_count)
    RETURNING id INTO v_history_id;

    INSERT INTO public.schedule_publish_changes (
      publish_history_id, org_id, emp_id, date, kind, from_state, to_state,
      from_absence_type_id, to_absence_type_id, updated_by,
      from_custom_start, from_custom_end, to_custom_start, to_custom_end
    )
    SELECT
      v_history_id,
      v_org_id,
      p_emp_id,
      (c->>'date')::DATE,
      'deleted',
      c->'fromState',
      NULL,
      NULLIF(c->>'fromAbsenceTypeId', '')::BIGINT,
      NULL,
      v_actor_id,
      -- The first segment's time, as publish keeps it (092).
      NULLIF(split_part(COALESCE(c->>'fromCustomStart', ''), '|', 1), '')::TIME,
      NULLIF(split_part(COALESCE(c->>'fromCustomEnd', ''), '|', 1), '')::TIME,
      NULL,
      NULL
    FROM jsonb_array_elements(v_changes) AS c;

    -- Publish keeps the last 100 per organization.
    DELETE FROM public.publish_history
    WHERE org_id = v_org_id
      AND id NOT IN (
        SELECT id FROM public.publish_history
        WHERE org_id = v_org_id
        ORDER BY published_at DESC
        LIMIT 100
      );
  END IF;

  IF v_until IS NULL THEN
    UPDATE public.recurring_shifts
    SET archived_at = now(), updated_by = v_actor_id, updated_at = now()
    WHERE org_id = v_org_id
      AND emp_id = p_emp_id
      AND archived_at IS NULL;
  END IF;

  UPDATE public.shift_series
  SET archived_at = now(), updated_by = v_actor_id, updated_at = now()
  WHERE org_id = v_org_id
    AND emp_id = p_emp_id
    AND archived_at IS NULL
    AND (v_until IS NULL OR end_date < v_until);

  UPDATE public.shift_requests
  SET status = 'expired', resolved_at = now(), updated_at = now()
  WHERE org_id = v_org_id
    AND (requester_emp_id = p_emp_id OR target_emp_id = p_emp_id)
    AND status IN ('open', 'pending_approval')
    AND (v_until IS NULL OR LEAST(requester_shift_date, target_shift_date) < v_until);
END;
$$;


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
      ELSE public.cell_state_with_shift_keys(
          public.build_schedule_cell_state_json(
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
      ),
          public.cell_snapshot_shift_keys(cell.org_id, cell.emp_id, cell.shift_date, 'published')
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



-- A keyed day state as the reference match_cell_shift_keys (159) reads.
CREATE OR REPLACE FUNCTION public.cell_state_key_reference(p_state JSONB)
RETURNS JSONB
LANGUAGE SQL
IMMUTABLE
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'key', i.shift_key,
      'shiftId', i.payload -> 'shiftId',
      'jobId', i.payload -> 'jobId',
      'mentored', i.payload -> 'isMentored',
      'start', i.payload ->> 'start',
      'end', i.payload ->> 'end',
      'position', i.slot - 1
    )
    ORDER BY i.slot
  ), '[]'::JSONB)
  FROM public.cell_state_items(p_state) i
  WHERE i.item = 'shift' AND i.shift_key IS NOT NULL;
$$;

-- A day state keyed against a reference: each shift takes the key of the
-- reference shift it matches, and the rest new ones.
CREATE OR REPLACE FUNCTION public.cell_state_keyed_from(p_state JSONB, p_reference JSONB)
RETURNS JSONB
LANGUAGE SQL
VOLATILE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_state IS NULL OR p_state ->> 'kind' IS DISTINCT FROM 'worked' THEN p_state
    ELSE public.cell_state_with_shift_keys(
      p_state,
      public.match_cell_shift_keys(
        COALESCE(p_reference, '[]'::JSONB),
        ARRAY(
          SELECT (i.payload ->> 'shiftId')::BIGINT FROM public.cell_state_items(p_state) i
          WHERE i.item = 'shift' ORDER BY i.slot
        ),
        ARRAY(
          SELECT (i.payload ->> 'jobId')::BIGINT FROM public.cell_state_items(p_state) i
          WHERE i.item = 'shift' ORDER BY i.slot
        ),
        ARRAY(
          SELECT (i.payload ->> 'isMentored')::BOOLEAN FROM public.cell_state_items(p_state) i
          WHERE i.item = 'shift' ORDER BY i.slot
        ),
        p_state ->> 'customStartTime',
        p_state ->> 'customEndTime'
      )
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.cell_state_keyed_from(JSONB, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cell_state_key_reference(JSONB) FROM PUBLIC, anon, authenticated;

-- History: each day's records, newest first, keyed from the live day back.
DO $$
DECLARE
  v_cell RECORD;
  v_record RECORD;
  v_reference JSONB;
  v_to JSONB;
  v_from JSONB;
BEGIN
  FOR v_cell IN
    SELECT DISTINCT org_id, emp_id, date FROM (
      SELECT org_id, emp_id, date FROM public.schedule_publish_changes
      WHERE COALESCE(from_state ->> 'type', to_state ->> 'type') IS DISTINCT FROM 'note'
      UNION
      SELECT org_id, emp_id, date FROM public.shift_request_changes
    ) days
  LOOP
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'key', seg.shift_key,
        'shiftId', seg.shift_id,
        'jobId', seg.job_id,
        'mentored', COALESCE(seg.is_mentored, FALSE),
        'start', public.schedule_custom_time_at(s.custom_start_time, seg.position + 1),
        'end', public.schedule_custom_time_at(s.custom_end_time, seg.position + 1),
        'position', seg.position
      )
      ORDER BY seg.position
    ), '[]'::JSONB)
    INTO v_reference
    FROM public.schedule_cells c
    JOIN public.schedule_cell_snapshots s ON s.cell_id = c.id AND s.snapshot_kind = 'published'
    JOIN public.schedule_cell_segments seg ON seg.snapshot_id = s.id
    WHERE c.org_id = v_cell.org_id AND c.emp_id = v_cell.emp_id AND c.date = v_cell.date;

    FOR v_record IN
      SELECT 'publish' AS source, pc.id, pc.from_state, pc.to_state, ph.published_at AS recorded_at
      FROM public.schedule_publish_changes pc
      JOIN public.publish_history ph ON ph.id = pc.publish_history_id
      WHERE pc.org_id = v_cell.org_id AND pc.emp_id = v_cell.emp_id AND pc.date = v_cell.date
        AND COALESCE(pc.from_state ->> 'type', pc.to_state ->> 'type') IS DISTINCT FROM 'note'
      UNION ALL
      SELECT 'request', rc.id, rc.from_state, rc.to_state, rc.approved_at
      FROM public.shift_request_changes rc
      WHERE rc.org_id = v_cell.org_id AND rc.emp_id = v_cell.emp_id AND rc.date = v_cell.date
      ORDER BY recorded_at DESC, id DESC
    LOOP
      v_to := public.cell_state_keyed_from(v_record.to_state, v_reference);
      v_from := public.cell_state_keyed_from(
        v_record.from_state,
        CASE
          WHEN v_to ->> 'kind' = 'worked' THEN public.cell_state_key_reference(v_to)
          ELSE v_reference
        END
      );
      IF v_record.source = 'publish' THEN
        UPDATE public.schedule_publish_changes
        SET from_state = v_from, to_state = v_to
        WHERE id = v_record.id;
      ELSE
        UPDATE public.shift_request_changes
        SET from_state = v_from, to_state = v_to
        WHERE id = v_record.id;
      END IF;
      v_reference := public.cell_state_key_reference(v_from);
    END LOOP;
  END LOOP;
END;
$$;

INSERT INTO public.schedule_shift_changes (
  org_id, publish_change_id, emp_id, date, item, shift_key, kind, from_item, to_item
)
SELECT pc.org_id, pc.id, pc.emp_id, pc.date, c.item, c.shift_key, c.kind, c.from_item, c.to_item
FROM public.schedule_publish_changes pc
CROSS JOIN LATERAL public.cell_item_changes(pc.from_state, pc.to_state) c
WHERE COALESCE(pc.from_state ->> 'type', pc.to_state ->> 'type') IS DISTINCT FROM 'note';

INSERT INTO public.schedule_shift_changes (
  org_id, request_change_id, emp_id, date, item, shift_key, kind, from_item, to_item, request_role
)
SELECT rc.org_id, rc.id, rc.emp_id, rc.date, c.item, c.shift_key, c.kind, c.from_item, c.to_item,
       public.shift_change_request_role(sr.type::TEXT, c.item, c.kind)
FROM public.shift_request_changes rc
JOIN public.shift_requests sr ON sr.id = rc.shift_request_id
CROSS JOIN LATERAL public.cell_item_changes(rc.from_state, rc.to_state) c;
