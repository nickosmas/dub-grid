# Fix: Highlight changes shows everything its banner counts, on days that have passed since

**Type:** Fix
**Status:** complete
**Branch:** `fix/highlight-new-on-days-past-since`

### The problem

Reported by the owner on production, 2026-12-15. Show on grid for a Dec 4
publish of Nov 29 - Dec 12 read "3 changed · 2 notes", but the grid marked
only Dec 7 and Dec 9. Dec 4's change, a day off replaced by a Day and an
Evening shift, carried no mark: both shifts are New, and Highlight changes
dropped New on every day before today (2026-12-01). The banner and Publish
History still counted the day, so the claim and the grid disagreed. A period's
first publication had the same gap: its rings stopped at today, and Show on
grid (`publishMarksAnything`) turned the overlay off for it even where #1192
rings its shifts.

### The fix

"Past" is measured when the change was published, not today. A New (or
Picked up) on a day that had already passed when it was published still means
nothing and stays unmarked; a day that has passed since keeps the mark its
publish gave it.

- `publishedNewIsStale` in `shift-change-tags.ts` decides it from the
  change's `publishedAt` in the organization's time zone; tag resolution and
  both grid filters use it.
- `ringsFirstPublication` in `publish-notice.ts` decides a first
  publication's rings the same way; the page's `firstPublishedForKey`, the
  banner count and `publishMarksAnything` (Show on grid) share it.

Unchanged: staff and mobile surfaces still show no change tag on a past day
(2026-12-01); drafts; Changed, Removed and request chips.

### Verify

- Unit: a day off replaced by two shifts, published the same day and viewed
  after it passed, reads New, New; a New on a day already past when published
  reads nothing; the grid rings the first and not the second; Show on grid
  turns on for a first publication's worked days and not for its absences.
- `tsc`, the three affected test files (258 tests).
