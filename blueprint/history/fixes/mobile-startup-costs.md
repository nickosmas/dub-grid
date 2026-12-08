# Fix: Smaller mobile startup and sign-in costs

**Type:** Fix
**Status:** complete (2026-12-08)
**Fixes:** F-128, F-188

## The problem

The session was stored in one SecureStore value over its 2,048-byte
guidance. Session presence posted on every launch because its mark lived
only in memory. The mobile login looked up the organization after hashing and
the rate limit, and awaited `start_trial_for_org` on every Super Admin
sign-in. Sign in stayed disabled until a remembered organization was
confirmed, and a staff member's shiftmates loaded only after Home.

## The fix

- `local-storage.ts` stores a long value in pieces under 1,800 bytes, never
  splitting a character. Writes alternate between two piece sets and write the
  head last, so an interrupted write leaves the earlier value readable. A
  missing piece reads as nothing; an old single value still reads.
- The presence mark is saved on the device; a restored session reported in
  the last 30 minutes posts nothing.
- `startMobileOrganizationLookup` starts the organization read before hashing
  and the rate limit. The trial RPC runs only for a Super Admin of a trialing
  organization whose trial hasn't started, the one case it changes anything.
- Sign in works while a remembered organization is confirming; the server
  checks the organization, and a late lookup result is dropped.
- A staff member's Home prefetches the team's week when they can see the
  schedule.
- Kept: the presence route's serial steps (each depends on the last) and
  fonts loaded at launch (they ship in the bundle, so loading is local).

## Verify

- `local-storage.test.ts`, `session-presence-report.test.ts`,
  `AuthSessionProvider.test.tsx`, `LoginScreen.test.tsx`,
  `prefetch-home.test.ts`, `packages/mobile-api-core/src/auth.test.ts` and the
  web mobile route tests.
