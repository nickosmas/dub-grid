-- 167: Smaller server data costs (F-149).
--
-- A person's activity matches audit rows by details->>'employeeId' beside the
-- indexed resource and targetUserId branches; without an index that branch
-- scanned the organization's whole log.
CREATE INDEX IF NOT EXISTS idx_audit_log_details_employee
  ON public.audit_log ((details ->> 'employeeId'))
  WHERE (details ->> 'employeeId') IS NOT NULL;

-- The alert facets read the caller's alerts once instead of five times.
CREATE OR REPLACE FUNCTION public.get_notification_facets()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH mine AS MATERIALIZED (
    SELECT read_at, archived_at, category, priority
      FROM notifications
     WHERE user_id = (SELECT auth.uid())
       AND channel = 'in_app'
       AND (org_id = (SELECT public.caller_org_id()) OR org_id IS NULL)
  )
  SELECT jsonb_build_object(
    'totalInbox', (SELECT COUNT(*) FILTER (WHERE archived_at IS NULL)::INTEGER FROM mine),
    'totalUnread', (
      SELECT COUNT(*) FILTER (WHERE read_at IS NULL AND archived_at IS NULL)::INTEGER FROM mine
    ),
    'totalArchived', (SELECT COUNT(*) FILTER (WHERE archived_at IS NOT NULL)::INTEGER FROM mine),
    'byCategory', COALESCE((
      SELECT jsonb_object_agg(COALESCE(category, 'uncategorized'), c)
      FROM (
        SELECT category, COUNT(*)::INTEGER AS c FROM mine
         WHERE archived_at IS NULL
         GROUP BY category
      ) t
    ), '{}'::jsonb),
    'byPriority', COALESCE((
      SELECT jsonb_object_agg(priority, c)
      FROM (
        SELECT priority, COUNT(*)::INTEGER AS c FROM mine
         WHERE archived_at IS NULL
         GROUP BY priority
      ) t
    ), '{}'::jsonb)
  );
$function$;
