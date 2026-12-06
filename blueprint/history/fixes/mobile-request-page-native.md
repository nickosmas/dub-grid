# Fix: the request page has a native title, and Available lists only what you can take

**Type:** Fix
**Status:** complete

## Problem

The owner's phone (2026-12-06), after the request page release:

1. The request page drew "Pickup request" in the page under a bar titled
   "Request", not as the page's own native title.
2. The info banner ran "Asked Dec 6 at 9:16 AM." on after the sentence.
3. The Working list named whoever would cover the shift, who isn't working
   it.
4. Available showed requests that aren't anyone's to take: a pickup asked of
   one teammate (the owner's own cover ask to Diane), and, for admins, their
   own offers.

## Fix

1. The page's kind ("Pickup request") is its native large title, collapsing
   into the bar as it scrolls (`createDetailStackOptions` with
   `largeTitle`); the page keeps only who asked whom, and a settled
   request's status, under it. The iPhone Duo pane keeps its own title.
2. The asked time is the banner body's own line.
3. The Working list lists only people on the shift: the asker, and a swap
   partner on their own shift. Not whoever would cover, claim or volunteer,
   and not the asker of a call-off's open shift, who left it.
4. `buildAvailableOpenShiftFeed` takes only pickups offered to everyone,
   never the viewer's own and never one asked of a teammate, whatever the
   viewer can see.

The Requests tabs' organization is being rethought separately (owner, from
first principles).

## Verify

- Mobile type-check, eslint, prettier; the shift-requests and schedule lib
  tests (111), with new ones for the Working list's people and for
  Available.
- Simulator (local stack, an offer made through the app, deleted after):
  "Pickup request" is the large title and collapses into the bar on
  scroll, "You offered this shift for pickup" sits under it, and the banner
  ends with "Offered Dec 6 at 11:48 AM." on its own line.
