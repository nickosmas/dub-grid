# Fix: An organization's log lists DubGrid's visits

**Type:** Fix
**Completed:** 2026-12-27

## Goal

A Super Admin can see in Settings > Activity Log each time the DubGrid team
opened their organization, view only (69d) or in a member's account.

## Decisions

- The entry says when, which access role or member, and whether changes were
  possible. It shows DubGrid Support as who did it, an Owner's visit included.
- Every other change by the team names the team for that kind of work (Billing,
  Operations, Security, otherwise Support), never the person's role, so nothing
  sets an Owner apart. Changes made inside a member's account count too: the
  team is found by account, since those rows don't say so themselves.
- A person's Activity tab goes through the same rule on the server.
- Gridmaster's own log names the team member.
- Who visited, their address, their session and their private reason stay in
  Gridmaster. The server rebuilds the entry (`lib/audit/support-access.ts`)
  instead of the page hiding fields.
- Search never matches a visit, since it reads the stored reason.
- Migration 187 ends a Super Admin token's direct read of `audit_log` and
  takes the reason and the team member out of support alerts, past and new.

## Checks

Unit, route and live database tests, a seeded rehearsal from 184, and the page
on screen in light, dark and at phone width.
