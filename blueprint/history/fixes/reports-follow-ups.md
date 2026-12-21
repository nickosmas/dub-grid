# Current Feature

## Reports follow-ups: archived names, status, CSV safety, local times

**Type:** Fix
**Status:** verified
**Fixes:** F-285, F-287, F-288, F-289, F-290, F-291, F-292

### The problem

The Reports audit of 2026-12-19 left seven smaller gaps after the correctness fix (archived in `blueprint/history/fixes/reports-correctness.md`):

- A past range names an archived area, shift, absence or schedule note as unknown (F-285).
- A CSV cell starting `=`, `+`, `-` or `@` runs as a formula in a spreadsheet, and Excel garbles accented names without a byte order mark (F-287).
- Suspended people read Active, and Away carries no return date (F-288).
- Request times read in UTC beside local schedule dates (F-289).
- An export of staff contact details proceeds when its audit entry fails (F-290).
- Requests from hidden people show "Unknown employee" (F-291).
- `resolveCurrentPayPeriodRange` is dead and duplicates schedule-core (F-292).

### The fix

- Name lookups load archived rows (areas, shifts, absence types, schedule notes, roles, certifications, departments). The filters offer only current ones. A shift's shared-name suffix compares it with current shifts only.
- CSV: a formula-like cell gets a leading `'` unless it is a plain number. The file starts with a UTF-8 BOM.
- Status comes from `describeEmploymentStatus`, the People page's label: "Suspended until May 20", "Away until Jun 1". Filter options keep the raw status.
- Request instants format in `payload.orgTimezone` with its zone name.
- The export route throws when the audit insert returns an error, so nothing is exported without a record.
- A request is kept only when its requester, and its teammate if there is one, is on the report's people.
- Delete `resolveCurrentPayPeriodRange` and its test.

Must not break: the options-only load, removed people with history, the PDF.

### Build steps

1. [x] All of the above, with tests. Done when: the new tests pass, and the existing ones pass with timestamps now in the organization's zone and the CSV BOM.

### Verify

`npx vitest run src/features/reports src/app/api/reports` in `apps/web`, type-check and lint. Then load a real report.

### Evidence

- An independent review of f361881ce found two bugs, fixed in f51e661fc: Active staff counted a label and read 0, and an empty cell's "-" exported as `'-`.

- 98 report, route and page tests pass. Type-check is clean, and lint is clean on reports.
- Local database (Calm Haven, Nov to Dec):
  - Roster status reads "Away until Oct 30" for an Away person with a return date.
  - No "Unknown" or "Unlabeled" names appear.
  - The Shift requests CSV starts with the BOM.

## Findings

### reports-follow-ups/F-285 [P2] closed - Historical reports lose the names of archived shifts, areas and absence types

**File:** `apps/web/src/features/reports/server/operations.ts:2566`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** Absence types, shift categories, focus areas, roles and certifications are loaded with `archived_at IS NULL`, so a past range that holds an archived one reads "Unlabeled absence", "Unknown shift" or "Unknown North". The product rule is that an absence keeps its real name after its type is archived; jobs already load archived rows for this reason (migration 130). Unverified at runtime; the code path is direct.
**Suggested fix:** Load archived rows for name lookups, as jobs do, and keep `archived_at IS NULL` only where a list offers choices (the filter dropdowns).
**Resolution:**
**Fixed 2026-12-19** on fix/reports-follow-ups: Lookups load archived rows; filters drop them; shift-name peers are current shifts.
Reviewed 2026-12-19 (independent pass over f361881ce): day-off detection skips archived types itself; coverage, ordering and the matrix never list a lookup, so no archived area or shift becomes a row or choice. Closed.

### reports-follow-ups/F-287 [P2] closed - CSV exports aren't guarded against spreadsheet formulas

**File:** `apps/web/src/features/reports/server/operations.ts:1738`
**Found:** 2026-12-19 by /audit (scope: reports; lens: security)
**Why it matters:** `escapeCsvField` quotes commas and quotes but leaves a cell starting with `=`, `+`, `-`, `@`, tab or CR as is. Names, emails and manager notes are user-entered, so a value like `=HYPERLINK(...)` runs when a manager opens the export in Excel or Sheets (CSV injection). The file also has no UTF-8 BOM, so Excel on Windows garbles accented names.
**Suggested fix:** Prefix such cells with a single quote (OWASP guidance) and start the file with a BOM; test both.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-follow-ups: Formula-like cells get a leading quote unless a plain number; the file starts with a BOM.
Reviewed 2026-12-19: the pass confirmed formulas can't pass the number exemption, and found the empty cell's "-" was being quoted; f51e661fc leaves it alone, tested. The BOM survives the client download; nothing parses the CSV. Closed.

### reports-follow-ups/F-288 [P2] closed - Reports read Suspended people as Active and never show Away's return date

**File:** `apps/web/src/features/reports/server/operations.ts:1582`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** Status comes only from `employees.status`; `suspended_at` (migration 101), the return date and a planned status change are never read. A suspended person, who can't sign in and holds a seat, shows "Active" in Roster status, Directory, Account access and the certification matrix.
**Suggested fix:** Derive the item 51 status (Active, Away until a date, Suspended, Archived) with the same helper the People page uses, and show the return date.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-follow-ups: Status via `describeEmploymentStatus` (Suspended, Away until a date); filter options keep the raw key.
Reviewed 2026-12-19: the pass found the directory's Active staff metric compared the new label to "active" and read 0; f51e661fc counts a stored `active` flag (a suspended person included), tested. Local database: Roster status reads "Away until Oct 30". Closed.

### reports-follow-ups/F-289 [P2] closed - Request times read in UTC, not the organization's time

**File:** `apps/web/src/features/reports/shared/table.ts:37`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** Submitted, Decided and Called off at format in UTC, so a call-off at 11 PM Pacific reads as the next day at 7:00 AM UTC beside a schedule date in local time. The product dates everything where the organization is, and the payload already carries `orgTimezone`.
**Suggested fix:** Format instants in `payload.orgTimezone` with its short zone name.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-follow-ups: Instants format in `payload.orgTimezone`.
Reviewed 2026-12-19: an empty or invalid zone falls back to UTC. Closed.

### reports-follow-ups/F-290 [P3] closed - Report exports don't check that the audit entry was written

**File:** `apps/web/src/app/api/reports/operations/export/route.ts:65`
**Found:** 2026-12-19 by /audit (scope: reports; lens: security)
**Why it matters:** The `data.exported` insert's `{ error }` is never read (supabase-js resolves, it doesn't throw), so an export of staff contact data can leave no record with no log line. Other routes read the error.
**Suggested fix:** Read the error and log it to Sentry (or refuse the export, matching the organization export route's choice).
**Resolution:**
**Fixed 2026-12-19** on fix/reports-follow-ups: The export route throws on an audit insert error, so it answers 500 and exports nothing; route test added.
Reviewed 2026-12-19: an audit insert error answers 500 with no file. Closed.

### reports-follow-ups/F-291 [P3] closed - Shift requests from hidden people show as "Unknown employee"

**File:** `apps/web/src/features/reports/server/operations.ts:1298`
**Found:** 2026-12-19 by /audit (scope: reports; lens: all)
**Why it matters:** Hidden (internal) people are left out of the employee lists, but `matchingShiftRequests` doesn't require the requester or teammate to be on them, so their requests appear as rows naming "Unknown employee". Call-offs and staff activity already drop them.
**Suggested fix:** Keep a request only when its requester is on the report's people (or a removed person with history), as `calloffRows` does.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-follow-ups: A request needs its requester and any teammate on the report's people.
Reviewed 2026-12-19: `employeeById` holds current and archived staff, so only hidden accounts drop; an open-shift pickup with no teammate stays. Closed.

### reports-follow-ups/F-292 [P3] closed - resolveCurrentPayPeriodRange is dead and duplicates schedule-core

**File:** `apps/web/src/features/reports/server/operations.ts:528`
**Found:** 2026-12-19 by /audit (scope: reports; lens: quality)
**Why it matters:** Only its tests call it; the page uses `resolvePeriodPreset`, and `getContainingPayPeriodStartIso` in `@dubgrid/schedule-core` is the shared pay-period rule. A second copy can drift.
**Suggested fix:** Delete it and its tests.
**Resolution:**
**Fixed 2026-12-19** on fix/reports-follow-ups: Deleted with its test.
Reviewed 2026-12-19: no other caller. Closed.
