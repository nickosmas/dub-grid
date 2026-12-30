# Fix: Managers on their own side of a request

**Type:** Fix
**Status:** complete

## Problem

Found by looking app-wide for the same mistake as `whoever is asked only
answers` (owner, 2026-12-29): places that forgot the manager reading may be the
person it is about.

1. Someone who asked to change their name or delete their account, and was then
   made a manager, could approve their own request.
2. On your own profile, leaving a schedule area that held your upcoming shifts
   failed, with no way to choose what happens to them.
3. Closing the shift panel, or a failed answer on Home, lost a typed note.
4. In View as a User, managers were offered name change and deletion requests
   the server always refuses.
5. The API still let someone cancel a request they were asked to answer,
   approve their own, or decline one they had accepted.
6. A claim on a shift someone called off read as theirs: their name and face on
   Home, "You asked" and "Automatically approved" in the history, and a note
   field promising a note they never get.
7. The phone's shift page said "Waiting for a manager" to that manager, and
   "Swap with Bob" on Bob's own shift.
8. Your own name, or "they", where the reader is that person.

## Fix

- Migration 207 refuses, in the public `resolve_shift_request` and
  `cancel_shift_request`, an answer to your own request, a decline by whoever
  accepted or claimed it, and a cancel by whoever was asked. It also refuses
  whoever called off a shift canceling the open shift that left, and says
  nothing to a session in another organization. Automatic
  approvals don't pass through them.
- `shiftRequestDecisions` in `@dubgrid/domain` decides which answers a manager
  gets, for both apps: whoever accepted keeps Approve and loses Decline.
  `shiftRequestAsker` names the claimer of a called-off shift.
- `resolveProfileChangeRequest` refuses your own request. The lists on web and
  the phone offer Cancel request there instead.
- Your own profile asks the same Clear shifts or Keep shifts question as a
  staff record, worded for you.
- A typed note counts as an unsaved change in the shift panel, and stays in
  Home's popup until the answer goes through.
- History reads who approved from the approval itself, so records from before
  this fix read right too.
- An approver isn't alerted to approve their own request. They still hear about
  a claim on a shift they called off.
