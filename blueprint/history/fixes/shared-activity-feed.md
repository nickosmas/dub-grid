# Fix: One activity feed for web and the app

**Type:** Fix
**Status:** complete (2026-12-09)
**Fixes:** F-277

## The problem

Web and the mobile API each assembled the dashboard's recent activity. They
had drifted: the app named only a request's first shift and called an
unknown publisher "Someone".

## The fix

- `buildDashboardActivity` in `@dubgrid/domain` builds the events: one per
  publish, shift request and accepted invitation, newest first, with "You"
  for the viewer and every shift a request covers.
- Web's `buildActivityFeed` adds icons, links and relative times; the
  mobile API's adds the published week's dates.

## Verify

- `dashboard-activity.test.ts` (domain), `dashboard-stats.test.ts` (web) and
  `dashboard.test.ts` (mobile-api-core).
