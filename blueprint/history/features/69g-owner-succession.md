# Feature: No single person can lock DubGrid out

**From build-plan:** feature 69g

## Shipped

- **An Owner helps another Owner**: password reset, two-factor reset and
  reactivation on Team.
- **A successor**: an Owner names one Administrator, who can ask to become an
  Owner. Every Owner is told at once and each day, and any can refuse. After
  seven days without a refusal they take over; existing Owners keep access.
- **A Monday summary** of the week for Owners. Only danger is emailed sooner.
- **A recovery runbook**, `internal/operations/owner-recovery.md`, whose SQL a
  test runs.
- Migration 186.

## Left to the Owner

A second Owner account, a successor, and sealed backup access to the services
DubGrid runs on.
