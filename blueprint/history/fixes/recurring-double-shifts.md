# Fix: Recurring schedules take two shifts on a day

**Type:** Fix
**Status:** complete

## The problem

A recurring schedule holds one shift or one whole-day absence per weekday.
Someone who always works Day + Evening on Fridays can't have that set up as
recurring, so a manager adds the second shift by hand every week.

- The data already allows it. `recurring_shifts.state` stores a full cell, the
  API's `scheduleCellStateSchema` accepts two segments, the server apply
  (`applyRecurringSchedules` in `app/api/schedule/manage/route.ts`) writes every
  segment, and the staff page's `RecurringScheduleCard` draws each one.
- The block is the recurring editor (`components/staff/RecurringScheduleSection.tsx`):
  its `ShiftPicker` runs with `multiSelect={false}`, and the cell reads only
  `input.segments[0]` and draws one pill.

Applying a recurring schedule also skips any day that already has something on
it, but Fill from Recurring Schedules says only "Filled N slots". A manager who
expects 20 fills and gets 14 can't see why.

## The fix

**Two shifts in the recurring editor.** The editor's picker works like the
schedule's shift editor: up to two shifts, and a shift that overlaps the one
already picked is listed under "Can't be added" (`workingShift` plus
`blockClashes`). A recurring day is a plan, so the picker shows no "Already
working" banner and a same-shift clash reads "Already picked this shift"
(owner, 2026-12-04).
Picking an absence still replaces the shifts. The cell draws both shifts the way
the schedule grid draws a two-shift cell, and its label names both.

**Say what was skipped.** `planRecurringFills` also returns the days it skipped
because they already had something (published or draft content, or a day the
draft cleared). The Fill from Recurring Schedules confirmation adds one line
under the count: "6 days skipped: already scheduled." When nothing can be
filled but days were skipped, the toast says so instead of only "No empty
slots".

**Shift + absence stays out.** A recurring schedule never carries an absence
beside a shift. Since item 50, that absence records time someone missed on one
day (they left early or arrived late), which can't be planned ahead. Drop "yet"
from the comment on `RECURRING_REST_OF_DAY_ABSENCE_ERROR` in
`app/api/schedule/recurring/route.ts`, and keep the refusal.

**Must not break:**

- One shift and whole-day absences save, show and apply exactly as today.
- A day that already has anything on it is still never overwritten or merged
  into: a recurring double shift doesn't add a second shift to a day that
  holds one.
- A double shift that the database refuses for one day (an overlap with the day
  before or after) must not fail or part-apply the whole fill. Check what the
  apply does today; if a refusal throws, skip that cell and count it as skipped.
- Auto-build's day-count limits (5 days in a row, 5 in a week) count a double
  shift as one worked day, as they do for a grid cell.
- No migration.

## Build steps

1. [x] **Editor takes two shifts.** In `RecurringScheduleSection.tsx`, open the
       picker with `multiSelect`, `closeOnSelect={false}`, the first shift as
       `workingShift` and `blockClashes`, and close it from its own close button.
       Build the cell's display from every segment, draw two shifts like the
       schedule grid's two-shift cell, and name both in the cell's `aria-label`.
       **Done when** a manager can give a Friday Day + Evening, sees both in the
       cell, can't pick an overlapping second shift, saves, and reloads to the same
       two shifts; a single shift and an absence still save as before.
2. [x] **Fill says what it skipped.** `planRecurringFills` returns the fills and
       the skipped-because-occupied days; the confirmation and the empty-result
       toast use them. Unit tests in `recurring-fills.test.ts`: a two-shift
       template fills an empty day with both segments, an occupied day and a
       draft-cleared day are counted as skipped, a past or unschedulable day is not
       counted. **Done when** the tests pass and the confirmation shows the skipped
       line on a week where some days are taken.
3. [x] **Server end to end.** Route tests: `saveRecurringShifts` accepts a
       two-shift input and still refuses an absence beside a shift; the apply writes
       both segments to an empty day and skips an occupied one; a cell the database
       refuses as an overlap is skipped, not fatal. Drop "yet" from the API comment.
       **Done when** the route tests pass.

## Verify

- `npm run type-check`, `npm run test:web` (`recurring-fills.test.ts`, the
  recurring and manage route tests).
- Web, Calm Haven QA account: People, Recurring schedule, give one person
  Friday Day + Evening and save. Their staff page shows both shifts for Friday.
- Schedule, a future week with that Friday empty: Fill from Recurring Schedules
  writes both shifts. Give another person's Friday a shift by hand first: the
  confirmation counts it as skipped and their day is unchanged.
- Light and dark: the two-shift recurring cell reads clearly.

## Outcome

Shipped on `fix/recurring-double-shifts` (2026-12-04). Beyond the plan:

- The owner asked mid-build that the recurring picker not say "Already
  working", since a recurring day is a plan: the banner is gone there and a
  same-shift clash reads "Already picked this shift" (`planned` on
  `ShiftPicker`, `secondShiftClash`).
- The fill preview now starts at today (`fromDateKey`), so it no longer counts
  past days the server never fills.
- `docs/features/recurring-shifts.mdx` describes double shifts, the
  confirmation's real title and both skip messages.
