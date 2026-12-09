# Fix: Alerts retry what can pass, and push reads Expo's answer

**Type:** Fix
**Status:** complete (2026-12-09)
**Fixes:** F-273

## The problem

Alerts are sent after the response, and each channel was tried once. A
dropped connection or a busy Expo or Resend lost the alert with a log line.
Push never read Expo's tickets or receipts, so tokens for uninstalled apps
were sent to forever and failed deliveries went unseen.

## The fix

- `withDeliveryRetries` (`apps/web/src/lib/delivery-retry.ts`) tries again
  after 250 ms and 1 s, only for outcomes that can pass: a lost connection or
  overloaded database for the in-app row, a network error, 429 or 5xx for
  Expo and Resend.
- Each notification email carries a Resend idempotency key, so a retried
  send arrives once. A send without a key is still tried once.
- Expo's tickets come back from `deliverMobilePushNotifications`. A token
  reported `DeviceNotRegistered` is disabled; other tickets wait in
  `mobile_push_tickets` (migration 169, server only).
- `/api/cron/push-receipts` runs hourly from the cron-expire-requests
  workflow: it reads receipts at least 15 minutes old, disables gone devices,
  logs other failures, and drops tickets once read or past Expo's day.

## Not done

There is no outbox: an alert still failing after its retries, or lost when
the function stops mid-send, is not replayed.

## Verify

- `delivery-retry.test.ts`, `resend.test.ts`, `push.test.ts` (mobile-api-core),
  `sender.email.test.ts` and `push-receipts/route.test.ts` cover the retries,
  the tickets and the receipt check.
- `migration-169-push-tickets.integration.test.ts` checks the table's grants
  and key against the local database.
