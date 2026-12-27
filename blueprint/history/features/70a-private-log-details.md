# Feature: Private activity log details

**From build-plan:** features 70a and 70b

## Goal

An organization's activity log says DubGrid did something, never who. The
person, their address and browser, and the reason they typed must not sit in a
row the organization can read.

## Shipped

- **`audit_log_private`** (migration 188) holds those details, read by the
  server alone. Gridmaster's log, search, exports and person history read both
  halves through `audit_log_full`.
- **An organization's search** never matches a hidden detail, and its data
  export says "DubGrid" without the reason.
- **The copies in the log are cleared** (migration 189), past entries included,
  after checking that each has its private copy. Entries with no organization
  stay whole, since only DubGrid reads them.
- **`audit_log.by_dubgrid`** marks the team's entries, because a change made
  inside a member's account says so nowhere else.
