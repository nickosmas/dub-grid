# Fix: self-service routes act only in the session's organization

**Type:** Fix
**Status:** complete
**Finding:** F-217 (P2)

## Problem

The account routes a person uses on their own record took an organization id
from the browser and checked only that someone was signed in. They read no
session organization, no suspension, and (for the phone) no membership:

- An Offboarded person keeps `user_id` on their staff row, so they could write
  their phone to that organization's record from a session elsewhere.
- Someone suspended could file profile change requests that alert reviewers.
- `account/profile` read the role from whichever organization the browser
  named, so a surviving Super Admin membership elsewhere let someone rename
  their profile directly, skipping the review their own organization requires.

## Fix

`requireSelfServiceOrg` in `app/api/shared/permissions.ts` is
`requireOrgPermissions` for any member, allowed during setup and a billing
lock as these routes were before. `account/profile/phone`,
`account/change-requests` (GET and POST), `account/profile` and
`account/self` authorize through it and use the organization it returns, so
the named organization must be the session's own, the membership active and
the person not suspended there. `account/profile` decides whether a manager
edits directly from their role in that organization.

## Evidence

The four routes' tests mock the gate on top of their existing sign-in and
sandbox mocks: every earlier case still passes, a refusal writes nothing on
the phone route, and a refused change-requests read lists nothing.
