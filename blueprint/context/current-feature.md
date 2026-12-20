# Current Feature

## Reports read the same rules as the schedule

**Type:** Fix
**Status:** in progress
**Fixes:** F-279, F-280, F-281, F-282, F-283, F-284

### The problem

The Reports audit (2026-12-19) found that Reports works out staffing, overtime
and absences by its own rules, which disagree with the rest of the app, and
that PDF exports garble names:

- **F-279** Overtime is `40 x ceil(days / 7)` over the whole range, not 40
  hours per Sunday-to-Saturday week (`WEEKLY_OVERTIME_HOURS`).
- **F-280** Coverage re-implements staffing from `coverage_requirements`,
  ignoring added open shifts (`day_staffing_needs`), the mentored credit, and
  the day-specific-over-every-day requirement rule the Staffing check uses.
- **F-281** A schedule-area filter keeps only people whose home area matches,
  so work done in that area by anyone else drops out of hours.
- **F-282** The PDF writer prints `?` for every letter outside ASCII, and its
  fonts declare no encoding.
- **F-283** Call-offs ignore the People filter.
- **F-284** The organization's day off absence counts as an absence.

### The fix

- Overtime: hours past 40 in each Sunday-to-Saturday week, from all of the
  person's published work in that week (the load reaches the whole weeks the
  range touches), counted on the in-range days they fall on.
- Coverage: the shared `assembleDashboardCoverage` engine on the published
  schedule, through the same server builder the dashboards use, so a Coverage
  row is the Staffing check's number for that day. Period summary's open slots
  and coverage % come from the same snapshots. The report's own loop goes.
- Area filter: a person is in an area's report when it is their home area or
  any of their published work in range was there. Hours still count only the
  work in the area.
- PDF: both fonts use `WinAnsiEncoding`; Latin-1 and the WinAnsi extras encode
  as their bytes; anything else drops its accents before falling back to `?`.
- Call-offs: People filter applies; the area filter matches the requester's
  home area or the called-off shift's area.
- Day off: resolved with `resolveDayOffAbsenceType` from the organization's
  coverage rule config; left out of absence counts and the Absences report,
  still shown in the Schedule matrix.

Must not break: published-only reads (F-164), hidden people, removed people
with history, DST hour counting, the options-only load.

### Build steps

1. Overtime by week, day off, call-off filter, area filter (pure builder) with
   tests. Done when: the new tests pass and existing report tests pass.
2. Coverage through the shared engine. Done when: a dated need and mentored
   credit change the report's row as they change the Staffing check, tested.
3. PDF encoding. Done when: a PDF of "José Muñoz" holds those bytes and the
   fonts name `WinAnsiEncoding`, tested.

### Verify

`npx vitest run src/features/reports src/app/api/reports` in `apps/web`, type
check, lint; generate Staff hours, Coverage and a PDF locally.
