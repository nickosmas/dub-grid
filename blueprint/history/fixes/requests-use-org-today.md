# Fix: Requests go by the organization's day

**Type:** Fix
**Status:** complete (2026-12-07)
**Fixes:** F-261

## The problem

Asking for a request, accepting a swap and approving a swap refused any shift
dated before `CURRENT_DATE`, the database's UTC date. From 4 PM Pacific (7 PM
Eastern) until midnight that is already tomorrow, so tonight's shift read as
past before it started. The apps still offered Call off, Swap and Give away
(mobile decides past days in the organization's time zone), and staff got
"Cannot create a request for a past shift" exactly when evening and night
workers call off. Reproduced at 6:48 PM Pacific on calmhaven.

## The fix

Migration 163 restates `create_shift_request_unguarded`,
`respond_to_shift_request_unguarded` and `resolve_shift_request_unchecked`
with each past-day check comparing against `public.org_today(org)`, as every
other past-day guard does. Nothing else in them changes; the started-shift
checks that follow still refuse a shift that has begun.

## Verify

- `migration-163-requests-use-org-today.integration.test.ts` sets the
  session's date a day ahead of the organization's, as a UTC database is in a
  US evening: the organization's today is no longer refused as past, its
  yesterday still is, and none of the three functions reads `CURRENT_DATE`.
- `npm run db:migrations:check` passes with 163 contiguous files.
