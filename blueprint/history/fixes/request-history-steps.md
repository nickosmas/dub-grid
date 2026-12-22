# Fix: a request keeps every step it took, and a past one opens as a receipt

**Type:** Fix
**Status:** verified

## Problem

A request kept only when it was asked and when it ended. When a teammate
accepted a swap was never stored, and a request that expired or was canceled
named nobody. On the phone a past request opened like one waiting on an
answer: a big asker, a status banner, who else works its shifts and a list
that pulled up, none of which a finished request needs.

## Change

- Migration 175 adds `shift_request_events`: one row per step (asked,
  accepted, declined, approved, rejected, canceled, expired) with the actor's
  part in it (requester, teammate, manager, or nobody) and when. A trigger on
  `shift_requests` writes them, so every path counts: the app's answers, a
  manager's decision, suspension closing requests and the hourly sweeper. An
  expiry is dated when the request lapsed. Existing requests get when they
  were asked and how they ended; a teammate's older yes was never kept and is
  not invented. The table is server-only (RLS on, no policies, grants
  revoked) and the trigger functions are revoked from every client role.
- The mobile history route sends each request's steps as `history`, naming a
  manager only where the organization lets staff see the publisher.
- `describeShiftRequestHistory` in `@dubgrid/domain` words the steps ("You
  asked", "Owen Lee accepted", "Approved by Maria Lopez") with the date and
  time where the organization is; `shiftRequestEventsFromRequest` reads what
  an older server's fields tell.
- On the phone a request that's over opens as direction A of the "Past
  request, opened" boards: one sentence and its outcome pill, its shifts, the
  steps on a line of dots, and the decider's note. No buttons, no one else
  working, no pull up, and no roster is loaded for it.

## Checked

Migration 175 against the seeded local database (each step's kind, actor and
time, a teammate's no told from a manager's, an expiry's date, the backfill),
the history route, the domain wording, and the sheet's receipt in tests.

## Follow-up: one step for an automatic approval, and expiries dated by their deadline

- Someone who may approve their own request (a manager picking up an open
  shift) is approved as they ask. The receipt showed "You asked" and
  "Approved by you" a second apart; it now shows one step, "Automatically
  approved" (owner's wording). Migration 175 records such an approval with
  the asker's role, and the fallback for servers without 175 reads the
  database's "Auto-approved:" note, or an approval within 10 seconds of the
  ask, the same way.
- An expired request showed the same time for asked and expired. Production
  before migration 174 leaves an expiry with no answered time, and the
  fallback fell back to the updated time, which the sweeper doesn't touch.
  An expiry is now dated at the earlier of its answered time and its
  deadline, in the fallback and in 175's recording and backfill.
- Asked, accepted, approved, declined and canceled were already stamped with
  the moment each happened (each action sets `resolved_at = now()`, and 175's
  trigger records `now()`).

## Follow-up: every request action in the activity log

- No request action reached Settings > Activity Log. The routes never wrote
  one, and the browser's old writes in `lib/db/requests.ts` had been refused
  since migration 056 revoked inserts on `audit_log`; those dead functions
  are gone.
- 175's trigger now also writes one `audit_log` row per action, so the hourly
  expiry, a suspension and every other path that settles a request leave one
  too: `shift_request.created`, `.claimed` (an offered shift taken),
  `.responded` (a teammate's yes or no), `.resolved` (a manager's decision,
  or `automatic` when it was approved as asked), `.canceled` and the new
  `.expired`. An expiry, and a cancel the database made itself, have no
  actor, so Show automatic updates hides them. The row keeps the names and
  dates, so it reads as a sentence after people are renamed or leave
  ("Approved Maria Garcia's swap request for Dec 15"), and the one who asked
  reads it as "your". Requests that ended before 175 get no rows.
- Checked: 175's integration test (each action, actor, automatic approval
  and cancel, expiry by the sweep, claim, open-shift volunteer, nothing for
  older requests), the headlines and enrichment tests.
- An expired request whose stored answered time came after its deadline (a
  sweep stamping its own run) listed as expiring after its shift, on the web
  and in the phone's list, while the phone's receipt said the deadline. 175
  now dates every request that turns expired no later than its deadline and
  puts stored ones right, so the list and the receipt agree everywhere.

## Follow-up: web steps, and a page that stays below its header

- The web History details show each step with its time, as the phone does:
  asked, a teammate's answer, a manager's decision or "Automatically
  approved", canceled or expired. The banner, the shifts and the steps sit in
  one centered column of one width.
- On the phone, coming back to the app on a later day could leave Requests
  and Past requests under the header, with the first rows behind the search
  field until dragged. Two causes, both fixed:
  - A new day's request range left the schedule query empty, so the page
    showed its skeleton and its scroll view was rebuilt; a scroll view built
    on a page already showing starts under the header. The schedule now keeps
    its previous data while the new range loads, and only the first load
    rebuilds the page.
  - Content changing in place under an open large title can move a resting
    page with no finger on it, past its top (a gap until touched) or to
    offset 0 (under the header). `Screen` now puts a resting page back where
    it rested; a reader's own scroll, a pull to refresh and the keyboard are
    left alone.
- Checked on the iPhone Duo simulator with the day moved forward on each
  return to the app, on Requests and Past requests; Screen's unit tests cover
  the two moves and a scroll left alone.
- Past requests is the Liquid Glass pill at the foot of Requests with many
  requests too, on every phone and the iPhone Duo, in place of the plain row
  under the soonest requests.
