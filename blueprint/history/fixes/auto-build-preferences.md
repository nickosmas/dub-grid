# Fix: Auto-build follows preferences everywhere

**Type:** Fix
**Status:** Complete (2026-12-30)

## Problem

The owner asked for the preferences algorithm to be checked for bugs. An Only
preference always held in the planner itself, but around it:

- A build used the preferences the page had. When that read failed, was still
  running or was out of date, everyone counted as Any and an Only preference
  could be broken with no word of it. Suggestions did the same.
- Someone free for two short shifts on one day got whichever came first, even
  when the other was the one they prefer.
- With both a shift and a job preferred, work matching one of them ranked no
  better than work matching neither.
- An Only list whose shifts or jobs were all archived read just "Only".
- A failed save raised an unhandled error, and could read the lists again before
  the other save had finished.

## Change

- A build reads preferences again and stops if it can't. Apply compares them with
  what the preview used. Suggestions wait until preferences have loaded, while Auto-build stays on screen.
- Once nothing more can be staffed, a person moves to the short shift they prefer
  that day, never leaving more staff or shifts short, and never taking them past
  40 hours by itself.
- The order is a full match, no preference, a match on one of two, then none.
- An Only list with nothing left in use reads "Only archived shifts".

## Checks

- `auto-build.random.test.ts` now has shift and job preferences, two jobs and two
  schedule areas. Before the fix, 100 random schedules held 140 cases of a
  preferred shift left short; after it, none beyond those coverage or 40 hours
  rule out.
- Staff and shifts left short are the same with and without the new step on 100
  schedules. Weekly overtime entries rise from 1,040 to 1,074, since a preferred
  shift can be the longer one when a week is topped up to five days.
