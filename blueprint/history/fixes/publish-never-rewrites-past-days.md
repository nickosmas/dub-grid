# Fix: Publishing never rewrites a day before today

**Type:** Fix
**Status:** complete (2026-12-07)
**Fixes:** F-253

## The problem

A past day changes only through Correct this day: a typed reason, the 14-day
Admin limit, no staff alert and a Corrected mark (item 53). New drafts on
past days are refused (migration 111), but a draft written while its day was
still ahead stayed in the table once the day passed. Publishing its period
wrote it to the published schedule: on calmhaven, "Drafts in 2 other pay
periods" led to 10/25 - 11/7, wholly past, with Publish enabled, and
publishing it rewrote 22 published days four to six weeks old with no reason,
no mark, past the 14-day limit and with ordinary publish alerts. The common
path is an edit for tomorrow left unpublished overnight.

## The fix

- Migration 163: `publish_schedule` refuses a period that has wholly passed
  and, for one that starts before today, discards the drafts on the days
  before today (cells, notes and added open shifts, through
  `discard_schedule_drafts`) and publishes from today on.
- `POST /api/shifts/publish` checks the organization's today first and
  answers 409 for a past period. It summarizes, records note history and
  audits only the days it publishes, and returns `discardedPastChanges`.
- The toast reads "Schedule published from today on. 3 changes to past days
  couldn't be published and were discarded." On a past period the draft
  banner keeps Discard and disables Publish, with a hint pointing to Correct
  this day.

## Verify

- `migration-163-publish-never-rewrites-past-days.integration.test.ts`: a
  wholly past period is refused; a past draft is discarded, its published day
  stays as it was, and the publish starts today.
- `route.test.ts` for the publish route: 409 for a past period; a partly past
  period publishes from today and reports the discarded count.
