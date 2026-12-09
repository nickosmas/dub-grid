# Fix: Two tenant-scoping gaps in server routes

**Type:** Fix
**Status:** complete (2026-12-09)
**Fixes:** F-270, F-271

## The problem

A tenant-isolation review found row level security, the database functions,
Realtime topics and the route checks all holding, with two narrow gaps in the
server's own checks:

- The lint rule that keeps service-client queries inside one organization
  only read tables named as string literals. Nine queries named their table
  through a variable and scoped themselves by hand.
- A token with no organization claim skipped the check that the requested
  organization is the session's own.

## The fix

- `design/no-raw-tenant-query` refuses `.from()` with a table it can't read,
  and the nine queries go through `orgDb`.
- `requireOrgPermissions` refuses a token that names no organization unless
  the request was redirected to the caller's Test Sandbox.

## Verify

- Rule tests cover a variable, a member expression and a template table, and
  the allowed `Array.from`, `Buffer.from` and `storage.from`.
- `permissions.test.ts` covers a missing claim for a session and an actor.
- `npm run type-check`, `npm run lint`, `npm run lint:rules` and
  `npm run test:web` (8,747 tests) pass.
