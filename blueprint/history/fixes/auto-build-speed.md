# Fix: Auto-build is several times faster, and big builds finish

**Type:** Fix
**Status:** Complete (2026-12-30)

## Problem

A build counted the whole schedule again for each shift it placed, so 100 people
over two weeks took over 10 seconds of computing. It also stopped filling after
500 fixes, so big builds ended with shifts still short.

## Change

- A one-person, one-day change looks up that person's part of the counts.
- Coverage carries over from step to step; only changed dates are counted again.
- Only the best fix and those it is weighed against are sorted.
- Hours, days worked and fairness read only that person's planned days.
- The page's own availability answers are kept for the length of one plan.
- The 500-fix limit is now people times days, which no build can reach: no two
  fixes change the same person's day.

## Checks

- Plans are identical before and after the speedup on 40 varied schedules and two
  plain ones, below the old limit.
- At 200 people in 4 areas, 6 places were left short with the old limit and none
  without it.
- `auto-build.random.test.ts` now also checks carried counts and the one-person
  shortcut against a full count.
