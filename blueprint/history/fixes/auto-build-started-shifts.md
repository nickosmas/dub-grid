# Fix: Auto-build never gives a shift that has already started

**Type:** Fix
**Status:** Complete (2026-12-30)

## Problem

A build run late in the day gave two people that day's Day Shift, hours after it
began. Recurring schedules are filled first, and that step checked only the date.
An audit of the whole planner followed.

## Found and fixed

- Recurring fills, in a build and in Fill from Recurring Schedules (page and
  server), took a shift that had already started today.
- The same fills didn't check an overnight shift against the day before or after,
  although the guide said they did. The database checks only a day's own shifts.
- Undoing a draft move could write to a day that had already passed.
- Where one requirement can be met by several jobs, a person unavailable for the
  first was ruled out without trying the others.
- The day off absence could land on a day with a request waiting, or on a day the
  person can't be scheduled.
- "Only qualified person available" was said when others were passed over for
  going past 40 hours.
- Reasons for a short shift came from before the last moves and the top-up, so
  some no longer held.
- After moving someone, the build didn't try again to fill what was left, and a
  move could pass over people within 40 hours.
- A preview made before a shift started could be applied after it.

## Decisions

- A recurring absence still fills today, whatever the time.
- Recurring schedules still fill a day with a request waiting or past a maximum,
  as the guide says.

## Checks

- `auto-build.random.test.ts` builds 200 random schedules partway through a day
  and checks every rule and reason. The planner before this fix fails it.
