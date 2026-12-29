# 73g. Problem finder

Shipped 2026-12-28. No migration.

- `/api/gridmaster/problems` compares records that should agree, in every
  organization that isn't archived, and reads people or billing only for a role
  that may (`people.lookup`, `billing.read`). `findAccessProblems` and
  `findStripeProblems` hold the rules.
- No Super Admin: none who can sign in. A suspended or blocked one doesn't count.
  An organization whose first Super Admin never signed in is being set up, so it
  isn't listed.
- Left but can still sign in: every staff record they have there is archived, and
  their membership isn't.
- Active but can't sign in: linked to an account whose membership is gone or that
  is blocked. Staff who were never invited have no account, so they aren't listed.
- Stripe: the seats and subscription DubGrid recorded, against the live ones
  Stripe lists. This catches a missed Stripe event, which the older comparison of
  recorded seats with people can't. If Stripe doesn't answer, Home says so.
- They show under Needs attention on Home, each to the role whose job it is.
