# Current Feature

## Shift Requests in one view, organized for thousands

**Type:** Fix
**Status:** verified

## The problem

On web, the Shift Requests panel splits active requests across three tabs
(Available shifts, My requests, To approve or All requests) as a grid of
tall cards. Its width grows with the card count, up to 1200px. Mobile already
shows one Requests page of sections (owner, 2026-12-06). But its Needs you and
Your requests sections list every request, and its See all pages have no
filters, day groups or paging.

That holds for a few dozen requests. At thousands (unusual, but it shapes a
better organization), nothing is scannable. The panel is a wall of cards.
Urgency follows when someone asked, not when the shift is. Nothing can be
narrowed down.

## The fix

Build the "Shift Requests in one view" canvas
(https://claude.ai/artifact/UuQp1vaXSfLRK31vTCXxig), which the owner approved
on 2026-12-08 ("Build both").

**Shared rules (both platforms):**

- **Sections**, most urgent first, each shown only when it has something:
  - **Needs you:** requests waiting on the viewer's answer, either a
    teammate's ask aimed at you or, if you approve, a request to decide.
  - **Your requests:** what you asked for.
  - **Open shifts:** shifts anyone can claim.
  - **Team requests:** everything else in flight, for people who see every
    request. These wait on someone else.
- **Order:** soonest shift first, then oldest ask.
- **Overview:** shows each section's full count but only its first few
  items, with See all.
- **See all:** a section's whole list under day headers with a count for
  each day ("Today · Tue, Dec 8 · 46"). It can be filtered by type, focus
  area and staff, and pages 25 at a time ("Showing 25 of 1,240").
- **Where the logic lives:** the section split, ordering, day grouping,
  filtering and counts are one module in `@dubgrid/domain`, used by both
  apps.

**Web:**

- **Tabs:** two, Requests and History, with no counts on the tabs.
- **Panel width:** 760px on both tabs (`dg-panel--cols-2`), never 1200.
- **Rows:**
  - Each request is one row: the shift day, who is involved (`A ↔ B`,
    `A → B`, "You"), one line saying what they asked for, the time left, and
    the answer on the row (Reject and Approve, Decline and Accept, or Claim).
  - A row opens in place to the card's details. The details hold the
    optional decision note and Cancel.
  - One row is open at a time.
- **Overview:** shows 5 rows of Needs you and Your requests and 3 of Open
  shifts and Team requests, each section with See all.
- **See all view:**
  - Back to Requests, then the section title and its count.
  - Type tabs (`SpanTabs` with counts), plus Staff and Focus area filters.
  - Rows grouped under sticky day headers.
  - Show more at the end.
- **Old links:** a link naming an old tab still lands. `available` opens
  Open shifts, `approval` opens Needs you, and `mine` opens Your requests.

**Mobile:**

- **Overview:** every section shows 3 items and its count, with See all.
  Needs you and Your requests get See all pages too.
- **See all pages:**
  - A search field for people, and a Filter button that opens the shared
    `FilterSheet` with checkbox lists for Type, Focus areas and Staff.
  - Day sections with counts.
  - Load more, 25 at a time.
- **Cards and rows stay as they are.**

**What must not break:**

- Every action keeps its confirmation, its work-limit warning and its note:
  Approve, Reject, Accept, Decline, Claim and Cancel.
- Focusing a request from an alert (`focusRequestId` on web, `requestId` on
  mobile) opens the section that holds it and highlights it.
- The History ledger, the iPhone Duo split view, and the schedule's request
  marks.

**Out of scope:**

- **Server paging for active requests.** Active requests expire when their
  shift starts, so the set is bounded by future shifts. Both apps already
  load it for the grid, the dashboard and the alerts count.
- **Bulk approval.** Each approval publishes at once and can warn on its own.

## Build steps

- [x] **0. Prototype.** The "Shift Requests in one view" canvas. Owner
      approved it on 2026-12-08.
- [x] **1. Shared logic.** Add `shift-request-sections` to `@dubgrid/domain`:
  - the section split
  - soonest-shift ordering
  - day grouping with counts
  - type, focus area, staff and search filters, with counts per type

  **Done when:** unit tests cover each rule, including a swap that touches
  two days, a request with no target, and someone who both approves and was
  asked.

- [x] **2. Web Requests and History.** Rebuild the panel's Requests tab as the
      overview and See all view, with rows that open in place. History moves
      into the same 760px panel.
      **Done when:**
  - In the browser, a manager with seeded requests sees the four sections in
    order, and See all opens a filtered, day-grouped list with Show more.
  - Approve from a row runs the existing confirmation.
  - A staff account sees no Team requests.
  - Light, dark and phone width all read correctly.
  - Web tests, type-check and lint pass.
- [x] **3. Mobile sections and See all.** Cap every overview section at 3
      with See all. Add See all pages for Needs you and Your requests. Give every
      See all page search, filters, day sections and Load more.
      **Done when:**
  - In the simulator, the overview and each See all page match the canvas.
  - The filter sheet narrows the list and its counts.
  - Mobile tests pass.
- [x] **4. Docs.** Update `docs/features/shift-requests.mdx` for both
      platforms and record its fingerprint.

## Verify

1. Seed several hundred active requests in a local organization.
2. Sign in as a manager on web. Open Shift Requests, then See all on Needs
   you. Filter it by type and staff. Show more to the end.
3. Approve one from its row.
4. Repeat as staff and at phone width.
5. On mobile, open Requests, then each See all, and use Filter and Load
   more.
