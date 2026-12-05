# Recurring double shifts: unsaved shift alone, and repeating from the schedule

**Type:** Fix

**Status:** complete

## The problem

Follow-up to `recurring-double-shifts` (#884), reported by the owner on
2026-12-04:

1. In a person's recurring schedule, adding a second shift to a day that
   already has a saved shift draws both shifts as unsaved (dashed), and
   **Clear selection** removes both. Only the new shift is unsaved, and
   clearing should take only it away, leaving the saved shift.
2. On the Schedule page, a day with two shifts can't be made repeating: the
   shift panel's **Make repeating** is disabled with "A day with two shifts
   can't repeat." The server and `create_shift_series` already write every
   shift of the day to each occurrence; only the panel refuses.

## The fix

- Recurring editor: a pill is drawn unsaved only when its shift and job are
  not in the day's saved shifts (an emptied day keeps its unsaved outline).
  **Clear selection** on a day with unsaved changes puts the saved day back;
  on a day with none it clears the day, as before.
- Shift panel: drop the two-shift reason; a shift with an absence beside it
  still can't repeat. The repeat form's preview shows each shift of the day.
- Docs: `schedule-grid` and `recurring-shifts` say a double shift can repeat.

Must not break: single-shift and absence repeats, the absence-beside-a-shift
refusal, saving and discarding recurring drafts.

## Build steps

- [x] 1. Recurring editor marks only unsaved shifts and Clear selection keeps
      the saved day. Done when: saved Day plus newly picked Evening shows only
      Evening dashed, and Clear selection leaves Day solid with no unsaved
      change counted.
- [x] 2. A double shift can be made repeating from the shift panel, with both
      shifts in the repeat form's preview. Done when: a two-shift cell's Make
      repeating opens the form and creating it writes both shifts on each
      occurrence.
- [x] 3. Docs updated and fingerprints recorded.

## Verify

`npm run type-check`, `npm run lint`, the web tests touched, `docs:verify`,
and a browser check of both flows on the local stack.

## Outcome

- Recurring editor: pills carry their own unsaved flag from
  `unsavedSegmentKeys`; Clear selection (`handleCellClear`) puts the saved day
  back when the day has unsaved changes. Browser check on the local stack:
  saved Day plus new Evening drew only Evening dashed; Clear left Day solid
  with no unsaved change; Clear on the saved day emptied it.
- Shift panel: Make repeating is open for a double shift; the repeat form
  previews one chip per shift (matched by assignment or by shift and job).
  `ShiftEditPanel.test.tsx` covers it. `create_shift_series` on the local
  database, in a rolled-back transaction, wrote Day and Evening on each of
  three weekly occurrences. The Schedule page itself didn't finish loading
  under machine load, so the panel wasn't seen on screen.
- Checks: `tsc --noEmit`, eslint, prettier, the touched tests, `docs:check`.
