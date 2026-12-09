# Fix: One rewrite points every body orgId at the Test Sandbox

**Type:** Fix
**Status:** complete (2026-12-09)
**Fixes:** F-274

## The problem

Five routes take `orgId` in the request body and point it at the caller's
Test Sandbox before their handlers run. The settings route listed each
nested field by hand, so a new nested `orgId` left off the list would have
written to the real organization from a sandbox.

## The fix

- `redirectBodyOrgIds` walks the parsed body and sets every text `orgId` to
  the organization the caller was authorized for.
- The settings, recurring, requests, schedule manage and employees manage
  routes call it in place of their own rewrites.

## Verify

- `redirect-org-ids.test.ts` covers nested objects and lists and leaves
  other fields alone.
- The five routes' tests pass unchanged.
