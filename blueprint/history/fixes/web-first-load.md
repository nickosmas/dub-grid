# Fix: Lighter first load on the landing page and every route

**Type:** Fix
**Status:** complete (2026-12-08)
**Fixes:** F-140 (and records F-124, F-126, F-127 and F-153)

## The problem

The landing page reached zod through `lib/subdomain.ts`, which imported the
validated client environment for one optional string. The root layout
preloaded four font files on every route, two of them DM Mono, which only
sets a few schedule figures.

## The fix

- `subdomain.ts` reads `process.env.NEXT_PUBLIC_BASE_DOMAIN` directly. A
  static import trace of `app/page.tsx` reached zod through it before and
  reaches none after.
- The layout preloads only the Latin DM Sans and Inter files.
- Kept: dnd-kit in the grid (about 15 KB of the page; splitting it means a
  second version of every cell's drag wrapper).
- Ledger: F-127's advisories are gone from `npm audit`; F-124 and F-126 are
  still blocked upstream; F-153's remaining items are accepted with reasons.

## Verify

- `subdomain.test.ts`, `middleware.test.ts`, `fonts.test.ts`,
  `env-server-boundary.test.ts`, and `node scripts/audit-check.mjs`.
