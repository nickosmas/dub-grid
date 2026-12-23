# Fix: Take the patched axios, domutils and css-select

**Type:** Fix
**Status:** verified
**Completed:** 2026-12-23

### The problem

Advisories published for `axios` 1.20.0 and `domutils` 3.2.2 failed the
dependency audit on every pull request that touches a manifest. The audit
listed eight packages; six of them only pull in `domutils`.

### The fix

Root overrides and lock entries only, resolved with npm 10.9.2, nothing
published within the last week and no new allowlist entry:

- `axios` 1.21.1, under `posthog-node` in the seed tooling.
- `domutils` 4.1.2, in all three places: twice under the HTML parser that turns
  emails into plain text, once under `css-select` in `react-native-svg`.
- `css-select` 7.0.0, since version 5 calls `isTag` from `domutils`, which
  version 4 no longer exports. Version 7 is the release built for it, and it
  brings `css-what` 8.1.0, which also clears three moderate advisories.

These go past the ranges their parents declare. `domutils` 4 and `css-select` 7
are ES modules only, which `require` loads from Node 22.12 and Metro bundles.

### Verification

- The same HTML through both email parsers, their DOM helpers and feed parser,
  and eight selectors through `css-select`, gives byte-identical output on the
  old and new versions.
- A second lock-only install leaves the lock unchanged; `npm ci`, the audit,
  registry signatures and the supply-chain scan pass; the email tests pass.
