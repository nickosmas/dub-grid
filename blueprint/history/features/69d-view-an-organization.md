# Feature: View an organization

**From build-plan:** feature 69d

## Goal

Support answers a customer's question by seeing what they see, without acting
as anyone.

## Shipped

- **View only**: the Owner and Support open an organization's own app as a Super
  Admin, an Admin, a User, or one member. Nothing can be changed or exported.
- **Refused by default**: while a look is open, only a short list of reads is
  answered (`organization-view-rules.ts`), so a new endpoint is refused until it
  is added.
- **Accountable**: each look needs a reason and fresh proof of identity, is
  recorded, and ends if it can't be. A member followed by name is told.
- Billing stays with the roles that hold it.
- Migration 183. PR #1566.
