/**
 * Every table whose rows belong to one organization through `org_id`. Shared by
 * the tenant rules; `apps/web/src/lib/db/org-db.ts` keeps the same list, and a
 * test holds the two equal.
 */
export const TENANT_TABLES = new Set([
  "absence_types",
  "calendar_feed_tokens",
  "certifications",
  "coverage_requirements",
  "day_staffing_needs",
  "departments",
  "employee_job_preferences",
  "employee_shift_preferences",
  "employees",
  "focus_areas",
  "indicator_types",
  "invitations",
  "job_shift_overrides",
  "jobs",
  "organization_memberships",
  "organization_roles",
  "profile_change_requests",
  "publish_history",
  "recurring_shifts",
  "schedule_cell_corrections",
  "schedule_cell_segments",
  "schedule_cell_snapshots",
  "schedule_cells",
  "schedule_notes",
  "schedule_publish_changes",
  "schedule_shift_changes",
  "shift_categories",
  "shift_request_changes",
  "shift_request_events",
  "shift_requests",
  "shift_series",
  "subscriptions",
]);
