# Current Feature

## Request History as a paged ledger

**Type:** Fix
**Status:** verified

## The problem

The Shift Requests panel's History tab (`apps/web/src/components/ShiftRequestBoard.tsx`)
fetches every decided request in the organization at once. The
`fetchShiftRequests` action in `app/api/schedule/requests/route.ts` pages
through all of them with `fetchAllRows`, and the client filters and sorts them
in the browser (`components/shift-requests/request-history.ts`). It then draws
every one as a full card, about 300px tall, in a three-column grid.

That works at the four requests in the screenshot. At thousands it fails in
several ways:

- Opening the tab means several round trips and the whole history in the browser.
- The page draws thousands of cards, which nobody can scan.
- The History tab count reads "1,284". History isn't waiting on anyone, so the
  count means nothing (product rule from item 63: counts are for work waiting).

## The fix

Build design A, "History as a ledger", from the "Request history at scale"
design canvas (https://claude.ai/artifact/1KAo1nw6MMky9BDuZv5vzY). The owner
picked it on 2026-12-07.

**Server: a paged history action.** A new `fetchShiftRequestHistory` action on
`/api/schedule/requests` returns one page at a time:

- **Order:** newest decision first, by `resolved_at` desc and then `id` desc,
  with a keyset cursor `(resolvedAt, id)`. No offsets.
- **Page size:** 25.
- **Filters, all applied in the query:**
  - outcome: all decided statuses, or one of them
  - type
  - people (the requester or the target)
  - shift dates (the requester's or the target's shift date, with the same
    semantics as today)
- **Scope:** the same rules as `fetchShiftRequests`. Reviewers see the whole
  organization. Everyone else sees only requests they made or were asked to
  take, and the server enforces that.
- **Hidden staff:** excluded in the query rather than after it, so pages and
  counts agree. The absence-name mask applies as it does today.
- **Counts:** the first page also returns the count for each outcome under the
  current filters (one head count per status, run in parallel). Every page
  returns the full count for each month it touches, so a month header can say
  "30" while 17 are loaded.

**Client: the ledger.**

- **No count on the History tab.**
- **Outcome is a segmented control (`SpanTabs`).** It shows a quiet count per
  choice (All, Approved, Rejected, Cancelled, Expired, labels from
  `@dubgrid/domain`) and replaces the outcome dropdown. Shift dates, Types and
  Staff stay as they are.
- **One row per request**, grouped under month headers that stay at the top
  while scrolling ("November 2026 · 30"). Each row shows, in this order:
  - the decision date and time
  - the person, or the pair (`A ↔ B`, `A → B`), with "You" for the viewer
  - one line saying what happened
  - the type · outcome pill
  - a chevron
- **A row opens in place** to show the existing card's details: the shift boxes,
  the job chip, the requested and decided lines, and the note. One row is open
  at a time.
- **Paging:** "Showing 50 of 1,284" with a Show older button that loads the
  next page (`useInfiniteQuery`). When nothing is left, an end line takes its
  place.
- **Loading and empty states:** the existing skeleton, and the empty state with
  Clear filters.

**What must not break:**

- The other three tabs and `fetchShiftRequests`, which still serves them, the
  dashboard and the schedule.
- Server-side scope for staff.
- The hidden-staff rule.
- The absence mask.
- Focusing a request from an alert (`focusRequestId`). A focused request that
  isn't loaded falls back to the top of the list. Opening a history row from an
  alert isn't in scope.

**Out of scope:**

- Mobile, whose request History already pages by its own route
  (`/api/mobile/v1/shift-requests/history`).
- Design B.
- Any migration. `idx_shift_requests_org_status` covers an organization's
  decided rows, and sorting a few thousand rows per organization is cheap.

## Build steps

- [x] **1. Server: paged history action.** Put the query in one helper beside
      the route: the scope, the filters, hidden staff, the keyset cursor and the
      counts. Add the `fetchShiftRequestHistory` action and a client wrapper in
      `features/schedule/client/api.ts`. First, check whether any decided row can
      have a null `resolved_at` (every expiry path sets it). If some can, order
      with `nullsFirst: false` and keep their place stable by `id`.
      **Done when:** route tests prove all of the following:
  - pages follow each other without gaps or repeats
  - each filter narrows the page and the counts alike
  - staff get only their own requests
  - hidden staff are excluded from rows and counts
  - month counts cover the whole month

- [x] **2. Client: the ledger.** Switch the History tab to `useInfiniteQuery`
      on the new action:
  - Drop the History tab's count.
  - Put the outcome `SpanTabs` with counts in place of the outcome dropdown.
  - Render the month-grouped rows that open in place, with Show older and the
    end line.
  - Remove `filterRequestHistory` and its test if nothing else uses them.

  **Done when:**
  - In the browser, as a reviewer with seeded history, History shows 25 rows
    under month headers.
  - Show older adds 25 more.
  - Picking an outcome or a staff member refetches and updates the counts.
  - A row opens to its full details.
  - A staff account sees only its own requests.
  - Light and dark both read correctly.
  - `npm run type-check`, `npm run lint` and the web tests pass.

## Verify

1. Seed several hundred decided requests in a local organization.
2. Sign in as a reviewer, open Shift Requests, then History.
3. Confirm the network shows one small request per page, not the whole history.
4. Confirm the month headers and outcome counts match the database.
5. Load older pages to the end.
6. Repeat as a staff account and as a phone-width viewer.
