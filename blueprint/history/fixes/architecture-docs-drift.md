# Fix: Docs say where RLS applies and list every scheduled job

**Type:** Fix
**Status:** complete (2026-12-09)
**Fixes:** F-275

## The problem

The coding standards and `ARCHITECTURE.md` called RLS the real security
boundary, though most Route Handlers use the service-role client, which
bypasses it. The overview counted four daily jobs where `vercel.json` has
five, and other docs named two or left one out.

## The fix

- The standards and architecture doc say RLS guards queries made with the
  caller's token, and that service-role routes rely on their permission
  check plus `orgDb` scoping, which two lint rules enforce.
- The overview, plan, API reference, secrets and folder docs list all five
  daily jobs: trial-expiry, sandbox-cleanup, return-from-away,
  purge-archived-organizations and prune-notifications.

## Verify

- `npm run docs:check -- --require-closed` passes.
