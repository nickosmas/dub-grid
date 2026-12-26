# Feature: Gridmaster team roles, underneath

**From build-plan:** feature 69a

## Goal

The one Gridmaster account becomes the Owner, and DubGrid's team gets roles that
each see only what their job needs (owner, 2026-12-26).

## Shipped

- **Six roles, one a person**: Owner, Support, Security, Operations, Billing and
  Engineering. `packages/authz/src/platform-permissions.ts` lists what each may
  do; the Owner may do everything.
- **Refused unless allowed.** Only the Owner keeps `platform_role =
'gridmaster'` and `is_gridmaster()`. Everyone else is a row in
  `platform_role_assignments` with no platform power in the database at all.
- **The token's `platform_staff_role` only routes and draws.** Every endpoint
  reads the role itself.
- **A team account belongs to no organization**, and becoming Owner ends the
  team role.
- Migration 180.
