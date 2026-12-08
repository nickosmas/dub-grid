# Fix: Smaller server data costs

**Type:** Fix
**Status:** complete (2026-12-08)
**Fixes:** F-149, F-178

## The problem

Several reads cost more than they need and grow with an organization's size
or history: the grid read unused nested columns, long reads paged one round
trip at a time, the alert facets scanned the caller's alerts five times, a
person's activity had an unindexed branch, the phone's People list read every
Offboarded person for staff who never see them, the request-expiry job
updated one row per statement, and Gridmaster oversight read every shift
request, invitation and profile change ever made.

## The fix

- `fetchShifts` selects only the snapshot and segment columns the grid maps.
- `fetchAllRows` asks for three pages at a time after a full first page.
- Migration 167 reads the facets from one scan and indexes
  `audit_log ((details->>'employeeId'))`.
- `loadMobilePeoplePayload` asks for the Offboarded only for staff managers,
  and `fetchMobilePeople` reads invitations and memberships together.
- `expire-requests` expires a batch with one statement per organization, each
  scoped to it, and alerts only the rows it changed.
- Oversight reads only waiting shift requests, invitations and profile change
  requests; its other whole-table reads are sized by current people and setup.

## Verify

- `fetch-all-rows.test.ts`, `migration-167-smaller-data-costs.integration.test.ts`,
  `expire-requests/route.test.ts`, `mobile-api-core/src/read.test.ts`,
  `data-access/src/mobile.test.ts`, `gridmaster/_lib/oversight.test.ts`.
