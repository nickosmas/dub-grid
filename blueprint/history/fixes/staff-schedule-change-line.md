# Fix: the staff page says what a draft changed

**Type:** Fix
**Status:** complete
**Follows:** feature 46 (shift changes) and the fix "a shift change is said once"

## Problem

- On a person's Schedule tab, Show as list named only the published shift beside
  a changed draft. A draft that moved only the time, job or schedule area read
  "Day Shift", "was Day Shift". The CSV's Was column said the same.
- A draft that put a shift where an absence was said nothing about the absence.
- A shift a draft removes showed its usual hours, not the times it was published
  with, and left out its absence.

## Fix (owner, 2026-12-30)

- The line names only what moved, as it was: "was 7:00 AM - 3:00 PM", "was
  Mentor", "was Skilled Nursing". A day with two shifts or an absence reads
  whole. It comes from the shared `describeShiftChangeFields`, as schedule change
  alerts do.
- A removed shift shows its published times and absence.

## Tests

- `shift-records.test.ts` covers a time, job, area and shift change, an absence
  replaced, a second shift added, no difference and a removed shift.
- `schedule-rows.test.ts` covers the line itself.
