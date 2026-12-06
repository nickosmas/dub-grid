# Feature: A count beside Dashboard for the work waiting on you

**From build-plan:** feature 63c (part of 63, Alerts say what happened)
**Status:** verified
**Branch:** `feature/63c-pending-count`

## Goal

Pending work is counted where it is done: a quiet gray count beside Dashboard
in the web nav, on every page, that drops only when each item is answered and
is gone at zero. Managers count each request to approve, plus one for
unpublished changes and one for shifts short of coverage today or tomorrow;
staff count only the swaps waiting on their answer (owner, 2026-12-05).

## Design reference

"Web · Pending count beside Dashboard" on the "DubGrid Alerts Rethink" canvas,
option A (quiet count). The owner asked to continue with the recommendation.

## In scope

- `countNeedsYou` and `isSwapAwaitingAnswer` in `@dubgrid/domain`, so web and
  mobile (63d) count alike.
- `loadNeedsYouCount` on the server, with the loaders the phone's Home uses
  (requests, draft comparisons, coverage), and `GET /api/needs-you`.
- A query under the notifications key (a new alert refreshes it) that also
  refreshes when the request list is invalidated (answering a request).
- The count beside Dashboard in the nav and in the narrow-width menu;
  `docs/features/dashboard.mdx` says so.

## Out of scope

- Mobile's Home tab badge (63d).
- Any change to the Dashboard's Needs you card.

## Build steps

- [x] **Step 1 - Shared count** - `countNeedsYou` and `isSwapAwaitingAnswer`.
      _Done when:_ domain tests pass.
- [x] **Step 2 - Server count** - `loadNeedsYouCount` and `GET /api/needs-you`
      (any member, effective organization, `as=user` for a manager in user
      view). _Done when:_ loader and route tests pass.
- [x] **Step 3 - The count beside Dashboard** - `useNeedsYouCount`, the badge
      in the nav and the menu, the docs. _Done when:_ Header tests pass and the
      count shows in the browser.
- [x] **Step 4 - Checks** - type-check, lint, docs check, and the PR's CI.

## Files / areas

- `packages/domain/src/needs-you.ts` (+ test)
- `apps/web/src/features/dashboard/server/needs-you.ts` (+ test),
  `apps/web/src/app/api/needs-you/route.ts` (+ test)
- `apps/web/src/features/dashboard/client/api.ts`,
  `apps/web/src/hooks/useNeedsYouCount.ts`, `apps/web/src/lib/query-keys.ts`
- `apps/web/src/components/Header.tsx`, `MobileNavSheet.tsx`,
  `apps/web/src/__tests__/Header.test.tsx`
- `docs/features/dashboard.mdx`, the documentation inventory and manifest

## Data / contracts

- **Load-bearing:** `countNeedsYou(input)` and `isSwapAwaitingAnswer(request,
employeeId)` in `@dubgrid/domain`; 63d uses both.
- `GET /api/needs-you?orgId=<uuid>[&as=user]` returns `{ count: number }`.
- No migration.

## Notes for the AI

- Product rules: "Alerts (item 63)" in `project-overview.md`.
- Unpublished changes count from today on, through 62 days, for someone who
  can edit shifts; requests to approve for someone who can approve them;
  short shifts for today and tomorrow (the dashboard's "high" urgency),
  counting drafts only for an editor.
- Work in `/tmp/dg-pending63-1796531801` on `feature/63c-pending-count`.

## Verification notes

- Domain 5/5, loader 5/5, route 4/4, Header 39/39 (with the count and the
  user-view case); auth entry-points 4/4; web type-check and ESLint clean;
  `npm run docs:check` passes after re-recording the pages the Header and the
  new route touch.
- Browser: `/api/needs-you` answered 200 with `{ count: 0 }`; with one request
  waiting on approval, the nav read "Dashboard 1" in the quiet count and its
  link "Dashboard, 1 waiting on you".
- E2E: the pull request's workflow is the gate.
