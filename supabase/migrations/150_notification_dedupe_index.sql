-- 150: The alert dedupe reads an index (F-143).
--
-- hasExistingNotification asks whether an organization already has an alert
-- of one type for one subject (org_id, type, metadata key). Every
-- notifications index leads with user_id, so each ask scanned the whole table;
-- the hourly crons and the Stripe webhook ask once per row. The index narrows
-- it to the organization's alerts of that type. Organization-less rows
-- (security alerts) are never deduped this way, so they stay out.

CREATE INDEX IF NOT EXISTS idx_notifications_org_type
  ON public.notifications (org_id, type)
  WHERE org_id IS NOT NULL;
