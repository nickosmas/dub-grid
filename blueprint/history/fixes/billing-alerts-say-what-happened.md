# Billing alerts say what happened, once

**Type:** Fix

Found in the same search as the false two-factor email (owner, 2026-12-27).
All four came from the organizations trigger; migration 193 replaces it.

- A failed payment alerted each Super Admin twice. The Stripe webhook's alert,
  which has the invoice and the email, is the one that stays.
- A canceled subscription promised access until the period's end, though it had
  already ended.
- A trial's start always said 14 days, whatever the billing policy set.
- Ending a trial that never began alerted that one had started.
