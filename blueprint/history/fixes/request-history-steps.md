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
- The receipt tells how a request ended in the banner every request
  already shows (`describeShiftRequestBanner`, item 65's tint and icon),
  which also says why an automatic approval needed nobody ("Approved
  automatically because you can approve requests."), replacing its own
  outcome pill. An approved banner says who did what, so an approved receipt
  leads with it alone; one that didn't go through keeps the ask above
  "Nothing changed".
- Asked, accepted, approved, declined and canceled were already stamped with
  the moment each happened (each action sets `resolved_at = now()`, and 175's
  trigger records `now()`).
