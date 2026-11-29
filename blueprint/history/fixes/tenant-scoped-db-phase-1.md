# Fix: tenant tables through orgDb, phase 1

**Type:** Fix
**Status:** complete (phase 1 of F-202)
**Finding:** F-202 (P2)

## Problem

The service client bypasses row level security, and server code queried
tenant tables with it directly: 412 raw queries in 78 route and server files
(665 across `apps/web/src`), each relying on someone remembering
`.eq("org_id", …)`. The owner chose to restructure all of it, in phased PRs
(2026-11-28).

## Phase 1

- `orgDb(client, orgId)` in `lib/db/org-db.ts`: `query(table, build)` filters
  the query `build` writes to the organization; `insert` and `upsert` write
  their rows into it and refuse a row for another. It takes no column types of
  its own, so supabase-js keeps typing each query.
- `design/no-raw-tenant-query`: a raw `.from("<tenant table>")` in `app/api`
  and `features/**/server` is refused. The tenant table list is shared with
  `no-unscoped-tenant-write` (`eslint-rules/tenant-tables.mjs`).
- `eslint-rules/tenant-query-exceptions.mjs`: 26 files that cross
  organizations on purpose (Gridmaster, scheduled jobs, sign-in and deletion,
  invitation tokens, Stripe, the authorization gate, Test Sandbox), each with
  its reason, and 47 pending. `tenant-query-exceptions.test.ts` fails when a
  pending file no longer has a raw query, so the list only shrinks.
- Moved: publish history, published ranges, employee count, the settings
  day-off check. Onboarding's membership check stays pending: through the
  helper its typed query hit TypeScript's instantiation depth.

## Next

One area per PR: schedule, staff, settings, account and notifications, reports
and exports; then `lib/` and the mobile server; then the generated test that
sends one organization's ids to every mutation route as another.

## Evidence

`org-db.test.ts`, `tenant-query-exceptions.test.ts`, the rule's tests (75
rule tests pass), and the four routes' tests, two updated: the settings test
now expects the organization filter first, and a publish-history test mock
lacked the organization, which `orgDb` refuses.
