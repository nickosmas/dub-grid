# Fix: an approver's rights settle a request only when the approver acted

**Type:** Fix
**Status:** complete
**Finding:** F-242 (P2)
**Migration:** 144

## Problem

Any Admin could file, claim, volunteer for or answer a shift request as
another employee. The request functions checked the Admin tier and no
permission key; only the web route narrowed acting for others to Edit shifts
or Manage staff, and a direct PostgREST call skipped the route.

Auto-approval then settled a request with the rights of any approver who was
party to it, whoever had acted. So an Admin without approve or publish rights
could file a call-off as an approver's employee row, and it was approved and
published in the approver's name. Through the route the same worked for an
Admin who had Edit shifts but not Approve requests.

## Fix

Migration 144:

- `refuse_acting_for_another_employee` (private) refuses acting for an
  employee who isn't the caller without Edit shifts or Manage staff (Super
  Admins and Gridmasters pass, as before). `create_shift_request`,
  `volunteer_for_open_shift`, `claim_shift_request` and
  `respond_to_shift_request` call it after their org guards. Cancelling is
  unchanged: an approver may still withdraw an unanswered request.
- `shift_requests.filed_by_user_id` defaults to `auth.uid()`, so every entry
  point records who filed a request without a function rewrite. Requests
  filed before 144, and system rows, have none.
- `auto_approve_shift_request` uses an approver's rights only when the
  approver is the caller and a party, or is the requester and filed the
  request themself (an approver's swap that a teammate accepts still settles
  at once). The branch that used a target's rights while someone else called
  is gone. Anything else waits for an approver.

Mobile already acts only as the signed-in person outside Cancel, so no phone
flow changes. Requests filed before 144 by an approver and accepted after it
wait for approval once.

## Evidence

- `migration-144-approver-rights-own-action.integration.test.ts`: an Admin
  without edit rights is refused; an Admin with Edit shifts files a call-off
  for an approver and it stays pending with no approver; an approver's own
  call-off approves at once and records them; a system row has no filer.
- The auto-approve, authorization boundary, approval, rest-of-day and
  session-bound SQL suites pass.
