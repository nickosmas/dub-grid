# Feature: Signing in to Gridmaster

**From build-plan:** feature 71c

## Goal

The team signed in through pages written for an organization's staff, so they
offered links, reasons and contacts that did not apply to them.

## Shipped

- **One layout at the team's address**: the form on the left and the mark on the
  right, for sign-in, two-factor, a forgotten or new password, the terms and
  signing out. The server decides from the address, so the first paint is right.
  An organization's own pages keep their centered card.
- **Sign-in** shows on the page why someone was sent back to it.
- **Two-factor** explains who can reset it when the phone is gone, by role.
  Someone on the team can no longer be offered Turn off, since they need it.
- **Signed out** says why, in the team's words.
- **A deactivated account** points to an Owner or an Administrator.
- **Adding someone** says whether their email went out, and their page offers to
  send the link again until they first sign in.
- **The terms** are called updated only for someone who accepted an earlier
  version, and offer Sign out. This applies to organizations' people too.
- **Profile** names the person's role on the team instead of "Gridmaster".

## Not included

Joining still uses the password reset email. A lasting invitation needs a table,
so a migration. Passkeys and recovery codes are not built.

No endpoint, permission or migration changed.
