# Fix: granting authority needs fresh proof

**Type:** Fix
**Status:** complete
**Finding:** F-249 (P3)

## Problem

Only a Gridmaster had to confirm their identity to change a role or a
permission. A stolen or left-open Super Admin session could make another
Super Admin (who then holds billing and can change the original's role) with
no password or code, on the web or in the app. Step-up already guarded
credential changes and exports; granting authority is the same class.

## Fix

- `grantsAdminPermission(previous, next)` in `@dubgrid/authz`: whether a save
  turns on a switch that was off, reading a key a stored set leaves out as its
  default.
- Web `PATCH /api/organizations/access` asks for fresh proof for any role
  change or any grant, as well as for a Gridmaster as before.
- The app's routes do the same: `people/[id]/permissions` for a grant;
  `people/[id]/org-role`, `people/[id]/management-access` and
  `management-users/[id]` when a joined member's role changes. Turning
  switches off and editing administrative teams need none.
- The app's person screen (Access role, Permissions) and roster actions
  (access role) run these saves through `useMobileStepUpAction`; the sheet
  steps aside while the identity check is up, as Move email does, and errors
  show from the caller so the check itself never reads as a failure.
- Help: Admin permissions and the person page say a grant or role change asks
  you to confirm your identity.

Not covered: a pending invitation created or replaced at Super Admin, which
grants nothing until accepted; noted on F-249.

## Evidence

`grantsAdminPermission` tests; the access route asks a Super Admin for proof
to change a role and to turn a permission on, not to turn one off; each
mobile route refuses without proof and writes nothing; the person screen and
People tests send role and permission saves through the identity check with
its fresh token. Mobile suite 1,864 passed.
