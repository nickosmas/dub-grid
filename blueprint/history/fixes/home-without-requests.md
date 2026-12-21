# Fix: the app's Home lists no requests

**Type:** Fix
**Shipped:** 2026-12-21

## Problem

On the open iPhone Duo, Home listed requests under a "Needs you" heading and
said "Needs you" again on every row. The Requests tab, one tap away, already
holds them.

## What shipped

- Home on the phone and the open Duo, for staff and managers, no longer lists
  requests to answer or approve, your own requests, or open shifts to pick up.
  All of them are on the Requests tab.
- The Duo's right pane shows the day's shifts and who works with you, or
  "Nothing scheduled Tuesday" with who's working. A week with none of your
  shifts is one empty state across the page.
- A manager's Team keeps coverage, short shifts and hours. Changes not
  published stand as a row of their own, with no heading.
- A shift with a request waiting on it still says so on its card and in the
  week, and the card's line still opens the request.
- The "Needs you" page behind Home is gone. The API still sends its list, for
  installed builds that read it.
- The web Home is unchanged.
