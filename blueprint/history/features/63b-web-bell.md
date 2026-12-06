# Feature: The web bell counts what's new

**From build-plan:** feature 63b (part of 63, Alerts say what happened)
**Status:** verified
**Branch:** `feature/63b-web-bell`

## Goal

The bell's count is what's new since you last looked, and opening the bell
counts as looking: the count clears, while the rows that were new keep their dot
for that opening. The menu reads like the Alerts page (63a): a dot, the title,
the message and a time, with View all alerts at the foot. Mark all read and its
confirmation go (owner, 2026-12-05).

## Design reference

The "Bell menu" view of the approved inline prototype (2026-12-05) and the rows
of the shipped Alerts page (63a): no type icon, no blue row background, an 8px
brand dot for new, the time from `formatAlertTime`.

## In scope

- Opening the bell marks every alert seen once its list has loaded, and the
  badge refreshes to nothing. Rows new at that moment keep their dot while the
  menu is open.
- Rows match the Alerts page: dot, title, message, time; the type icons and
  the unread row tint go.
- The header loses Mark all read and its confirmation.
- Copy: the button and badge say "new", not "unread".
- `docs/features/alerts.mdx` describes the bell.

## Out of scope

- The pending count beside Dashboard (63c) and mobile (63d).
- Which alerts the menu lists (still the latest 20) and where a row goes.

## Build steps

- [x] **Step 1 - Opening the bell marks what's new seen** - once the list
      loads in an open menu, the ids that were unread keep a dot, the page calls
      `markAllNotificationsRead` once and the notifications queries refresh, so
      the badge clears. _Done when:_ a test opens the bell with an unread alert
      and sees the dot, one mark-all call and the count gone after refresh.
- [x] **Step 2 - Rows read like the Alerts page, and Mark all read goes** - no
      icon, no tint, a dot, the time from `formatAlertTime`; the header keeps
      only its title; copy says "new". Unused icon components go. _Done when:_
      the bell tests pass with the new labels and no Mark all read.
- [x] **Step 3 - Docs** - `docs/features/alerts.mdx` says the bell counts
      what's new and clears when opened, and its evidence fingerprint is
      recorded again. _Done when:_ `npm run docs:check` passes.
- [x] **Step 4 - Alerts stay short** (owner, 2026-12-05: "make sure each alert
      isn't too long, bulk items do not have to show all details") - a list in
      an alert names at most three and how many more: a shift change about
      several days names the days (one day keeps its line), and department
      changes their departments; emails keep every item. On the Alerts page and
      in the bell a line stops at three, and a shift change with Before and
      After shows no line, which only repeated the cards. `draft-publish.mdx`
      and `alerts.mdx` say so. _Done when:_ the alert and row tests pass.
- [x] **Step 5 - Checks** - type-check, lint, the web tests touching the bell
      and Header, and the alerts E2E spec in CI.

## Files / areas

- `apps/web/src/components/NotificationBell.tsx` (+ test)
- `docs/features/alerts.mdx`, `internal/documentation/accuracy-manifest.json`

## Data / contracts

- None. The badge stays `fetchUnreadNotificationCount`; "new" is unread, and
  looking marks read.

## Testing

- Component tests for the mark-on-open and the row labels (ordering logic:
  the dot set is captured before the mark).
- E2E: `e2e/alerts-states.spec.ts` "alerts from the header bell" keeps passing.

## Notes for the AI

- Product rules: "Alerts (item 63)" in `project-overview.md`. The bell counts
  what's new, never pending work, and has no Mark all read.
- The Gridmaster portal renders the same bell with `onViewAll` and
  `onOpenItem`; both keep working.
- Work in `/tmp/dg-bell63-1796526999` on `feature/63b-web-bell`.

## Verification notes

- `npm run type-check` (web) clean; ESLint clean on the changed files; the
  pre-push gate ran the full tests for the first commit.
- `NotificationBell`, `Header` and Alerts page tests 27/27 after the length
  change; notification server tests 122/122 and `events.test.ts` 48/48.
- Browser: on `/people` the bell read "Alerts (2 new)"; opening it cleared the
  count, the two new rows kept their dot, and there was no Mark all read.
- E2E: the pull request's workflow is the gate.
