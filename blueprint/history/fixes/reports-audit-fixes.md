# Current Feature

## Reports count every published shift as it was worked

**Type:** Fix
**Status:** verified
**Fixes:** F-279, F-280, F-281, F-282, F-283, F-284, F-285, F-286, F-287, F-288, F-289, F-290, F-291, F-292, F-293, F-294, F-295

### The problem

The second Reports audit (2026-12-19) found what the first round of fixes left:

- A day worked on a shift, area or job placement since archived or changed dropped out of every report, because published segments resolved only against today's placement pool.
- Breakdowns, filtered hours and mentoring used a shift's default times, not the cell's own.
- An org-wide shift counted 0 hours under an area filter.
- Employee directory and Account access showed email and phone to Admins without contact-details access.
- An approved call-off was listed twice; "Shifts" counted days; Overtime alerts counted hidden rows; two totals printed unrounded; request times ignored a double shift's own times and didn't name both days overnight; "No roles" ignored the organization's term.
- No rate limit; people-only reports loaded the schedule; coverage loaded every publish change; report responses carried the filter lists; the loader and several metrics were untested.

### The fix

- Published segments resolve against every shift and job, archived or no longer placed (`buildPublishedSegmentDetails`).
- A resolved entry's segments carry the cell's custom times and their clock hours.
- An org-wide shift counts in the cell's area.
- Contact details follow `canViewEmployeeDetails` (`canSeeContactDetails`): without it the loader strips email, phone and invitation addresses and the tables leave the Email and Phone columns out.
- Approved call-offs stand for the absence they wrote; shifts are counted per shift; alerts count shown rows; totals round; request times pair by segment with both days overnight; role placeholders use the organization's term.
- Both report routes rate-limit per person; Employee directory, Roster status, Certifications and roles and Account access skip the schedule, requests and notes; coverage reads publish dates only; scoped reports carry no filter lists.
- Tests: the loader, every changed rule, request and call-off metrics, a fixed clock on the page test, and the scoped-report check now built as the route loads each report.

### Left open

- F-296 (unpaged coverage requirements) stays unverified: it spans Settings, bootstrap and Gridmaster readers beyond Reports, and no organization is known near the cap.
- F-291 in part: coverage now reads publish dates without their changes, but each 31-day span still loads its own lookups. The spans run in parallel, so it costs database work rather than wait, inside the shared engine the mobile dashboards use too.
- F-295 in part: report responses no longer carry the filter lists. The schedule read still re-reads areas, shifts and jobs (three small parallel queries) and pages at 500, which is deliberate for its heavy rows. The preview table's render cost is taken up with column sorting.

### Verify

`npx vitest run src/features/reports src/app/api/reports "src/app/(app)/reports" src/__tests__/published-shifts.test.ts src/__tests__/archived-job-history.test.ts` in `apps/web`, `packages/data-access` tests, type-check and lint.

### Evidence

- The archived-shift tests fail on the old code and pass on the new.
- 522 web tests across reports, published shifts, calendar feed, analytics, export, mobile and organization server code pass; 29 data-access tests pass.
