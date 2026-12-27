# Feature: Every Gridmaster endpoint asks for its exact permission

**From build-plan:** feature 69b

## Goal

A role can't reach another role's work by calling its endpoint directly.

## Shipped

- **`requirePlatformPermission`** guards every Gridmaster route with the one
  permission it needs, and each answer leaves out what the role may not see.
- **Only the Owner can change a team account**, and other roles never see one
  among users.
- **Fixed on the way**: saving a new organization's configuration in the setup
  wizard was refused unless impersonating.
- Migration 181.
