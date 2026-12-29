# 73b. Email delivery

Shipped 2026-12-28. Migration 196.

- `sendResendEmail` records every send in `email_deliveries`, and one Resend
  refuses as failed. Recording never stops an email.
- `POST /api/resend/webhook` takes Resend's reports, checked against
  `RESEND_WEBHOOK_SECRET`. Reports can repeat or come out of order, so a record
  only moves forward. One that arrives before the send is recorded makes the row.
- Gridmaster > Email lists them by organization, filtered by result or address.
  A row opens what happened and the reason given, with Resend and Revoke while
  its invitation is open. Other emails can't be sent again: their links and codes
  are one-time and are never stored.
- Home lists open invitations whose latest email didn't arrive, until each is
  sent again, revoked or accepted.
- A person's Notifications tab lists the emails to their address.
- Records go after 90 days, with their organization, or with the account.

Setup: in Resend, add a webhook to `/api/resend/webhook` for the email events
sent, delivered, delivery_delayed, bounced, complained, failed and suppressed, and
set its signing secret as `RESEND_WEBHOOK_SECRET` in Vercel. Until then every
email stays at Sent and the page says so.
