# Feature: Web Alerts page says what happened

**From build-plan:** feature 63a (part of 63, Alerts say what happened)
**Status:** in progress
**Branch:** `feature/62a-alerts-say-what-happened`

## Goal

The web Alerts page stops reading like mail. It lists what happened, newest
first, in day groups, each row going to its subject, with shift changes opening
to Before and After in place. A dot marks what's new since your last look and
clears by itself. Every filter, read control, bulk action and archive control
goes (owner, 2026-12-05).

## Design reference

The owner-approved interactive prototype shown in chat on 2026-12-05 (the
"updates only" version: Staff · web and Manager · web views). No image exists:
the prototype was an inline widget. Its layout, built from DubGrid tokens:

- Page heading "Alerts", then day groups. Each group is a small muted label
  (Today, Yesterday, Earlier this week, ...) above one bordered list.
- A row: an 8px brand dot when new (an empty slot otherwise), the title, the
  message under it in secondary text, the time on the right in tabular figures,
  and a chevron. No icon circle, no checkbox, no priority word, no `×N` chip,
  no archive or read buttons.
- A shift change row's chevron turns down and the row opens to Before and After
  cards, with "Open Tue, Dec 8 on the schedule" under them.
- Under the last group, a quiet "Show older" button while more exists.

The canvas "DubGrid Alerts Rethink" shows an earlier two-section version with
Needs you on Alerts. That version was superseded the same day; don't build it.

## In scope

- Day groups and row time labels, as a shared pure function in `@dubgrid/domain`
  (63d reuses it on mobile).
- The search route can return archived and unarchived alerts together, so
  alerts someone archived before this change show again.
- New shift change alerts carry each changed day's `ShiftChange` in their
  metadata, so the page can show Before and After in place.
- `InboxView` drops the toolbar (Inbox / Archived, All / Unread / Read, search,
  category, priority, sort, select all, bulk actions, Mark all read), the facets
  fetch, row checkboxes, and archive / mark unread on each row. Load more becomes
  Show older.
- New since your last look: the alerts unread when the page loads show the dot;
  the page then marks everything read, so the bell's count clears.
- The Gridmaster portal's alerts view, which renders the same `InboxView`, gets
  the same list. Platform rows keep their Details disclosure.

## Out of scope

- The bell's count and menu (63b). Until then the bell keeps counting unread,
  which visiting Alerts now clears.
- The pending count beside Dashboard (63c) and mobile (63d).
- Removing the bulk, facets, search, archive and read-all API routes: older
  phone builds still call them. Removal is a later cleanup.
- Before and After for shift change alerts written before this ships: they keep
  their message lines and go to the schedule as today.
- Any change to which alerts are written, push, email, or retention (180 days,
  `ALERT_RETENTION_DAYS`).

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Day groups and time labels** - `groupAlertsByDay` and
      `formatAlertTime` in `packages/domain/src/alert-groups.ts`, exported from
      the package index. Groups in order: Today, Yesterday, Earlier this week
      (Sunday-to-Saturday, before yesterday), Last week, then one per calendar
      month ("November", with the year only when it isn't the current year).
      Empty groups are left out and order within a group stays newest first.
      Time: Today and Yesterday show "9:42 AM", this week and last week
      "Mon 7:58 AM", older "Nov 12". Both take `now` and use the viewer's local
      time. _Done when:_ unit tests cover each boundary (midnight, Sunday,
      first of the month, New Year) and `npm run build:packages` exports both.
- [x] **Step 2 - Search returns every alert** - the search route and
      `searchNotifications` accept `archived: "all"` beside the existing
      `includeArchived` (which keeps its meaning for older phone builds and
      today's tests). _Done when:_ a route test shows `"all"` applies no
      `archived_at` filter and the old values still filter as before.
- [x] **Step 3 - Shift change alerts carry their days** -
      `buildShiftChangeAlert` adds `changes: [{ date, change }]` to metadata
      only when `showDetails` is true; `changes` joins the technical keys in
      `notification-metadata.ts` so no surface prints it as a detail line, and
      the sender leaves it out of push data (a push payload is capped at 4 KB).
      _Done when:_ `shift-change-alert` tests show `changes` present with
      details on and absent with them off, a metadata test shows it never
      appears as a detail line for either audience, and a sender test shows
      it never reaches push data.
- [x] **Step 4 - The toolbar and bulk controls go** - `InboxView` loses the
      toolbar, facets, filters, selection, bulk actions, Mark all read and the
      per-row archive / read controls; it loads with `archived: "all"`, and
      Load more is renamed Show older. Rows still render as today otherwise.
      `AlertsInbox.toolbar.test.tsx` and
      `AlertsInbox.facets-invalidation.test.tsx` test only removed behavior
      and are deleted; `AlertsInbox.open-param.test.tsx` keeps passing.
      _Done when:_ `/alerts` and the Gridmaster portal's alerts show the
      plain list, and type-check, lint and the web tests pass.
- [x] **Step 5 - Grouped rows** - the list renders through `groupAlertsByDay`
      with the prototype's row (dot slot, title, message, any human note
      inline, time from `formatAlertTime`, chevron), one bordered list per
      group. Loading, error and empty states stay ("No alerts", "You're all
      caught up."). _Done when:_ screenshots of `/alerts` in light and dark at
      1280px and at 390px show the groups, with no horizontal scroll.
- [x] **Step 6 - New since your last look** - the ids unread when the first
      page loads show the dot; the page then calls
      `markAllNotificationsRead` once and invalidates the notifications query,
      so the bell's badge drops. An alert that arrives while the page is open
      and visible shows the dot and is marked read. Clicking a row no longer
      needs to mark it read. _Done when:_ with unread alerts, opening
      `/alerts` shows their dots and the bell badge goes to 0; a reload shows
      no dots; a test covers the "dot set is captured before the mark".
- [x] **Step 7 - Shift changes open to Before and After** - a `shift_change`
      row whose metadata has `changes` toggles open in place instead of
      navigating: one `ShiftChangeCard` per day, then a link "Open <day> on the
      schedule" (or "Open the schedule" for several days) to the existing
      destination. Without `changes` the row navigates as today. _Done when:_
      a published change to a QA staff member's day shows Before and After in
      the opened row, and an older shift change row still goes to the
      schedule.
- [x] **Step 8 - End-to-end, docs and evidence** - update `docs/features/alerts.mdx` for the new page (re-recording its evidence fingerprint), update
      `e2e/alerts-states.spec.ts` and the bell spec for the new page, and add
      one test that opens `/alerts` with an unread alert and sees its dot,
      then reloads and sees none. _Done when:_ `npm run test:e2e -- alerts`
      passes and the screenshots from steps 5 to 7 are attached to the
      review packet.

## Files / areas

- `packages/domain/src/alert-groups.ts` (+ test), `packages/domain/src/index.ts`
- `packages/domain/src/notification-metadata.ts` (+ test)
- `apps/web/src/app/api/notifications/search/route.ts` (+ test),
  `apps/web/src/features/notifications/client/api.ts`
- `apps/web/src/features/notifications/server/shift-change-alert.ts` (+ test)
- `apps/web/src/app/(app)/alerts/AlertsInboxPage.tsx` (most of the change)
- `apps/web/src/components/shift-change/ShiftChangeCard.tsx` (reused, not
  changed unless it needs a compact prop)
- `apps/web/src/__tests__/AlertsInbox.*.test.tsx`
- `e2e/alerts-states.spec.ts`

## Data / contracts

- **Load-bearing:** `groupAlertsByDay(items: { createdAt: string }[], now:
Date): { label: string; items: T[] }[]` and `formatAlertTime(createdAt:
string, now: Date): string` in `@dubgrid/domain`. 63d uses both on mobile,
  so the labels must match the web.
- **Load-bearing:** shift change alert metadata gains
  `changes?: { date: string; change: ShiftChange }[]` (`ShiftChange` from
  `@dubgrid/schedule-core`), present only when the organization shows change
  details to staff. 63d reads it on mobile.
- Search body: `archived?: "all"` added; `includeArchived` unchanged.
- No migration. Read state stays `notifications.read_at`; `archived_at` is no
  longer set by the web.

## Testing

- Unit (Vitest): `alert-groups` boundaries; search route `archived: "all"`;
  `buildShiftChangeAlert` with details on and off; metadata never prints
  `changes`; the dot set captured before the mark (component test, since it
  is ordering logic).
- UI: screenshots of `/alerts` in light and dark, 1280px and 390px, with new
  and seen rows and an opened shift change; the Gridmaster portal's alerts.
- E2E (Playwright): `alerts-states` and the bell spec updated, plus the dot
  test in step 8.
- Run `npm run type-check`, `npm run lint`, `npm run test:web` from the
  worktree.

## Notes for the AI

- Product rules: "Alerts (item 63)" in `project-overview.md`. Needs you never
  appears on Alerts, and no read, filter, search or archive control comes back.
- Copy speaks to the viewer as You/your. Times are 12-hour. Web figures use
  `dg-tabular-nums`. No em dashes.
- Shift changes follow the shift change display rule: every field that tells
  the sides apart, under Before and After. Reuse `ShiftChangeCard`; don't draw
  a new one.
- Respect Settings > Display: with change details hidden, metadata carries no
  `changes`, so staff never see Before and After.
- Use the effective (sandbox-aware) organization and the signed-in user for
  every query, as the routes already do.
- `InboxView` serves the Gridmaster portal too; keep its `audience` handling
  and the platform Details disclosure.
- Work in `/tmp/dg-alerts62-1796520364` on `feature/62a-alerts-say-what-happened`.

## Verification notes

- Unit: `npm run test:web` 8,420 of 8,421 passed. The one failure,
  `org-isolation.integration.test.ts`, compares the shared local database with
  the policy inventory and flipped as another session added and removed
  `schedule_change_views` (item 62) mid-run; this branch has no migration.
- E2E locally on the worktree's webpack dev server: the new "alerts as a
  record" test and the alerts states passed in Firefox and WebKit; Chromium
  runs timed out while the server recompiled. The pull request's E2E workflow
  is the gate.
- Browser: `/alerts` checked with local alerts in light at 1280px and dark at
  375px: day groups, a live arrival with its dot marked seen, and a shift
  change opened to Before and After.
