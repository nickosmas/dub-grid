# Fix: open shift cards are full width, and the row opens on hover

**Type:** Fix
**Completed:** 2026-12-29

The last open shift card of each day was narrower than the others: it shared
its line with an Add open shift button that shows only on hover.

A row holding open shifts now folds its add buttons away. Pointing at the row,
or reaching it by keyboard, opens a line with a + under every day from today on.
It waits 120ms, so crossing the row doesn't move the grid, and opens at once
with Reduce Motion on. Where nothing hovers the line is always open. A row with
no open shifts is unchanged.

Design: board E on the "Add open shift button directions" canvas
(https://claude.ai/artifact/9V6rXoEyjad42bCm81X2Jz).
