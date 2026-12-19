# Fix: a pasted shift saves as a new shift

**Type:** Fix
**Status:** complete
**Finding:** F-278

## Problem

- Pasting a shift into another cell on the web grid (Copy, then Paste from
  the cell's menu or Cmd+V) showed "Someone else just changed this shift.
  Showing the latest version." and the pasted shift disappeared.
- The copy kept the source shift's lasting `shiftKey` (item 65a). The paste
  saved it on another day, and `write_schedule_cell_snapshot_with_keys`
  (migration 159) refuses a key that isn't already on that day with "That
  shift isn't on this day". The route answers that with `SHIFT_CHANGED`
  (409), which the grid reads as a version conflict.
- The finding first blamed Undo: the grid has no Undo for a paste, and the
  conflict came from the paste's own save, about as long after the paste as
  the save took.

## Fix

- `asCopiedScheduleCellInput` (`lib/schedule-cells.ts`) drops each
  segment's `shiftKey`, and the copy handler puts its result on the
  clipboard, so a paste is new shifts and the server gives them their own
  keys. A drag copy or move already goes through `move_shift`, which takes
  no keys.

## Done when

- Copying a shift and pasting it into an empty cell saves (200) with no
  `shiftKey` in the request and shows "Entry pasted"; before the fix the same
  steps got a 409 and the conflict toast (local Calm Haven, `qa-admin`).
- `schedule-cells.test.ts` covers the helper.
