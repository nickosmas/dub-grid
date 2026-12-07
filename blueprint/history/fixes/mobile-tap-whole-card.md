# Fix: a card opens from anywhere on it

**Type:** Fix
**Status:** complete

## Problem

The owner (2026-12-07): tapping a request card opened the request only on its
top line (who asked and what), so tapping its shift, its date or the space
around them did nothing. Open shift cards and Home's request cards opened
nothing at all.

## Fix

- A request card on the Requests page, its See all pages and Past requests
  opens the request from anywhere on it.
- An open shift's card opens its own page, the one the iPhone Duo shows
  beside the list: the shift with Claim and who works it. Once it is taken,
  the page says the shift isn't open anymore.
- Home's Needs your response cards and its open shift and offered shift
  cards open the same pages; a day with more shifts still opens its list.
- Buttons on a card (Accept, Decline, Approve, Claim, Cancel request) still
  do only their own job. The card's top line, or an open shift's ticket,
  stays the screen reader's way in, so the card's buttons stay reachable.

## Verify

- Mobile type-check and eslint; the schedule, dashboard, requests and
  onboarding suites (434 tests), with new tests for opening a request from
  its shift, an open shift from its card and its page, a taken open shift,
  and Home's cover request.
- Not seen on a phone yet.
