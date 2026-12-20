# Current Feature

## Reports read the same rules as the schedule

**Type:** Fix
**Status:** verified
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

1. [x] Overtime by week, day off, call-off filter, area filter (pure builder) with
       tests. Done when: the new tests pass and existing report tests pass.
2. [x] Coverage through the shared engine. Done when: a dated need and mentored
       credit change the report's row as they change the Staffing check, tested.
3. [x] PDF encoding. Done when: a PDF of "José Muñoz" holds those bytes and the
       fonts name `WinAnsiEncoding`, tested.

### Verify

`npx vitest run src/features/reports src/app/api/reports` in `apps/web`, type
check, lint; generate Staff hours, Coverage and a PDF locally.

### Evidence

- `npx vitest run src/features/mobile/server src/features/reports src/app/api/reports src/app/api/mobile`
  in `apps/web`: 44 files, 448 tests pass. `tsc --noEmit -p apps/web` clean;
  lint clean on the changed files.
- Local database (Evergreen Care Home, a temporary requirement and an added
  open shift, removed afterwards): the report loaded in about 200 ms, its
  Coverage required and filled equalled the dashboard summary (24/6, then
  27/9 with the need), the need raised its day from 2 to 5, and a 90-day
  range read in pieces. Calm Haven's Staff hours showed 11.5 overtime hours
  for one person over 40 in a week. A Coverage PDF built from the payload.

## Findings

### reports-correctness/F-279 [P1] closed - Staff hours overtime ignores the Sunday-to-Saturday week

**File:** `apps/web/src/features/reports/server/operations.ts:1008`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** The threshold is `40 * ceil(days / 7)` over the whole range, so a 14-day range lets someone work 50 hours in one week and 0 the next with no overtime (probe: 50 h, overtime 0), and a 7-day range that crosses a Sunday compares hours from two different weeks. The product's rule, and `WEEKLY_OVERTIME_HOURS` / `daysInWeekWith` in `@dubgrid/schedule-core` used by Auto-build and the work-limit warnings, is 40 hours per Sunday-to-Saturday week. Managers read this column for payroll and labor cost; it under-reports overtime.
**Suggested fix:** Bucket each person's hours by Sunday-to-Saturday week using the shared constant, sum the excess per week, and report only whole weeks (or say a week is partial). Add a test for 50 h in week one, 0 in week two.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-correctness: `overtimeHoursOnDates` sums each person's published hours per Sunday-to-Saturday week (`WEEKLY_OVERTIME_HOURS`), the load reaches the whole weeks the range touches (`getReportWeeksWindow`), and a day carries the hours that took its week past 40. Tests: 50 h in week one reads 10 overtime over a two-week range, and a mid-week range counts the week's earlier hours.
Reviewed 2026-12-19 (independent pass over the branch diff): week window, mid-week starts and the date filter correct; the wider row fetch feeds only the weekly hours. Closed.

### reports-correctness/F-280 [P1] closed - The Coverage report counts staffing its own way and disagrees with the Staffing check

**File:** `apps/web/src/features/reports/server/operations.ts:1224`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** The report re-implements coverage from `coverage_requirements` alone. It ignores `day_staffing_needs` (open shifts added from Day, migrations 161/171, which the product says show "wherever coverage gaps do"), the organization's mentored coverage credit (`mentoredCoverageCreditPercent`), and the rest of `computeCoverageCategorySnapshots` in `@dubgrid/schedule-core`, which the Schedule's Staffing check uses. The same day can read fully staffed in Reports and short on the Schedule, breaking "every staffing insight is measured on the schedule and must be exact". Period summary's open slots and coverage % inherit the error.
**Suggested fix:** Build the report's rows from `computeCoverageCategorySnapshots` on the published schedule, passing dated needs and the coverage rule config, so Reports and the Schedule share one count. Add a parity test against the shared engine.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-correctness: the report's loop is gone; `fetchPublishedCoverageSnapshots` (mobile server data) runs the dashboards' engine inputs on the published schedule in spans of 31 days, and `coverageCellsFromSnapshots` maps them. Against the local database (Evergreen Care Home, temporary requirement and need, removed afterwards) the report's required/filled equalled the dashboard summary (27/9), and an added open shift raised its day from 2 to 5. Like the Staffing check, it counts people by their home area.
Reviewed 2026-12-19: the independent pass found the engine counted only people Active today, dropping past work by anyone since Away or offboarded; `fetchPublishedCoverageSnapshots` now adds them from the range's published rows. A/B on the local database with one person made Away: 79 filled without the repair, 83 with it, as when Active. Chunking, date keys and row keys checked. Closed.

### reports-correctness/F-281 [P1] closed - A schedule-area filter drops people who worked there outside their home area

**File:** `apps/web/src/features/reports/server/operations.ts:919`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** `currentReportEmployees` keeps a person only when their own `focus_area_ids` include a filtered area, before any shift is read. Someone floated into South from North counts in South's coverage unfiltered but vanishes when the report is filtered to South (probe: scheduled 1 unfiltered, 0 filtered, and no Staff hours row). Coverage, hours and the schedule matrix for an area all change with the filter, which is exactly when a manager is asking about that area.
**Suggested fix:** Filter work by where the shift was (the segment's area, as `segmentMatchesFocusAreas` already does) and let a person in when any of their work in range matches, not only by their home area. Add a float test.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-correctness: a person is in an area's report when it is their home area or any published work in range was there; hours still count only that area's work, and whole-day absences stay with home areas. Coverage follows the Staffing check (F-280). Test: a South shift by a North person reads 10 h under a South filter.
Reviewed 2026-12-19: the absence area filter keeps everyone with no filter set; the area filter is shared by current and removed staff. Closed.

### reports-correctness/F-282 [P1] closed - PDF exports print "?" for accented letters in names

**File:** `apps/web/src/features/reports/server/operations.ts:2147`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** `encodeWinAnsiHex` passes only ASCII 32-126 and a handful of symbols; every other character becomes `?`, though WinAnsi holds the whole Latin-1 range. "José" exports as "Jos?" (probe confirmed), as would Muñoz, Renée or Zoë, on every PDF report including the directory and schedule matrix. Names in a printed staff document are wrong.
**Suggested fix:** Map U+00A0-U+00FF to their single bytes and the WinAnsi 0x80-0x9F extras (curly quotes, en dash, euro); for anything outside WinAnsi, embed a Unicode font or transliterate rather than print `?`. Add a test with accented names.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-correctness: both fonts declare `/WinAnsiEncoding`, Latin-1 and the WinAnsi extras encode as their bytes, and anything else drops its accents before `?`. Tests: José Muñoz, Zoë Šimić, Nguyễn -> Nguyen.
Reviewed 2026-12-19: the independent pass found a decomposed accent ("Jose" plus U+0301) printed "?"; text is composed (NFC) first and a lone mark drops. WinAnsi table checked against cp1252. A rendered PDF shows José Muñoz and Résidence Côte. Closed.

### reports-correctness/F-283 [P2] closed - Call-offs ignore the People, shift and job filters

**File:** `apps/web/src/features/reports/server/operations.ts:1532`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** `calloffRows` filters by date and the requester's home area only, never by `employeeIds`. Filtering Absences and call-offs to one person still lists everyone else's call-offs (probe: filtered to Bo, got Ann's call-off), while the absence rows beside them are filtered.
**Suggested fix:** Apply `employeeIdSet` (and the same area rule F-281 settles on) to call-off rows, with a test.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-correctness: call-offs honor the People filter, and the area filter also matches the called-off shift's area. Test: filtered to one person, another's call-off is gone.
Reviewed 2026-12-19: People filter path confirmed. Closed.

### reports-correctness/F-284 [P2] closed - The regular day off counts as an absence

**File:** `apps/web/src/features/reports/server/operations.ts:1003`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** Every published whole-day absence counts, including the organization's day off absence (the Schedule Rules setting `resolveDayOffAbsenceType` reads). A full-timer with two days off a week shows 2 absences a week in Staff hours, Staff activity, Period summary and Absences and call-offs (probe: 2 days off read as 2 absences). The product already treats the day off as not an absence elsewhere (the Away-all-period group). Absence counts, the figure a manager uses to spot attendance problems, are inflated by design.
**Suggested fix:** Resolve the day off absence type with the shared helper and leave it out of absence counts and the Absences report (or show it in its own column).
**Resolution:**
**Fixed 2026-12-19** on fix/reports-correctness: the day off (`resolveDayOffAbsenceType` over `coverage_rule_config`) is left out of every absence count and the Absences report; the matrix still shows it. Tests cover detection by name and the "none" setting.
Reviewed 2026-12-19: day off resolution and exclusion confirmed. Closed.
