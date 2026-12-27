# Feature: One portal per role

**From build-plan:** feature 69c

## Goal

The old portal was bloated and hard to use. Each role gets one page for its job;
only the Owner has a menu, a search across everything and a Home that shows all
the work and who has it. Design: "Gridmaster by role" canvas
(https://claude.ai/artifact/GtPTTgeKogJzbeRZrS6RR1).

## Shipped

- **Owner**: Home (To do, Numbers), Organizations, People, Billing, Security,
  Features and jobs, Team. **Support**: find an organization or person.
  **Security**: people, sessions, impersonation, activity, compliance.
  **Operations**: organizations. **Billing**: accounts and history.
  **Engineering**: features, jobs and health.
- **One look**: cards of plain rows, one filled button a page, destructive
  actions at the foot. No feature of the old portal is lost.
- **Logs record everything known**: the address and browser an action came from,
  the role of who did it, and each field before and after. Entries from before
  this read "Not recorded".
- **The team's sessions are the Owner's alone**, in the list and in the totals.
- **Alerts by role**: Billing gets trials, subscriptions and payments,
  Operations the rest, the Owner all.
- Migration 182.

## Deferred

- Viewing an organization without impersonating anyone, and a sample
  organization (69d and 69e).
- Shift request steps, password changes, Stripe's messages and scheduled jobs
  carry no address: no person's browser makes them.
