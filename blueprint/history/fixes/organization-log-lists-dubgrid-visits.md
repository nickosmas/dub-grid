# Fix: An organization's log lists DubGrid's visits

**Type:** Fix
**Completed:** 2026-12-27

## Goal

A Super Admin can see in Settings > Activity Log each time the DubGrid team
opened their organization, view only (69d) or in a member's account.

## Decisions

- The entry says when, which access role or member, and whether changes were
  possible. It shows DubGrid as who did it.
- Who visited, their address, their session and their private reason stay in
  Gridmaster. The server rebuilds the entry (`lib/audit/support-access.ts`)
  instead of the page hiding fields.
- Search never matches a visit, since it reads the stored reason.
- Migration 185 ends a Super Admin token's direct read of `audit_log` and
  takes the reason and the team member out of support alerts, past and new.

## Checks

Unit, route and live database tests, a seeded rehearsal from 184, and the page
on screen in light, dark and at phone width.
