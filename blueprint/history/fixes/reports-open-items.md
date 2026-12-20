# Fix: Reports' last open items: paged coverage needs and one read per report

**Type:** Fix
**Status:** complete
**Fixes:** F-291 (the rest), F-295 (the rest), F-296
**Follows:** `reports-audit-fixes.md`

## Problem

The second Reports audit's fixes left three items open:

- **F-296:** coverage requirements were read in one request everywhere, so an organization past PostgREST's 1,000-row cap would see required counts quietly read low in Coverage, on the dashboards and in Settings.
- **F-291:** the Coverage report ran the dashboards' whole input load once per 31-day span, re-reading areas, assignments, staff, labels and every shift request in range, none of which a report uses.
- **F-295:** the published schedule read loaded areas, shifts and jobs only after its last page, though Reports had already loaded shifts and jobs, and areas were never used.

## Fix

- **Paging:** every list read of `coverage_requirements` pages on `id` (shared open-shift context, bootstrap, Settings config, `lib/db/config.ts`, Gridmaster schedule). The shared context pages its active staff too. The Gridmaster schedule view also pages its schedule cells and shift requests. Added open shifts (`day_staffing_needs_in_range`) page on the function's unique order.
- **Coverage report:** `fetchPublishedCoverageSnapshots` reads each input once for the whole range (open-shift context, publish dates, published schedule, added open shifts) and assembles once. No shift requests, volunteer marks or assignment labels. The segment adapter is shared with the dashboards' inputs.
- **Schedule read:** `fetchPublishedShiftRows` no longer reads areas, starts its shift and job read beside the first schedule page, and takes `segmentLookups` from a caller that has them. Reports pass the shifts and jobs their filters already load, now read with the full columns.

Page size stays 500. The paging helpers stop at a short page, so a page at the 1,000 cap would end paging early if production's `max_rows` were ever lower; F-295's 1,000 was declined for that reason, as `fetchAllRows` and the oversight reads already record.

The Coverage report still reads the schedule separately from the report's own schedule read. The two run in parallel and differ in shape (the coverage engine wants the mobile rows with hidden staff filtered), so sharing one would make the report wait on the read rather than save time.

## Verify

`npx vitest run` in `apps/web` (unit), `packages/data-access` tests, type-check and lint.

## Evidence

- All 819 web unit test files (8,569 tests) and the data-access tests pass; type-check and lint are clean.
- The Gridmaster view test (1,200 cells under a 1,000-row cap) and the Coverage report test (a 90-day range reads coverage requirements, the schedule and publish history once, and no shift requests) fail on the old code and pass on the new.
- Against the local database, `day_staffing_needs_in_range` accepts the four order columns with a range, and refuses an unknown one (42703), so the order is checked by the server.
