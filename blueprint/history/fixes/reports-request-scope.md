# Current Feature

## Reports build only the report asked for

**Type:** Fix
**Status:** verified
**Fixes:** F-286

### The problem

Every Generate and export built all 14 reports and sent them all (F-286). The schedule matrix rescanned every entry for each person and day, and staff hours and activity rescanned per person. Measured at 200 staff over 90 days (12,857 shifts): 2.0 s to build and 665 KB of JSON per request, with everyone's email and phone sent along with Coverage.

### The fix

- Index entries once by person and by person and day (`groupBy`), so no loop rescans every entry.
- The page sends the report it generates (`report`, in the query key); the route refuses a request without one unless it asks for filter options only, telling an old open page to refresh.
- `loadOperationsReport` loads coverage only for Coverage and Shift period summary, and returns `scopeReportPayload`: the report's own rows (both mentoring lists for either mentoring report), the period summary and the matrix dates.
- The export builds only its report.

Must not break: any report's table, totals, CSV or PDF; the options-only load.

### Build steps

1. [x] All of the above, with tests. Done when: every report's table and totals are the same scoped as unscoped, and the route tests pass with the report named.

### Verify

`npx vitest run src/features/reports src/app/api/reports "src/app/(app)/reports"` in `apps/web`, type-check and lint. Then generate two reports on the page.

### Evidence

- Synthetic 200 staff by 90 days: build time 2.0 s to 49 ms.
- Local database (Calm Haven, Nov to Dec): Staff hours 22 KB in 137 ms; Coverage 8 KB with no email address; a request without a report gets 400 "Refresh the page, then generate the report again."
- On the page, Staff hours then Employee directory each fetched with their own `report` and rendered.
- An independent review of 6a80a5ec6 found the mentoring totals bug, fixed in 92956590d with a failing-first test.
- 103 report, route and page tests pass; type-check and lint are clean.

## Findings

### reports-request-scope/F-286 [P2] closed - Every report request computes all 14 reports, slowly, and ships them all

**File:** `apps/web/src/features/reports/server/operations.ts:1648`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** `buildOperationsReportPayload` always builds every report. The schedule matrix filters all entries for every person and day (O(people x days x entries)), coverage scans all entries for every requirement and day, and staff hours rescans per person. Measured at 200 staff x 90 days (12,857 shifts, 30 requirements): 3.8 s of CPU and a 1 MB JSON payload per Generate and per export, growing faster than linearly. The response also carries every person's email and phone when the viewer asked for Coverage.
**Suggested fix:** Index entries by person and by date once; build only the requested report (pass `report` to the route, keep the options call separate); return only that report's rows.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-request-scope: Entries are indexed by person and by person and day; the request names its report, which alone is built into the response, and coverage loads only for the two reports that show it.
Reviewed 2026-12-19 (independent pass over 6a80a5ec6): the indexes give the same rows in the same order; only the two routes and the page call the loaders. It found the mentoring reports' totals read each other's rows and went to 0 when scoped; 92956590d keeps both, and a test now compares every report's table and totals scoped and unscoped. Closed.
