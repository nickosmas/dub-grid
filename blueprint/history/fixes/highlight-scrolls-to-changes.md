# Fix: Highlight changes scrolls to the first change

**Type:** Fix
**Status:** complete
**Branch:** `fix/highlight-scroll-to-changes`

### The problem

Asked by the owner, 2026-12-15: Highlight changes and Show on grid left the
page where it was, so a change in a section further down, such as one shift in
North Wing, had to be hunted for.

### The fix

Owner decision, 2026-12-15: highlighting changes always scrolls to the cells
holding them, where possible.

- The grid marks each cell Highlight changes rings or tags
  (`data-change-mark`, from `cellMarksPublishChange` and a first
  publication's ring).
- The page gives the grid a key made of the highlighted publishes and the
  period on screen. A new key scrolls the first marked cell into view once the
  highlighted days have loaded, clear of the header, the section's sticky
  rows and the name column. A cell already in view stays put. A key that
  marks nothing stops waiting after four seconds, so a later edit never moves
  the page.
- Turning the highlight off forgets the scroll, so turning it on again
  scrolls again. Search's scroll shares the same helper.

### Verify

- `ScheduleGrid.test.tsx`: scrolls to the first changed cell, to a first
  publication's rings, again after off and on, and never with the overlay off.
- `shift-change-tags.test.ts`: `cellMarksPublishChange` counts published
  changes and leaves out drafts.
- Local demo: Show on grid for a publish whose one change is Robert Brown's
  Monday in North Wing scrolled from the top to that cell; Hide Changes,
  back to the top, then Highlight Changes scrolled there again.
