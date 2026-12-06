# Feature: Alerts say what happened, on the phone

**From build-plan:** feature 63d (part of 63, Alerts say what happened)
**Status:** verified
**Branch:** `feature/63d-mobile-alerts`

## Goal

The phone matches the web (63a to 63c). The Alerts screen lists what happened
under the same day groups, with a dot for what was new and Show older, and
opening it marks everything seen so the bell's count clears. Filters, search,
Mark all read and the read and archive swipes go. The Home tab's badge counts
the work waiting on you, the same count as beside Dashboard (owner,
2026-12-05).

## Design reference

"Phone · Home tab badge" on the "DubGrid Alerts Rethink" canvas, and the
"Staff · phone" view of the inline prototype.

## In scope

- `GET /api/mobile/v1/me/needs-you` (`needsYouResponseSchema`), reading
  `loadNeedsYouCount` (63c).
- `useNeedsYouCount` under the request list's query key, so the realtime
  refresh of requests, the schedule and staff keeps it current; the badge on
  the Home trigger in the iOS, Android and web tab layouts.
- The Alerts screen: `archived: "any"`, `groupAlertsByDay` and
  `formatAlertTime`, the dot, seen on arrival while focused (archived unread
  by id), Show older; rows with no swipe actions whose message stops at three
  lines. The route's search options and the facets hook go.
- The bell's accessible count says "new"; `alerts.mdx`, `dashboard.mdx` and
  `mobile-navigation.mdx` follow.

## Out of scope

- Shift change Before and After on the phone: a row opens its day, as before.
- The notification detail route and the bulk and facets endpoints (older
  builds still call them).

## Build steps

- [x] **Step 1 - The count on the phone** - the mobile route, contract, API
      call, hook and Home badge. _Done when:_ the route and tab layout tests
      pass, including the badge at 2 and none at 0.
- [x] **Step 2 - The Alerts screen** - groups, dot, seen on arrival, Show
      older, simple rows. _Done when:_ the screen's tests pass.
- [x] **Step 3 - Docs and checks** - help pages, the inventory, mobile and web
      type-check, ESLint and the touched suites.

## Data / contracts

- `needsYouResponseSchema` in `@dubgrid/contracts`: `{ count: number }`.
- No migration.

## Verification notes

- Mobile: 152 test files and 1,031 tests in notifications, entry, shared,
  dashboard and schedule components pass; the screen 11/11 and the tab
  layouts 64/64 with the badge cases. Web: the mobile route 2/2 and the auth
  entry points 4/4. Mobile and web type-check and ESLint clean; docs check
  passes.
- Not run on a simulator or device: Metro can't start from a worktree, so the
  native badge and the screen are covered by tests only.
