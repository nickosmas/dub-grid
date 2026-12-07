# Fix: requests end when their shift starts, live on their shift, and read right

**Type:** Fix
**Status:** complete

## Problem

The owner (2026-12-06), on the phone:

1. Working Day Shift as Supervisor in Skilled Nursing and Evening Shift as
   Charge Nurse in Sheltered Care, both shifts showed under the Sheltered
   Care tab of the team schedule, and Skilled Nursing didn't list them at
   all. The tabs read the day's one area, not each shift's.
2. An open shift they claimed read "You offered this shift for pickup" in
   Past requests, and its note "Approved automatically: <their name> accepted
   and can approve requests" named them and said they accepted.
3. A request page's Working list tagged their own row "Needs cover", which
   reads wrong beside "You" and isn't needed: the name is already bold.
4. The empty Requests page's "See past requests" was a link; it should be a
   real button, full size.
5. The Requests page looked empty while their pickup request to a teammate
   still waited: its shift had started, so the page left it out, and Past
   requests only lists settled requests. It sat nowhere for 72 hours.
6. Their own request sat at the foot of the shift's page, under Working with,
   and the Schedule rows stacked three pills (Request pending, Also Evening
   Shift, the job). Request pending marked the whole day, so on a double it
   showed on the shift that had no request.

## Fix

1. A day belongs to every area one of its shifts is in
   (`getScheduleEntryFocusAreaIds` in `@dubgrid/schedule-core`): the tabs,
   their counts and the filter use it, and each area's tab draws only the
   shift worked there, naming the other as "Also Evening Shift · Sheltered
   Care".
2. Volunteering for an open shift files a pickup with no one asked that never
   waits open (`isOpenShiftVolunteer`), so it reads "Picked up this open
   shift", or "Asked to pick up this open shift" while it waits. The
   automatic approval says "Approved automatically because you can approve
   requests" to the person it names, and their name to anyone else, without
   claiming they accepted. Web's request board says the same.
3. The Working list keeps the request's people bold with no tag.
4. See past requests is a full-size secondary button, as "Add to an
   administrative team" is.
5. Migration 157: a request expires when its shift starts (a swap, the
   earlier of its two), or 72 hours after it was asked if that comes first,
   and waiting requests took the same expiry. The answering functions refuse
   it from then and the hourly sweeper marks it expired; until it runs, the
   phone's lists already read it as expired, so it moves to Past requests.
6. Each shift of a double can have its own waiting request (migration 157);
   a call-off or a cover, which gives the day an absence, still stands alone
   on its day. Owner-approved design ("Request on the shift card" canvas, B
   inset): your request closes the card of the shift it is about, in place
   of that shift's Drop shift and Swap, saying who it waits on, and opens the
   request, where it is cancelled. The old box under Working with is gone.
   While another shift's request waits, the drop sheet offers only Everyone.
   Schedule rows keep one pill, the job; Request pending (with a dot) and
   "Also working Evening Shift" are lines of text under the name. Request
   pending marks only the shift the request is on, everywhere it shows.

## Verify

- Mobile and web type-check, lint; the mobile schedule, dashboard, requests
  and shared suites (1,245 tests), with new ones for a request on a double,
  the request row, per-shift marks and the split day; the domain and
  data-access tests; the web request board tests.
- Live-database test for 157: expiry at the shift's start or 72 hours, a
  swap's earlier shift, waiting requests moved, a request on each shift of a
  double, the same shift refused twice, a call-off alone on its day.
- Not seen on a phone yet; the next phone build carries it.
