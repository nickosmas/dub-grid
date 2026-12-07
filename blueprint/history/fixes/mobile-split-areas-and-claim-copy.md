# Fix: a day split across areas shows under each, and an open-shift claim reads as one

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
   real button.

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
4. See past requests is the empty state's secondary button.

## Verify

- Mobile and web type-check; the mobile requests and schedule suites, the
  domain copy and note tests (new ones for the split day, the volunteer
  wording and "you"), the web request board tests.
- Not seen on a phone yet; the next phone build carries it.
