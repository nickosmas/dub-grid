# Fix: Home's week list has no tint on today and clear day dividers

**Type:** Fix
**Status:** complete

## Problem

On the phone's Home, the week list filled today's row with light blue,
though the blue date circle already marks today, and the lines between days
were hairlines in `borderSubtle` that all but disappeared (owner,
2026-12-06).

## Fix

- Today's row has no tint; the blue date marks it. The picked day in the
  iPhone Duo split view keeps its gray.
- The lines between days, and between two shifts on one day, are a full
  point in `border` instead of a hairline in `borderSubtle`.
- Only Home uses this list (staff Home and the admin Home's My schedule);
  the Schedule tab is unchanged.

## Verified

- Mobile type-check, and the schedule, dashboard and theme tests (396).
- Seen on the owner's phone after the next rebuild.
