# Feature: Test sandbox for everyone

**From build-plan:** feature 68a
**Status:** in progress

## Goal

Lessons (68d on) run in the test sandbox, so everyone who will take one has to
be able to enter it, as themselves. Any active member can enter with the access
they really have and their own place on the schedule, and nothing done there
reaches the real organization, account, phone or inbox.

## Design reference

"Web product tour" canvas, boards "Enter the sandbox" and "Split":
https://claude.ai/artifact/RZtCBn4LekTWY9Yxox61ho (approved 2026-12-23).

## In scope

- Entry: any active, unsuspended member of a live organization.
- Access inside: the member's own role and permissions, Admins included (they
  were made Super Admins before). A change to it in the real organization ends
  the sandbox on the next request.
- The owner's own staff record stays theirs in the copy.
- Contact details, notes and planned changes of teammates are not copied for
  someone who can't see them.
- No push or email from a sandbox. No calendar subscription. No rename of the
  real account.
- Wording: the approved entry dialog and banner, and one name, "the test
  sandbox", everywhere.

## Out of scope

- Any shifts in the copy (68b), the first-time-only dialog (68d), and the
  Learn DubGrid list (68c).
- Test sandbox in the mobile app.
- Realtime policies: they already let an owner join only their own sandbox's
  topics, and its messages carry no row data.

## Build steps

- [x] **Step 1 - Access** - `getTestSandboxAccess` answers for any live member;
      `findUsableSandbox` also requires the owner's sandbox membership to match
      the source and returns their role; the claims carry that role. _Done
      when:_ tests show a regular user allowed, a suspended or former member
      refused, and a demotion or permission change ending the sandbox.
- [x] **Step 2 - Database** - migration 176: `is_own_sandbox_org` follows the
      session's own organization, and `check_admin_permission_for_org` asks for
      the permission inside a sandbox too. _Done when:_ a live-database test
      shows a regular user in their own sandbox refused a shift edit, a Super
      Admin and a Gridmaster allowed, and another session refused.
- [x] **Step 3 - The copy** - the membership carries the owner's role,
      permissions and departments; the owner's staff record keeps their
      account; private columns are an allow-list. The setup gate opens without
      a Super Admin in the copy. _Done when:_ a live-database test clones an
      organization as a regular user and finds one linked row and no
      teammate's contact details.
- [x] **Step 4 - Nothing leaves** - in-app alerts only; calendar subscription
      refused; a name change stays on the sandbox record; the data export
      leaves sandboxes out. _Done when:_ each has a test.
- [ ] **Step 5 - Words and entry** - the menu item for everyone, the approved
      dialog and banner, "the test sandbox" everywhere. _Done when:_ a regular
      user enters and exits in the browser and sees the approved words.

## Files / areas

- `apps/web/src/lib/sandbox-access.ts`, `lib/api-auth.ts`
- `apps/web/src/features/test-sandbox/server.ts`, `app/api/test-sandbox/`
- `apps/web/src/app/api/organization/bootstrap/route.ts`
- `apps/web/src/features/notifications/server/contact-eligibility.ts`
- `apps/web/src/features/account/server/`, `app/api/account/`
- `apps/web/src/components/test-sandbox/`, `components/Header.tsx`
- `supabase/migrations/176_sandbox_own_access.sql`

## Data / contracts

- `findUsableSandbox` returns `{ id, orgRole }`. Load-bearing: every sandboxed
  request takes its organization and role from it.
- A sandbox's one `organization_memberships` row equals the owner's row in the
  source organization (role, permissions). Gridmasters without one get Super
  Admin, as before.

## Testing

Unit tests for access, eligibility and the routes; live-database tests for the
migration and the clone; a browser pass as a regular user, an Admin and a Super
Admin. This work touches authorization, so the audit gate runs.

## Notes for the AI

- A sandbox an Admin already has open ends once this ships, since it made them
  a Super Admin. Super Admins' sandboxes carry on.
- `ignoreSandbox` and `forbidIfSandboxCookie` keep their meaning.
- Migration 176 must be applied before the web release: without it a regular
  user's sandbox opens, but the database refuses their requests.
