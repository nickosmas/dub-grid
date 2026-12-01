-- 151: Policies ask who the caller is once per query, not once per row (F-141).
--
-- caller_org_id(), is_gridmaster(), caller_org_role(), auth.uid() and
-- check_admin_permission('<permission>') sat bare in policy expressions, so
-- Postgres ran them for every row it checked, and each reads membership
-- tables. Measured on the seeded database, a signed-in Super Admin's 90-day
-- grid read (schedule_cells with their snapshots and segments, 667 rows) took
-- 797 ms; with each call wrapped as (SELECT ...), which Postgres evaluates once
-- as an InitPlan, it took 10 ms and returned the same rows.
--
-- Every helper wrapped is STABLE and takes no argument from the row, so the
-- answer is the same once or per row. Calls that take the row
-- (is_own_sandbox_org(organization.id), check_admin_permission_for_org(..., org_id))
-- are left as they are. Each statement below is the policy's own expression,
-- read from the schema at 150, with only those calls wrapped.

ALTER POLICY admin_delete_absence_types ON public.absence_types
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))));

ALTER POLICY admin_insert_absence_types ON public.absence_types
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))));

ALTER POLICY admin_update_absence_types ON public.absence_types
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_absence_types ON public.absence_types
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_absence_types ON public.absence_types
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY authenticated_insert_audit_log ON public.audit_log
  WITH CHECK (((actor_id = (SELECT auth.uid())) AND ((org_id IS NULL) OR (org_id = (SELECT public.caller_org_id())))));

ALTER POLICY gridmaster_insert_audit_log ON public.audit_log
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY gridmaster_read_audit_log ON public.audit_log
  USING ((SELECT public.is_gridmaster()));

ALTER POLICY super_admin_read_org_audit_log ON public.audit_log
  USING (((org_id IS NOT NULL) AND (org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)));

ALTER POLICY admin_delete_certifications ON public.certifications
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)));

ALTER POLICY admin_insert_certifications ON public.certifications
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)));

ALTER POLICY admin_update_certifications ON public.certifications
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_certifications ON public.certifications
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_certifications ON public.certifications
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_read_cookie_consents ON public.cookie_consents
  USING ((SELECT public.is_gridmaster()));

ALTER POLICY users_read_own_cookie_consent ON public.cookie_consents
  USING ((user_id = (SELECT auth.uid())));

ALTER POLICY admin_delete_coverage_requirements ON public.coverage_requirements
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageCoverageRequirements'::text))));

ALTER POLICY admin_insert_coverage_requirements ON public.coverage_requirements
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageCoverageRequirements'::text))));

ALTER POLICY admin_update_coverage_requirements ON public.coverage_requirements
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageCoverageRequirements'::text))))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_coverage_requirements ON public.coverage_requirements
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_coverage_requirements ON public.coverage_requirements
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY admin_delete_departments ON public.departments
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)));

ALTER POLICY admin_insert_departments ON public.departments
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)));

ALTER POLICY admin_update_departments ON public.departments
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_departments ON public.departments
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_departments ON public.departments
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_employees ON public.employees
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_employees ON public.employees
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY admin_delete_focus_areas ON public.focus_areas
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageFocusAreas'::text))));

ALTER POLICY admin_insert_focus_areas ON public.focus_areas
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageFocusAreas'::text))));

ALTER POLICY admin_update_focus_areas ON public.focus_areas
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageFocusAreas'::text))))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_focus_areas ON public.focus_areas
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_focus_areas ON public.focus_areas
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_insert_impersonation ON public.impersonation_sessions
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY gridmaster_read_impersonation ON public.impersonation_sessions
  USING ((SELECT public.is_gridmaster()));

ALTER POLICY gridmaster_update_impersonation ON public.impersonation_sessions
  USING ((SELECT public.is_gridmaster()));

ALTER POLICY admins_delete_indicator_types ON public.indicator_types
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageIndicatorTypes'::text))));

ALTER POLICY admins_insert_indicator_types ON public.indicator_types
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageIndicatorTypes'::text))));

ALTER POLICY admins_update_indicator_types ON public.indicator_types
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageIndicatorTypes'::text))))
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageIndicatorTypes'::text))));

ALTER POLICY gridmaster_all_indicator_types ON public.indicator_types
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_indicator_types ON public.indicator_types
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_invitations ON public.invitations
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY invitations_insert ON public.invitations
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND ((((SELECT public.caller_org_role()))::text = 'super_admin'::text) OR ((((SELECT public.caller_org_role()))::text = 'admin'::text) AND (SELECT public.check_admin_permission('canManageEmployees'::text)))) AND ((role_to_assign <> 'super_admin'::org_role) OR (((SELECT public.caller_org_role()))::text = 'super_admin'::text))));

ALTER POLICY invitations_revoke ON public.invitations
  USING (((org_id = (SELECT public.caller_org_id())) AND ((((SELECT public.caller_org_role()))::text = 'super_admin'::text) OR ((((SELECT public.caller_org_role()))::text = 'admin'::text) AND (SELECT public.check_admin_permission('canManageEmployees'::text)))) AND (accepted_at IS NULL)))
  WITH CHECK ((revoked_at IS NOT NULL));

ALTER POLICY invitations_select ON public.invitations
  USING (((org_id = (SELECT public.caller_org_id())) AND (((SELECT public.caller_org_role()))::text = ANY (ARRAY['admin'::text, 'super_admin'::text]))));

ALTER POLICY admin_delete_job_shift_overrides ON public.job_shift_overrides
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))));

ALTER POLICY admin_insert_job_shift_overrides ON public.job_shift_overrides
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))));

ALTER POLICY admin_update_job_shift_overrides ON public.job_shift_overrides
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_job_shift_overrides ON public.job_shift_overrides
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_job_shift_overrides ON public.job_shift_overrides
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY admin_delete_jobs ON public.jobs
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))));

ALTER POLICY admin_insert_jobs ON public.jobs
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))));

ALTER POLICY admin_update_jobs ON public.jobs
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_jobs ON public.jobs
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_jobs ON public.jobs
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY own_locks_only ON public.jwt_refresh_locks
  USING ((user_id = (SELECT auth.uid())))
  WITH CHECK ((user_id = (SELECT auth.uid())));

ALTER POLICY gridmaster_all_mobile_device_tokens ON public.mobile_device_tokens
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY own_mobile_device_tokens_delete ON public.mobile_device_tokens
  USING ((user_id = (SELECT auth.uid())));

ALTER POLICY own_mobile_device_tokens_insert ON public.mobile_device_tokens
  WITH CHECK (((user_id = (SELECT auth.uid())) AND (org_id = (SELECT public.caller_org_id()))));

ALTER POLICY own_mobile_device_tokens_select ON public.mobile_device_tokens
  USING ((user_id = (SELECT auth.uid())));

ALTER POLICY own_mobile_device_tokens_update ON public.mobile_device_tokens
  USING ((user_id = (SELECT auth.uid())))
  WITH CHECK (((user_id = (SELECT auth.uid())) AND (org_id = (SELECT public.caller_org_id()))));

ALTER POLICY gridmaster_all_notification_prefs ON public.notification_preferences
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY users_manage_own_notification_prefs ON public.notification_preferences
  USING ((user_id = (SELECT auth.uid())))
  WITH CHECK ((user_id = (SELECT auth.uid())));

ALTER POLICY gridmaster_all_notifications ON public.notifications
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY own_notifications_delete ON public.notifications
  USING (((user_id = (SELECT auth.uid())) AND ((org_id = (SELECT public.caller_org_id())) OR (org_id IS NULL))));

ALTER POLICY own_notifications_select ON public.notifications
  USING (((user_id = (SELECT auth.uid())) AND ((org_id = (SELECT public.caller_org_id())) OR (org_id IS NULL))));

ALTER POLICY own_notifications_update ON public.notifications
  USING (((user_id = (SELECT auth.uid())) AND ((org_id = (SELECT public.caller_org_id())) OR (org_id IS NULL))))
  WITH CHECK (((user_id = (SELECT auth.uid())) AND ((org_id = (SELECT public.caller_org_id())) OR (org_id IS NULL))));

ALTER POLICY admin_memberships_select ON public.organization_memberships
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = ANY (ARRAY['admin'::org_role, 'super_admin'::org_role])) AND (archived_at IS NULL)));

ALTER POLICY gridmaster_all_memberships ON public.organization_memberships
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY own_memberships_select ON public.organization_memberships
  USING (((user_id = (SELECT auth.uid())) AND (archived_at IS NULL)));

ALTER POLICY super_admin_delete_memberships ON public.organization_memberships
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role) AND (user_id <> (SELECT auth.uid()))));

ALTER POLICY super_admin_insert_memberships ON public.organization_memberships
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)));

ALTER POLICY super_admin_update_memberships ON public.organization_memberships
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY admin_delete_organization_roles ON public.organization_roles
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)));

ALTER POLICY admin_insert_organization_roles ON public.organization_roles
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)));

ALTER POLICY admin_update_organization_roles ON public.organization_roles
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_organization_roles ON public.organization_roles
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_organization_roles ON public.organization_roles
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY admin_update_organization ON public.organizations
  USING (((id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)))
  WITH CHECK ((id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_organizations ON public.organizations
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_organization ON public.organizations
  USING ((id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_platform_feature_flags ON public.platform_feature_flags
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY admin_profile_change_requests_select ON public.profile_change_requests
  USING (((org_id = (SELECT public.caller_org_id())) AND (((SELECT public.caller_org_role()) = 'super_admin'::org_role) OR (SELECT public.check_admin_permission('canManageEmployees'::text)))));

ALTER POLICY admin_profile_change_requests_update ON public.profile_change_requests
  USING (((org_id = (SELECT public.caller_org_id())) AND (status = 'pending'::profile_change_request_status) AND (((SELECT public.caller_org_role()) = 'super_admin'::org_role) OR ((request_type = 'profile_update'::profile_change_request_type) AND (SELECT public.check_admin_permission('canManageEmployees'::text))))))
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (status = ANY (ARRAY['approved'::profile_change_request_status, 'rejected'::profile_change_request_status])) AND (resolver_user_id = (SELECT auth.uid())) AND (resolved_at IS NOT NULL)));

ALTER POLICY gridmaster_all_profile_change_requests ON public.profile_change_requests
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY own_profile_change_requests_cancel ON public.profile_change_requests
  USING (((requester_user_id = (SELECT auth.uid())) AND (org_id = (SELECT public.caller_org_id())) AND (status = 'pending'::profile_change_request_status)))
  WITH CHECK (((requester_user_id = (SELECT auth.uid())) AND (org_id = (SELECT public.caller_org_id())) AND (status = 'cancelled'::profile_change_request_status) AND (cancelled_at IS NOT NULL) AND (resolver_user_id IS NULL) AND (resolved_at IS NULL)));

ALTER POLICY own_profile_change_requests_insert ON public.profile_change_requests
  WITH CHECK (((requester_user_id = (SELECT auth.uid())) AND (org_id = (SELECT public.caller_org_id())) AND (status = 'pending'::profile_change_request_status) AND (resolver_user_id IS NULL) AND (resolved_at IS NULL) AND (cancelled_at IS NULL) AND ((requester_employee_id IS NULL) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.id = profile_change_requests.requester_employee_id) AND (e.org_id = (SELECT public.caller_org_id())) AND (e.user_id = (SELECT auth.uid()))))))));

ALTER POLICY own_profile_change_requests_select ON public.profile_change_requests
  USING ((requester_user_id = (SELECT auth.uid())));

ALTER POLICY admin_profiles_update ON public.profiles
  USING (((org_id = (SELECT public.caller_org_id())) AND (((SELECT public.caller_org_role()) = 'super_admin'::org_role) OR (((SELECT public.caller_org_role()) = 'admin'::org_role) AND (SELECT public.check_admin_permission('canManageEmployees'::text))))))
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (platform_role = 'none'::platform_role)));

ALTER POLICY gridmaster_all_profiles ON public.profiles
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY org_member_profiles_select ON public.profiles
  USING (((org_id IS NOT NULL) AND (org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = ANY (ARRAY['admin'::org_role, 'super_admin'::org_role]))));

ALTER POLICY own_profile_select ON public.profiles
  USING ((id = (SELECT auth.uid())));

ALTER POLICY gridmaster_all_publish_history ON public.publish_history
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_publish_history ON public.publish_history
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_recurring_shifts ON public.recurring_shifts
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY recurring_shifts_delete ON public.recurring_shifts
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageRecurringShifts'::text))));

ALTER POLICY recurring_shifts_insert ON public.recurring_shifts
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageRecurringShifts'::text))));

ALTER POLICY recurring_shifts_select ON public.recurring_shifts
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.check_admin_permission('canViewRecurringShifts'::text)) OR (SELECT public.check_admin_permission('canManageRecurringShifts'::text)))));

ALTER POLICY recurring_shifts_update ON public.recurring_shifts
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageRecurringShifts'::text))));

ALTER POLICY gridmaster_all_recurring_drafts ON public.recurring_shifts_draft_sessions
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY users_delete_own_recurring_drafts ON public.recurring_shifts_draft_sessions
  USING (((org_id = (SELECT public.caller_org_id())) AND (saved_by = (SELECT auth.uid())) AND (SELECT public.check_admin_permission('canManageRecurringShifts'::text))));

ALTER POLICY users_insert_own_recurring_drafts ON public.recurring_shifts_draft_sessions
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (saved_by = (SELECT auth.uid())) AND (SELECT public.check_admin_permission('canManageRecurringShifts'::text))));

ALTER POLICY users_select_own_recurring_drafts ON public.recurring_shifts_draft_sessions
  USING (((org_id = (SELECT public.caller_org_id())) AND (saved_by = (SELECT auth.uid()))));

ALTER POLICY users_update_own_recurring_drafts ON public.recurring_shifts_draft_sessions
  USING (((org_id = (SELECT public.caller_org_id())) AND (saved_by = (SELECT auth.uid())) AND (SELECT public.check_admin_permission('canManageRecurringShifts'::text))))
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (saved_by = (SELECT auth.uid()))));

ALTER POLICY audit_insert ON public.role_change_log
  WITH CHECK (((SELECT public.is_gridmaster()) OR (((SELECT public.caller_org_role()) = 'super_admin'::org_role) AND (org_id IS NOT NULL) AND (org_id = (SELECT public.caller_org_id())))));

ALTER POLICY audit_select ON public.role_change_log
  USING (((SELECT public.is_gridmaster()) OR ((org_id IS NOT NULL) AND (org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = ANY (ARRAY['super_admin'::org_role, 'admin'::org_role])))));

ALTER POLICY admin_write_schedule_cell_segments ON public.schedule_cell_segments
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditShifts'::text))))
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditShifts'::text)) AND (EXISTS ( SELECT 1
   FROM schedule_cell_snapshots parent
  WHERE ((parent.id = schedule_cell_segments.snapshot_id) AND (parent.org_id = schedule_cell_segments.org_id))))));

ALTER POLICY gridmaster_all_schedule_cell_segments ON public.schedule_cell_segments
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_schedule_cell_segments ON public.schedule_cell_segments
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.check_admin_permission('canEditShifts'::text)) OR (EXISTS ( SELECT 1
   FROM schedule_cell_snapshots snapshot
  WHERE ((snapshot.id = schedule_cell_segments.snapshot_id) AND (snapshot.org_id = schedule_cell_segments.org_id) AND (snapshot.snapshot_kind = 'published'::text)))))));

ALTER POLICY admin_write_schedule_cell_snapshots ON public.schedule_cell_snapshots
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditShifts'::text))))
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditShifts'::text)) AND (EXISTS ( SELECT 1
   FROM schedule_cells parent
  WHERE ((parent.id = schedule_cell_snapshots.cell_id) AND (parent.org_id = schedule_cell_snapshots.org_id))))));

ALTER POLICY gridmaster_all_schedule_cell_snapshots ON public.schedule_cell_snapshots
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_schedule_cell_snapshots ON public.schedule_cell_snapshots
  USING (((org_id = (SELECT public.caller_org_id())) AND ((snapshot_kind = 'published'::text) OR (SELECT public.check_admin_permission('canEditShifts'::text)))));

ALTER POLICY admin_write_schedule_cells ON public.schedule_cells
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditShifts'::text))))
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditShifts'::text))));

ALTER POLICY gridmaster_all_schedule_cells ON public.schedule_cells
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_schedule_cells ON public.schedule_cells
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY admin_delete_draft_sessions ON public.schedule_draft_sessions
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditShifts'::text))));

ALTER POLICY admin_insert_draft_sessions ON public.schedule_draft_sessions
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditShifts'::text))));

ALTER POLICY admin_update_draft_sessions ON public.schedule_draft_sessions
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditShifts'::text))))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_draft_sessions ON public.schedule_draft_sessions
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_draft_sessions ON public.schedule_draft_sessions
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY schedule_editors_end_own_editor_sessions ON public.schedule_editor_session_terminations
  WITH CHECK (((user_id = (SELECT auth.uid())) AND (org_id = (SELECT public.caller_org_id())) AND (EXISTS ( SELECT 1
   FROM organizations organization
  WHERE ((organization.id = schedule_editor_session_terminations.org_id) AND (organization.archived_at IS NULL) AND (organization.suspended_at IS NULL)))) AND (((SELECT public.caller_org_role()) = 'super_admin'::org_role) OR (SELECT public.check_admin_permission('canEditShifts'::text)) OR (SELECT public.check_admin_permission('canEditNotes'::text)))));

ALTER POLICY users_select_own_schedule_editor_terminations ON public.schedule_editor_session_terminations
  USING (((user_id = (SELECT auth.uid())) AND (org_id = (SELECT public.caller_org_id())) AND (EXISTS ( SELECT 1
   FROM organizations organization
  WHERE ((organization.id = schedule_editor_session_terminations.org_id) AND (organization.archived_at IS NULL) AND (organization.suspended_at IS NULL))))));

ALTER POLICY admin_delete_notes ON public.schedule_notes
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditNotes'::text))));

ALTER POLICY admin_insert_notes ON public.schedule_notes
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditNotes'::text))));

ALTER POLICY admin_update_notes ON public.schedule_notes
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canEditNotes'::text))))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_notes ON public.schedule_notes
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_notes ON public.schedule_notes
  USING (((org_id = (SELECT public.caller_org_id())) AND ((status <> 'draft'::text) OR (SELECT public.check_admin_permission('canEditShifts'::text)) OR (SELECT public.check_admin_permission('canEditNotes'::text)))));

ALTER POLICY gridmaster_all_schedule_publish_changes ON public.schedule_publish_changes
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_schedule_publish_changes ON public.schedule_publish_changes
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY admin_delete_shift_categories ON public.shift_categories
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))));

ALTER POLICY admin_insert_shift_categories ON public.shift_categories
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))));

ALTER POLICY admin_update_shift_categories ON public.shift_categories
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageScheduleDefinitions'::text))))
  WITH CHECK ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY gridmaster_all_shift_categories ON public.shift_categories
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY members_select_shift_categories ON public.shift_categories
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY shift_requests_select ON public.shift_requests
  USING (((org_id = (SELECT public.caller_org_id())) OR (SELECT public.is_gridmaster())));

ALTER POLICY gridmaster_all_shift_series ON public.shift_series
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY shift_series_delete ON public.shift_series
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageShiftSeries'::text))));

ALTER POLICY shift_series_insert ON public.shift_series
  WITH CHECK (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageShiftSeries'::text))));

ALTER POLICY shift_series_select ON public.shift_series
  USING ((org_id = (SELECT public.caller_org_id())));

ALTER POLICY shift_series_update ON public.shift_series
  USING (((org_id = (SELECT public.caller_org_id())) AND (SELECT public.check_admin_permission('canManageShiftSeries'::text))));

ALTER POLICY gridmaster_all_subscriptions ON public.subscriptions
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY org_members_read_subscription ON public.subscriptions
  USING (((org_id = (SELECT public.caller_org_id())) AND ((SELECT public.caller_org_role()) = 'super_admin'::org_role)));

ALTER POLICY gridmaster_all_terms_acceptances ON public.terms_acceptances
  USING ((SELECT public.is_gridmaster()))
  WITH CHECK ((SELECT public.is_gridmaster()));

ALTER POLICY users_insert_own_terms_acceptance ON public.terms_acceptances
  WITH CHECK ((user_id = (SELECT auth.uid())));

ALTER POLICY users_read_own_terms_acceptance ON public.terms_acceptances
  USING ((user_id = (SELECT auth.uid())));

ALTER POLICY own_sessions_select ON public.user_sessions
  USING ((user_id = (SELECT auth.uid())));

ALTER POLICY gridmasters_receive_platform_changes ON realtime.messages
  USING (((extension = 'broadcast'::text) AND (( SELECT realtime.topic() AS topic) = 'platform'::text) AND (SELECT public.is_gridmaster())));

ALTER POLICY members_receive_org_changes ON realtime.messages
  USING (((extension = 'broadcast'::text) AND (EXISTS ( SELECT 1
   FROM organizations organization
  WHERE ((( SELECT realtime.topic() AS topic) = ('org:'::text || (organization.id)::text)) AND ((organization.id = (SELECT public.caller_org_id())) OR is_own_sandbox_org(organization.id) OR (SELECT public.is_gridmaster())))))));

ALTER POLICY schedule_editors_receive_draft_changes ON realtime.messages
  USING (((extension = 'broadcast'::text) AND (EXISTS ( SELECT 1
   FROM organizations organization
  WHERE ((( SELECT realtime.topic() AS topic) = (('org:'::text || (organization.id)::text) || ':drafts'::text)) AND (((organization.id = (SELECT public.caller_org_id())) AND (((SELECT public.caller_org_role()) = 'super_admin'::org_role) OR (SELECT public.check_admin_permission('canEditShifts'::text)) OR (SELECT public.check_admin_permission('canEditNotes'::text)))) OR is_own_sandbox_org(organization.id) OR (SELECT public.is_gridmaster())))))));

ALTER POLICY schedule_editors_receive_draft_realtime ON realtime.messages
  USING (((extension = ANY (ARRAY['broadcast'::text, 'presence'::text])) AND (EXISTS ( SELECT 1
   FROM organizations organization
  WHERE ((( SELECT realtime.topic() AS topic) = (('schedule:'::text || (organization.id)::text) || ':drafts'::text)) AND (organization.archived_at IS NULL) AND (organization.suspended_at IS NULL) AND (((organization.id = (SELECT public.caller_org_id())) AND (((SELECT public.caller_org_role()) = 'super_admin'::org_role) OR (SELECT public.check_admin_permission('canEditShifts'::text)) OR (SELECT public.check_admin_permission('canEditNotes'::text)))) OR is_own_sandbox_org(organization.id)))))));

ALTER POLICY schedule_editors_send_draft_realtime ON realtime.messages
  WITH CHECK (((extension = ANY (ARRAY['broadcast'::text, 'presence'::text])) AND (EXISTS ( SELECT 1
   FROM organizations organization
  WHERE ((( SELECT realtime.topic() AS topic) = (('schedule:'::text || (organization.id)::text) || ':drafts'::text)) AND (organization.archived_at IS NULL) AND (organization.suspended_at IS NULL) AND (((organization.id = (SELECT public.caller_org_id())) AND (((SELECT public.caller_org_role()) = 'super_admin'::org_role) OR (SELECT public.check_admin_permission('canEditShifts'::text)) OR (SELECT public.check_admin_permission('canEditNotes'::text)))) OR is_own_sandbox_org(organization.id)))))));

ALTER POLICY schedule_editors_send_realtime ON realtime.messages
  WITH CHECK (((extension = ANY (ARRAY['broadcast'::text, 'presence'::text])) AND (EXISTS ( SELECT 1
   FROM organizations organization
  WHERE ((( SELECT realtime.topic() AS topic) = ('schedule:'::text || (organization.id)::text)) AND (organization.archived_at IS NULL) AND (organization.suspended_at IS NULL) AND (((organization.id = (SELECT public.caller_org_id())) AND (((SELECT public.caller_org_role()) = 'super_admin'::org_role) OR (SELECT public.check_admin_permission('canEditShifts'::text)) OR (SELECT public.check_admin_permission('canEditNotes'::text)))) OR is_own_sandbox_org(organization.id)))))));

ALTER POLICY schedule_members_receive_realtime ON realtime.messages
  USING (((extension = ANY (ARRAY['broadcast'::text, 'presence'::text])) AND (EXISTS ( SELECT 1
   FROM organizations organization
  WHERE ((( SELECT realtime.topic() AS topic) = ('schedule:'::text || (organization.id)::text)) AND (organization.archived_at IS NULL) AND (organization.suspended_at IS NULL) AND ((organization.id = (SELECT public.caller_org_id())) OR is_own_sandbox_org(organization.id)))))));
