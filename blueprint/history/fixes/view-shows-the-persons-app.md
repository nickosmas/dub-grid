# Fix: A view shows the followed person's app

**Type:** Fix
**Completed:** 2026-12-27

## Goal

A view-only look (69d) that follows a person shows what that person sees, and
every page says plainly what a view can't do.

## Decisions

- In a view that follows someone, "yours" is theirs, on the server
  (`authorizeOrganizationView` answers with their id) and on the page
  (`selfUserId`). A view only reads, so nothing is recorded as done by them.
- Reading "Your schedule changed" for them never starts or moves their seen
  mark (`readOnly` in `schedule-changes.ts`).
- Profile, Alerts and the bell say they aren't available in a view-only
  session. Alerts are private, and Profile is the viewer's own account.
- No live changes reach a view, so what's on screen is read again every minute
  while the tab is showing. The Schedule waits while a shift panel is open.
- A change that fails says the session is view only (`changeFailedMessage`).

## Checks

Unit and route tests, and Home, Schedule, Profile, Alerts and the bell on
screen while following a staff member, with nothing marked as seen for them.
