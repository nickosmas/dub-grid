# Fix: The app's pictures say Decline, as the app does

**Type:** Fix
**Status:** complete
**Follows:** feature 68, "Tours and lessons", and feature 67, the landing page

## Problem

- A request is declined, never rejected (2026-12-24), but the pictures in Learn
  DubGrid and on the landing page's phones still showed a Reject button, "7d
  left" on requests that no longer count down, and "Focus Areas".
- The landing page's dark phones drew sheets as they were before sheets moved a
  step above the page.
- In the phone app's dark theme, the new values What changed marks in blue
  measured 2.2:1 on their highlight.

## Fix

- Both sets of pictures are taken again from the app as it is now.
- The capture finds the landing page's Decline button, and draws sheets with the
  app's own sheet colors.
- The capture presses Home's 1 Week again: a constant `Math.random` had left the
  page's buttons dead. It waits for the employee count in Settings, which is now
  the invented facility's own rather than the local database's.
- Each picture of the schedule starts from the top of the page, since a reload
  can keep how far it was scrolled.
- What changed marks new values with the blue made for that fill, and
  `contrast.test.ts` holds the pair to AA in a sheet.
