# Fix: each of two shifts says whether it's on duty

**Type:** Fix
**Status:** complete

## Problem

On a day with two shifts, the shift detail and Home's shift card showed one
status for the whole day (**On duty** above "2 shifts"), worked out from the
first shift's start to the last one's end. It never said which shift was on
duty, and a break between the two shifts read as on duty. The detail's
running shift also had no progress bar, which Home's card shows.

## Fix

Owner's choice (2026-12-05): the status sits on the shift itself.

- `getSegmentHeroStatuses` works out each shift's status on its own times,
  with only one shift reading Upcoming.
- Shift detail: no status above "2 shifts"; each shift carries its own On
  duty, Upcoming or Scheduled badge above its name, and the shift on duty
  shows its progress bar under its time.
- Home's shift card: the badge moves from the card's header to above the
  featured shift's name, and the other shift listed below carries its own.
- `SplitShiftSegmentList` gains a slot above each shift's name;
  `HeroProgressBar` is the progress bar Home's card already drew, shared.

## Build steps

1. [x] Per-shift status helper with unit tests.
2. [x] Shift detail and Home's card show each shift's status; the detail's
       running shift shows its progress bar.
3. [x] Tests: the detail before and during the day, and Home's two-shift card.

## Verify

- `npm run type-check` (mobile), `eslint apps/mobile/src/features/schedule`,
  and the mobile suite (235 files, 1,927 tests) pass.
- Not seen on a simulator: the only signed-in simulator was put back on the
  main checkout by the owner during the work, so evidence is the tests.
