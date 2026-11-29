/**
 * Where `design/no-raw-tenant-query` does not run yet (F-202).
 *
 * CROSS_ORGANIZATION: code that crosses organizations on purpose, each with its reason.
 * PENDING: files still to move onto `orgDb`, one area per phase. This list only
 * shrinks: `tenant-query-exceptions.test.ts` fails when a listed file no longer
 * has a raw tenant query, so a migrated file must come off it.
 */
export const CROSS_ORGANIZATION = {
  "apps/web/src/app/api/auth/data-export/route.ts":
    "Account-level sign-in, export and deletion span every organization the person belongs to.",
  "apps/web/src/app/api/auth/delete-account/route.ts":
    "Account-level sign-in, export and deletion span every organization the person belongs to.",
  "apps/web/src/app/api/auth/gdpr-erase/route.ts":
    "Account-level sign-in, export and deletion span every organization the person belongs to.",
  "apps/web/src/app/api/auth/login/route.ts":
    "Account-level sign-in, export and deletion span every organization the person belongs to.",
  "apps/web/src/app/api/cron/expire-requests/route.ts":
    "A scheduled job sweeps every organization, authenticated by CRON_SECRET.",
  "apps/web/src/app/api/cron/purge-archived-organizations/route.ts":
    "A scheduled job sweeps every organization, authenticated by CRON_SECRET.",
  "apps/web/src/app/api/cron/return-from-away/route.ts":
    "A scheduled job sweeps every organization, authenticated by CRON_SECRET.",
  "apps/web/src/app/api/gridmaster/_lib/oversight.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/app/api/gridmaster/invitations/route.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/app/api/gridmaster/organizations/manage/route.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/app/api/gridmaster/schedule/route.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/app/api/gridmaster/security/sessions/route.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/app/api/gridmaster/subscription/route.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/app/api/gridmaster/users/[userId]/route.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/app/api/gridmaster/users/route.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/app/api/invitations/lookup/route.ts":
    "The invitation token names the organization before anyone is signed in to it.",
  "apps/web/src/app/api/invitations/register/route.ts":
    "The invitation token names the organization before anyone is signed in to it.",
  "apps/web/src/app/api/shared/permissions.ts":
    "The authorization gate reads the caller's membership in the organization it is deciding on.",
  "apps/web/src/app/api/stripe/create-checkout/route.ts":
    "Stripe's signed events name the organization from the subscription.",
  "apps/web/src/features/gridmaster/server/person-activity.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/features/gridmaster/server/person-history.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/features/gridmaster/server/person-record.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/features/gridmaster/server/person-security.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/features/gridmaster/server/person-target.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/features/gridmaster/server/staff-search.ts":
    "Gridmaster tooling acts across organizations by design, behind the Gridmaster gate.",
  "apps/web/src/features/test-sandbox/server.ts":
    "Test Sandbox clones one organization into another.",
};

export const PENDING = [
  "apps/web/src/app/api/account/change-requests/route.ts",
  "apps/web/src/app/api/account/permissions/route.ts",
  "apps/web/src/app/api/employees/delete-account/route.ts",
  "apps/web/src/app/api/employees/identity/route.ts",
  "apps/web/src/app/api/employees/manage/route.ts",
  "apps/web/src/app/api/employees/shared.ts",
  "apps/web/src/app/api/export/route.ts",
  "apps/web/src/app/api/import/employees/route.ts",
  "apps/web/src/app/api/onboarding/route.ts",
  "apps/web/src/app/api/organization/access-status/route.ts",
  "apps/web/src/app/api/organization/bootstrap/route.ts",
  "apps/web/src/app/api/organizations/access/route.ts",
  "apps/web/src/app/api/organizations/app-only-user/route.ts",
  "apps/web/src/app/api/organizations/delete/route.ts",
  "apps/web/src/app/api/organizations/invitations/create/route.ts",
  "apps/web/src/app/api/organizations/invitations/route.ts",
  "apps/web/src/app/api/organizations/users/route.ts",
  "apps/web/src/app/api/schedule/actor-names/route.ts",
  "apps/web/src/app/api/schedule/manage/route.ts",
  "apps/web/src/app/api/schedule/presence-profiles/route.ts",
  "apps/web/src/app/api/schedule/publish-history/recent/route.ts",
  "apps/web/src/app/api/schedule/recurring/route.ts",
  "apps/web/src/app/api/schedule/requests/route.ts",
  "apps/web/src/app/api/settings/config/route.ts",
  "apps/web/src/app/api/shifts/repeat-overwrites/route.ts",
  "apps/web/src/app/api/users/check-email/route.ts",
  "apps/web/src/features/account/server/account-deletion.ts",
  "apps/web/src/features/account/server/calendar-feed.ts",
  "apps/web/src/features/account/server/calendar-subscription.ts",
  "apps/web/src/features/account/server/profile-change-requests.ts",
  "apps/web/src/features/account/server/profile.ts",
  "apps/web/src/features/billing/server.ts",
  "apps/web/src/features/employees/server/contact-conflicts.ts",
  "apps/web/src/features/employees/server/focus-area-shifts.ts",
  "apps/web/src/features/employees/server/insert-employees.ts",
  "apps/web/src/features/employees/server/linked-email-repair.ts",
  "apps/web/src/features/employees/server/move-email.ts",
  "apps/web/src/features/employees/server/offboard-access.ts",
  "apps/web/src/features/employees/server/reorder-seniority.ts",
  "apps/web/src/features/employees/server/status-change.ts",
  "apps/web/src/features/employees/server/suspension-notice.ts",
  "apps/web/src/features/notifications/server/contact-eligibility.ts",
  "apps/web/src/features/notifications/server/events.ts",
  "apps/web/src/features/notifications/server/publish-alerts.ts",
  "apps/web/src/features/organization/server/archive-export.ts",
  "apps/web/src/features/organization/server/csv-exports.ts",
  "apps/web/src/features/reports/server/operations.ts",
  "apps/web/src/features/schedule/server/request-work-limits.ts",
];
