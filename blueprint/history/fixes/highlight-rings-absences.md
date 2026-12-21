# Fix: Highlight changes rings a first publication's absences too

**Type:** Fix
**Status:** complete
**Branch:** `fix/highlight-rings-absences`

### The problem

Reported by the owner, 2026-12-15: after Show on grid, some items weren't
highlighted, absences among them. #1192 rang only the shifts a period's first
publication put out and left its absences, the day off included, unmarked:
`ringsFirstPublication` skipped a day with an absence, the grid skipped a
whole-day absence cell and the absence beside a shift, and an absence run stayed
one bar. The banner's count left them out too.

### The fix

Owner decision, 2026-12-15: everything a first publication put out is ringed,
absences and the day off included, with no badge.

- `ringsFirstPublication` counts a day holding an absence.
- The grid rings a whole-day absence, and an absence beside a shift, on a day
  the page says a first publication put out.
- `buildRowAbsenceRuns` lets such a day stand alone, as it already does for a
  later publish's change, so each ringed day keeps its own pill.
- The banner counts them, and Show on grid turns on for a first publication of
  absences alone.

### Verify

- Unit: `publishMarksAnything` marks a first publication's absence; the grid
  rings two whole-day absences of a run, each on its own pill, with ", new".
- Browser (local demo): Show on grid for the Dec 10 first publication of Dec 27
  to Jan 2 rings every X, Ofc and 0.3 beside the shifts; the banner reads
  "254 new" for its 254 changes.
