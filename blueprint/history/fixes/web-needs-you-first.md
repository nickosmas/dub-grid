# Fix: the web Home opens on what needs you, and the request board fixes

**Type:** Fix
**Status:** complete

## Problem

The owner (2026-12-06), on the web:

1. What needs you sat below your own shift card on the Home: a manager's
   queue inside the team sections, a teammate's ask inside Your requests.
2. The count beside Dashboard was a quiet gray count that didn't stand out.
3. The request board's To approve listed the manager's own requests, such
   as a pickup they asked a teammate to cover.
4. History opened on the last 30 days.

## Fix

1. **Needs you** opens the Home. A manager's queue (`ActionQueueCard`) is
   drawn at the very top, then their shift card, then the rest of the team:
   the team views take `teamPart` ("needs-you" or "rest") and the Home a
   `needsYou` slot. Staff see a Needs you card with each teammate's ask
   (Accept, Decline) above their week; Your requests below lists only their
   own. With no shifts, Needs you still comes first.
2. The count beside Dashboard, and in the narrow menu, is a solid brand
   badge. The alerts bell keeps its red one.
3. To approve leaves out requests the manager made or was asked to answer;
   they are in My requests.
4. History shows every settled request from all time until a date range
   narrows it.

## Verify

- Web type-check and eslint; the dashboard, Home and request board tests
  (with new ones for Needs you first, To approve leaving out your own, and
  History with no date limit).
- Not seen in a browser: the Home's new order and the badge colour.
