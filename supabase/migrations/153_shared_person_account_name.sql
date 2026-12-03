-- 153: Admins no longer write profiles directly (F-209).
--
-- Each organization's staff record is its own; the account name (profiles:
-- emails, My profile, activity-log names) is the person's, and a manager's
-- rename reaches it only while the person belongs to that organization alone
-- (owner, 2026-12-02). The server applies that rule and writes profiles with
-- the service role. admin_profiles_update let an admin's own token rename any
-- profile whose home organization was theirs, shared person or not, and
-- nothing in the apps uses it, so it goes. Gridmasters keep their policies.

DROP POLICY IF EXISTS admin_profiles_update ON public.profiles;
