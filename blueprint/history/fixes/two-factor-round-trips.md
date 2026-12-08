# Fix: Fewer round trips in a two-factor sign-in

**Type:** Fix
**Status:** complete (2026-12-08)
**Fixes:** F-160, F-186

## The problem

On web, after the code the auth provider re-read the user the verification
had just returned, and the code form listed the account's authenticators
(another `getUser`) although the login route had already returned them. On
the phone, checking a code cost four serial round trips: `setSession`'s
`getUser`, the challenge, the verify, and a refresh.

## The fix

- `resolveAuthEventUser` trusts `MFA_CHALLENGE_VERIFIED`.
- `MFAVerify` takes a `factorId`; both login screens pass the verified
  authenticator from the login response (`verifiedTotpFactorId`).
- The app checks the code from `createSeededSupabaseClient`, which holds the
  pending session in memory without asking the auth server, and returns the
  verified session without refreshing it. Checked locally first: the verified
  token already carries the access hook's claims at aal2.
- The web session write after the code stays, since it closes the aal2
  cookie race measured in 8e65647a6.

## Verify

- `auth-event-user.test.ts`, `totp-factor.test.ts`, `MFAVerify.test.tsx`,
  the login page tests, and `apps/mobile/src/shared/lib/api.test.ts`.
- Local stack: a QA two-factor account verified through the seeded client
  with only the challenge and verify requests, and the verified and refreshed
  tokens carried the same claims.
