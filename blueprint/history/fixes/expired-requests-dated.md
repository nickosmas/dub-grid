# Fix: Past requests look back newest first, expired ones included

**Type:** Fix
**Status:** complete
**Follows:** Request search (owner, 2026-12-21)

## Problem

On the owner's phone, Past requests read September, then December, then Last
week. The hourly sweeper marks a request expired without an answered time
(`resolved_at`). The phone reads past requests newest answer first with
undated rows leading, since a request that lapsed within the hour and isn't
swept yet is the newest of all. So every expired request came first, whatever
its age, grouped under the month it was asked. The web reads undated rows
last, so its expired requests sank to the end.

## Fix

- Migration 174 dates a request when it turns expired without an answered
  time, at its `expires_at` (or now, if that is still ahead), so the sweeper
  and any other path agree.
- It fills in the same time for every request already expired without one.
  No trigger that writes the activity log or sends alerts runs on that
  update; realtime sends one message per statement.
- The apps are unchanged: they already read a lapsed request not swept yet
  as answered at its `expires_at`.

## Verified

- `migration-174-expired-requests-dated.integration.test.ts`: the sweeper's
  update dates a request by when it lapsed, an answered time already set is
  kept, and the backfill dates requests expired before 174 and leaves
  waiting ones.
- `npm run db:migrations:check` with 174's checksum recorded.
