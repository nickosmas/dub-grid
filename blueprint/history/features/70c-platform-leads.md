# Feature: Owners and Administrators in a table of their own

**From build-plan:** feature 70c

## Goal

Who runs DubGrid was two columns on `profiles`, which every organization's
people share. It belongs in a table only the server reads.

## Shipped

- **`platform_leads`** (migration 190): one row per Owner or Administrator.
  Nothing but the team functions changes it, the server included.
- **Sign-in and every rule read it there.** The token's `platform_role` is
  unchanged, so nobody is signed out.
- **The old columns keep a copy** for the version that was live before, and
  refuse a direct change. 70d removes them.
- **The owner recovery steps** in `internal/operations/owner-recovery.md` use the
  new table, and their test still runs them as written.
