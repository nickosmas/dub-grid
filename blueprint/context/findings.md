# Findings

> **Generated file.** The findings ledger: review findings raised by `/audit`
> against the work in progress, each with a durable ID, severity (P0-P3), and
> status. `/implement` marks repaired findings `fixed`, a later `/audit` pass
> moves them to `closed`, and `/complete` refuses to merge while any P0 or P1
> finding is `open` or `fixed`, then archives resolved findings with the work
> and resets this file.

### F-18 [P3] closed - The live MFA-policy integration test can lose its verified session under full-suite load

**File:** `apps/web/src/__tests__/mfa-enforced-in-policies.integration.test.ts:110`
**Found:** 2026-09-25 during 41b3's final gate (full `npm run test`)
**Why it matters:** The challenge verify returned no session once in a full run and passed in isolation (1/1). A TOTP window rollover or local Auth rate limit under parallel live tests are the likely causes; unproven.
**Suggested fix:** Generate the code for the verify moment and retry once on a window edge, or run the live tests serially.
**Resolution:** Seen again 2026-09-28 in a full `test:web` and passing alone. Fixed with the owner's approval (fix/mfa-policy-test-flake): the test answers the challenge through `answerChallenge`, which waits out a TOTP window edge before computing the code and, if the answer is refused, retries once in the next window with a fresh code. A second refusal fails with the auth server's error. It passed three runs in a row alone.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): mfa-enforced-in-policies.integration.test.ts defines answerChallenge (line 62) and uses it at line 136 for the verify step. (`076e90fe4`)

### F-62 [P2] closed - Turning on `secure_password_change` would refuse password changes for two-factor users on sessions older than a day

**File:** `apps/web/src/features/account/client/step-up.ts:44`; `apps/mobile/src/features/profile/lib/step-up.ts:62`; `supabase/config.toml` (`secure_password_change = true`)
**Found:** 2026-09-26 during 41d3's production Auth review
**Why it matters:** Supabase Auth v2.187.0 (`internal/api/user.go:154`) refuses a password update without a reauthentication nonce when the current session started more than 24 hours ago. DubGrid's password step-up replaces the session, so it passes; its authenticator-code step-up keeps the old session, and neither app sends a nonce. Mobile sessions now last until sign-out, so with the setting on, a two-factor user could not change their password on mobile after the first day. Production has it off; local `config.toml` has it on, which the fresh sessions in tests never reach.
**Suggested fix:** Keep it off in production. Before turning it on, either send Supabase's reauthentication nonce with the update or have the authenticator-code step-up issue a fresh session; then set local and production alike.
**Resolution:** Fixed on fix/password-change-fresh-session, the owner's call being "pick the best decision" (2026-09-28): turn it on safely. A signed-in change (web and mobile) always signs in again first, with the current password and, for a two-factor account, its code, which the server answers on the new session. So every change runs on a brand-new session that `secure_password_change` accepts. Route and component tests cover the right, wrong and missing code, and the old code fails them. The owner turned the setting on in production on 2026-11-05, along with "Require current password when updating", which fix/password-policy-current-password supports by sending the current password.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): features/account/server/mfa-lifecycle.ts signs in again with the current password and, for TOTP accounts, the code on the new session (lines 82-125), and SecurityPanel and ProfilePasswordScreen send current_password; config.toml has secure_password_change = true. Landed via the dev merge PR #124; production setting turn-on (2026-11-05) is runtime only. (`a3b5254cc`, #124)

### F-75 [P3] closed - Database functions still let a stale Gridmaster token edit organization data

**File:** `supabase/migrations` (`check_admin_permission_for_org`, `is_authorized_org`, `publish_schedule` and the schedule, recurring and request functions that use them; `start_impersonation`; `force_logout_user`)
**Found:** 2026-09-26 while building 41d6
**Why it matters:** These SECURITY DEFINER functions are granted to `authenticated` and authorize a Gridmaster with `is_gridmaster()` alone, so a stale or stolen Gridmaster token can still edit schedules, publish, and settle requests in any organization by calling them through the data API. `start_impersonation` called directly also starts a session and its in-app notices without the route's audit row and email notice, and `force_logout_user` is gated in its route but not in the database. They are also how impersonated edits work, through routes that do not ask for fresh proof.
**Suggested fix:** A decision for the owner. Requiring `caller_has_fresh_proof()` for a Gridmaster in those checks closes it, but a Gridmaster editing schedules while impersonating would then be asked to confirm their identity every five minutes, and the schedule screens would need the step-up prompt wired in. Alternatively accept it: grants of authority and direct table writes are already closed (051 to 054).
**Resolution:** Narrowed by the owner's choice (2026-09-26, 41d7): migration 055 gives `start_impersonation` and `force_logout_user` the 051 guard, the impersonation route asks for fresh proof before a start (never before an end) and answers a database refusal with the prompt, and the portal runs the start through step-up; live tests prove both refuse a stale Gridmaster, work with fresh proof, and that a stale token still ends a session. Still open: the schedule, recurring, publish and request functions, left unchanged on purpose because fresh proof there would interrupt impersonated editing. Not accepted by the owner (2026-09-28), who also didn't want five-minute prompts. Fixed on fix/gridmaster-writes-need-impersonation: migration 075 binds a Gridmaster's authority over an organization's schedule, recurring, request, publish and job-override functions to an active impersonation of that organization, started by the same auth session. `requireOrgPermissions` applies the same rule to every write in those routes and to settings changes. The live test covers outside, inside, ended, expired and other-session impersonations, a non-Gridmaster, and the unguarded bodies' grants. It also found and fixed a NULL in the two org helpers that would have let the change fall through.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 075_gridmaster_writes_need_impersonation.sql and 055 are present and checksum-locked, 075 is the latest definition of the org helper functions, and gridmaster-writes-need-impersonation.integration.test.ts plus impersonation-fresh-proof.integration.test.ts still exist. (`8ada00358`)

### F-78 [P3] closed - A mobile sign-in that outlives the app's request timeout leaves an orphan server session

**File:** `apps/mobile` sign-in request (15 s client timeout); `apps/web/src/app/api/auth/login/route.ts`
**Found:** 2026-09-26 during the 41d3 Android rehearsal
**Why it matters:** On a slow server (18.6 s observed under load) the phone gives up while the server finishes, so a session is created that the phone never receives, and Security lists an extra signed-in device until it is revoked or expires.
**Suggested fix:** End the created session when the client has gone (for example, a short server-side deadline that signs the new session out), or let the next successful sign-in on that device replace the orphan.
**Resolution:** Fixed in f3eb3fe0 (fix/mobile-login-orphan-session), taking the first option. The mobile login handler is `apps/web/src/features/mobile/server/routes/auth-login.ts`, not the web route the finding names. Past `MOBILE_LOGIN_SERVER_DEADLINE_MS` (the client timeout less one second), or once `req.signal` reports the client gone, it ends the session it just created and answers 504 rather than returning tokens nobody is waiting for; returning them is what leaves the orphan, so the two are decided together. The ending is `endUserSession` with the user and session ids read back from the token just minted, never a `signOut` on the ephemeral client, whose default global scope would sign the person out on every device. Cleanup is best effort and its outcome is recorded as `sessionDiscarded`, since a sign-in already too slow to use must not also fail on tidying up. `MOBILE_REQUEST_TIMEOUT_MS` moved into `@dubgrid/contracts` because the server has to stay under the client's value and two copies would drift. The handler now changes a session, so `MOBILE_DELEGATES` classifies it with assertions pinning that the only session it can end is the one it just created for that request; a sensitive-action gate would be circular on the endpoint that mints the caller's first token (the findings session agreed). Three route tests cover the abandoned sign-in, a cleanup failure still answering 504, and a normal sign-in ending nothing. Not verified against a real slow server: the 18.6 s case came from a loaded Android rehearsal and was not reproduced.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): routes/auth-login.ts uses MOBILE_LOGIN_SERVER_DEADLINE_MS and req.signal abort, calls endUserSession(verified.userId, verified.sessionId), records sessionDiscarded and answers 504; the constant lives in packages/contracts/src/mobile.ts:32. (`f3eb3fe0f`)

### F-121 [P3] closed - Latent inventory parser traps

**File:** `scripts/documentation/inventory.ts:531` (`resolveSourceModule`), walk helpers; `scripts/documentation/check.ts:84`
**Found:** 2026-09-28 by `/audit` (scope: current, 1b86aad5..1cc2be3e; all lenses)
**Why it matters:** each needs a real source to trigger it: an `@/` import in Settings would make the digest read a nonexistent path and crash; a `page.tsx` or `route.ts` under a Next private (`_x`) or `@slot` folder would count as a route; `statSync` follows symlinks, so a loop recurses; untracked local files feed the inventory, so `docs:check` can fail locally but pass in CI; with no `.gitattributes`, a CRLF checkout fails frontmatter parsing and the byte compare.
**Suggested fix:** resolve aliases through tsconfig paths, skip private and slot folders, walk with `lstat` and skip links, and add `* text=auto eol=lf` for the generated and docs files.
**Resolution:** Fixed on fix/p3-quick-wins (2026-11-13): `walkFiles` uses `lstat` and skips links, so a link to an ancestor can no longer recurse; web pages and Route Handlers skip private (`_name`) and `@slot` folders; and `resolveSourceModule` and the Route Handler re-export resolver resolve an aliased specifier (`@/x`) through the nearest tsconfig's `paths`, bounded by the repository root, instead of the digest reading a path that doesn't exist. `.gitattributes` keeps the docs pages and the generated files LF (every one already was, so nothing renormalized). Tests in `docs-inventory.test.ts` fail on the old parser (the link test with ELOOP). The regenerated inventory is unchanged and `docs:check` passes. Not done: untracked local files still feed the inventory, so `docs:check` can still differ between a working tree and CI.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): inventory.ts uses lstatSync, skips _ and @ folders (line 207) and resolves tsconfig paths aliases (line 462); docs-inventory.test.ts has the symlink/private-folder test (line 80) and alias test (line 237). (`1e820d709`, #534)

### F-122 [P3] closed - The env-module declaration pattern could count any uppercase object key

**File:** `scripts/documentation/inventory.ts` (`discoverEnvironmentKeys`, schema-property match)
**Found:** 2026-09-28 by `/audit` (re-review of F-115 on feature/40a-docs-inventory)
**Why it matters:** in an `env.*` module every indented `UPPER_CASE:` key is recorded as a declared environment key, not only properties of the Zod schema. Every current match is a real schema key, so nothing is wrong today; a lookup table with uppercase keys in an env module would add phantom keys that then fail classification.
**Suggested fix:** read keys only from the object literal passed to `z.object(...)` (the TypeScript AST the route parser already uses), or accept the unclassified-key failure as the guard.
**Resolution:** Fixed on fix/p3-quick-wins (2026-11-13): an env module's declarations come from the TypeScript AST, only from the property names of object literals passed to `z.object(...)`, so an uppercase lookup table beside the schema adds nothing. `docs-inventory.test.ts` covers it and fails on the old pattern; the regenerated inventory is unchanged.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): inventory.ts:1224 collects uppercase names only from z.object(...) literals; docs-inventory.test.ts line 511 covers a SCHEMA_KEY case. (`1e820d709`, #534)

### F-123 [P3] closed - Metro's image-size copies stay vulnerable until the Expo SDK upgrade

**File:** `package-lock.json` (`apps/mobile/node_modules/expo/node_modules/@expo/metro/node_modules/metro/node_modules/image-size`, and the copy under `react-native > @react-native/community-cli-plugin > metro`); Dependabot alerts 193, 194
**Found:** 2026-09-28 while clearing the open Dependabot alerts
**Why it matters:** image-size 1.2.1 loops forever on a crafted ICNS, JXL or HEIF file (GHSA-w3rx-r6r6-pgpr, GHSA-5p2g-fcmc-qvqq). Metro uses it only to measure the app's own image assets during a bundle, so the exposure is a stalled build on a developer machine or in CI, not the shipped app or the web server. The fixed 2.0.3 is a major that measures only a buffer, while Metro 0.83.3 passes a file path, so an override would break every image asset; `@expo/metro` 54.2.0 pins metro 0.83.3 exactly, and metro 0.83.8, which drops image-size, is not taken by SDK 54. Moving only the React Native copy to 0.83.8 would leave the alert open through Expo's copy.
**Suggested fix:** Take the next Expo SDK (its `@expo/metro` moves to metro 0.84), then drop the image-size entry from `scripts/audit-check.mjs`. Until then the allowlist entry holds, review by 2026-11-01.
**Update 2026-10-31 (fix/dependency-audit-gate):** the allowlist entry's review date moved from 2026-11-01 to 2026-12-01, since SDK 54 still has no path to metro 0.83.8.
**Resolution:** Fixed on feature/56a-expo-sdk-57 (2026-10-31): Expo SDK 57 moves Metro past image-size, so `npm audit` no longer reports it and its allowlist entry is removed from `scripts/audit-check.mjs`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): image-size no longer appears anywhere in package-lock.json, apps/mobile pins expo ~57.0.31, and audit-check.mjs has no image-size entry. (`c0f8ad324`, #240)

### F-124 [P3] open - No upstream path clears decode-uri-component 0.2.2 in the mobile app

**File:** `package-lock.json` (`query-string` 7.1.3 under `expo-router` and `@react-navigation/native > @react-navigation/core`); Dependabot alert 174
**Found:** 2026-09-28 while clearing the open Dependabot alerts
**Why it matters:** decode-uri-component 0.2.2 decodes malformed percent-encoded input exponentially (fixed in 0.5.0). It ships in the mobile app, where it parses the app's own deep links, so the only trigger is a crafted link opened on the user's own device, which stalls that app. query-string 7 `require()`s it as CommonJS, and 0.5.0 is ESM-only, so an override would break link parsing; even the newest expo-router (57.x) still depends on query-string ^7.1.3.
**Suggested fix:** Revisit when expo-router and React Navigation move to query-string 9.5 or later (which depends on decode-uri-component ^0.5.0), normally with an Expo SDK upgrade. Medium severity, below the `deps:audit` gate, so no allowlist entry is needed.
**Update 2026-10-31:** GHSA-qr28-fpjm-wq7f (quadratic replacement, high, <= 0.5.0) joined the earlier advisory, putting the chain above the gate. Both are allowlisted until 2026-12-01 for the same reason: the fixes are ESM-only and query-string 7 needs CommonJS.
**Update 2026-10-31 (56a):** Expo SDK 57 still brings query-string 7.1.3 and decode-uri-component 0.2.2, so the allowlist entry stays.
**Update 2026-12-08:** re-checked: still blocked upstream. expo-router 58 drops query-string, but it needs the Expo SDK 58 upgrade (with F-123); SDK 57's expo-router still requires query-string ^7.1.3. The allowlist entry was renewed to 2027-03-01 on 2026-12-02.
**Resolution:**
**Update 2026-12-18:** re-checked: still blocked upstream. expo-router's newest SDK 57 release (57.0.32) still requires query-string ^7.1.3, and 7.1.3 is still the last 7.x; only expo-router 58, which needs the Expo SDK 58 upgrade, drops it. The lockfile still carries decode-uri-component 0.2.2 under expo-router's query-string, and the allowlist entry holds to 2027-03-01.

### F-125 [P3] closed - Vitest's mocker advisory needs the Vitest 4 major

**File:** `package.json` (`vitest` ^3.2.7, `@vitest/coverage-v8` ^3.2.7) and each workspace's Vitest config; Dependabot alerts 185, 186
**Found:** 2026-09-28 while clearing the open Dependabot alerts
**Why it matters:** `@vitest/mocker`'s redirect mock can read files outside the project (path traversal), fixed only in 4.1.11; every 3.x release is in range. Vitest runs only on developer machines and in CI over this repo's own tests, so the exposure is a crafted test or mock path in a change we review.
**Suggested fix:** Upgrade `vitest` and `@vitest/coverage-v8` to 4.1.11 or later in one change across web, mobile and the packages, following Vitest's 4.0 migration notes, and run every workspace's suite. Medium severity, below the `deps:audit` gate.
**Update 2026-10-13:** two critical tinypool advisories (GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr, prototype-pollution gadgets reaching code execution through worker options) now put Vitest 3 above the gate. tinypool 2.1.2 fixes them and Vitest 3 cannot take it. All three are allowlisted in `scripts/audit-check.mjs` until 2026-11-15 (fix/dependency-audit); do the upgrade (Vitest 5.0.4 is current) before then rather than re-dating the entry.
**Update 2026-10-31:** a fourth advisory, GHSA-qxg6-89mg-rqv8 (mock registration code injection, fixed in 4.1.12), joined the Vitest entry; its date stays 2026-11-15.
**Resolution:** Fixed on fix/vitest-4 (2026-11-13): `vitest` and `@vitest/coverage-v8` go to 4.1.12, which fixes the mocker advisories and drops tinypool, so the allowlist entry is removed and `deps:audit` passes. npm 10.9.2 crashed resolving Vitest 4's own `vite` dependency (an arborist peer-set bug through vite 8's optional devtools peers); an override (`"vitest": { "vite": "$vite" }`) keeps Vitest on the root vite 7, and a second lock-only install is byte-identical. `minWorkers` is gone from the web config, and four tests moved to Vitest 4's mock rules: a constructor mock is a `function`, and `restoreAllMocks` no longer clears `vi.fn()` mocks. Every workspace's suite passes in a worktree with its own `npm ci`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): package.json has vitest and @vitest/coverage-v8 ^4.1.12 with the vite override (line 125), and node_modules/vitest is 4.1.12. (`ff8223766`, #546)

### F-126 [P3] open - Faker's code-execution advisory waits on @snaplet/copycat

**File:** `package-lock.json` (`node_modules/@snaplet/copycat/node_modules/@faker-js/faker` 8.4.1); `scripts/audit-check.mjs` allowlist; Dependabot alert 175
**Found:** 2026-09-28 while clearing the open Dependabot alerts
**Why it matters:** `faker.helpers.fake()` evaluates its template (GHSA-qxc2-j82w-r537, fixed in 10.5.0). Faker arrives only through the seed tooling (`@snaplet/seed` > `@snaplet/copycat`), whose templates we write, and nothing calls `helpers.fake` with outside input. copycat 6.0.0 is still its newest release and pins faker ^8.4.1, two majors below the fix.
**Suggested fix:** Take a copycat release on faker 10.5 or later when one ships, or replace the seed data generator. The allowlist entry holds until 2026-12-01.
**Update 2026-12-08:** re-checked: @snaplet/copycat 6.0.0 is still the newest release and still pins @faker-js/faker ^8.4.1; the allowlist entry was renewed to 2027-03-01 on 2026-12-02. Clearing it now means replacing the seed data generator.
**Resolution:**
**Update 2026-12-18:** re-checked: @snaplet/copycat 6.0.0 (published 2025-01-14) is still the newest release and still declares @faker-js/faker ^8.4.1, while faker itself is at 10.6.0. The lockfile still carries faker 8.4.1 under copycat, so nothing upstream clears it; the allowlist entry holds to 2027-03-01.
**Update 2026-12-29:** @snaplet/seed is gone: nothing used it, and it alone brought in tar, minimatch and zod 3 at versions with advisories. Faker still arrives through @snaplet/copycat, which `seed.ts` calls directly, so this stays open.

### F-127 [P3] closed - braces, node-forge and sprintf-js have no fix the mobile toolchain can take

**File:** `package-lock.json` (`braces` 3.0.3 under Metro, Jest, `eslint-config-next`, `shadcn` and `@snaplet/seed`; `node-forge` 1.4.0 under `@expo/cli`; `sprintf-js` 1.0.3 under `react-native`'s `babel-jest`); `scripts/audit-check.mjs` allowlist
**Found:** 2026-10-13 while clearing the `deps:audit` gate for release PR #131
**Why it matters:** GHSA-vfj7-8cjw-p6xm (braces stack exhaustion on a nested brace pattern) has no fixed release, nor does GHSA-86w9-cpqp-85rv (node-forge accepting extra data in a PKCS#1 v1.5 signature). GHSA-hp3w-g68c-fv3c (sprintf-js) is fixed only in 1.1.4, outside argparse 1's range. Every copy is build, bundling or test tooling. The patterns and configs are our own, and the app does not use Expo code signing. So the exposure is a hostile change we review, or a crashed build, not the shipped app or the web server.
**Suggested fix:** Take a braces or node-forge release when one ships. Otherwise take the Expo SDK upgrade (with F-123), which moves Metro and Jest. The allowlist entries hold until 2026-12-01.
**Update 2026-10-31:** the braces and sprintf-js advisories no longer appear in `npm audit`, so their entries were removed. node-forge gained eleven advisories; its fix 1.4.1 (2026-10-27) is inside the freshness window, and the entry now says to take 1.4.2 after 2026-11-03 (review 2026-11-10).
**Update 2026-10-31 (56a):** Expo SDK 57's `@expo/cli` still depends on node-forge 1.4.0; the entry stands.
**Resolution:**
**Resolution 2026-12-08:** re-checked: `npm audit` no longer reports braces, sprintf-js or node-forge (the lockfile resolves node-forge 1.4.2 under `@expo/cli`), and `audit-check.mjs` carries no entry for any of them.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): audit-check.mjs has no braces, node-forge or sprintf-js entry, the lockfile has no sprintf-js, node-forge resolves 1.4.2 and braces 3.0.3 (the fixed release). Did not get a clean npm audit run offline. (`292f8388b`)

### F-128 [P3] closed - The mobile session is stored in one SecureStore value over its 2,048-byte guidance

**File:** `apps/mobile/src/shared/lib/local-storage.ts:32` (`setStoredValue`, the Supabase auth storage)
**Found:** 2026-10-22 during 40e4a's simulator and emulator qualification
**Why it matters:** Every sign-in logs Expo's warning that the value "is larger than 2048 bytes and it may not be stored successfully", and that a future SDK may throw. Today it is stored and restored: a cold start kept the session on the iOS Simulator and the Android emulator. If an SDK upgrade starts rejecting it, every sign-in would fail to persist, and people would be signed out on each launch.
**Suggested fix:** Store the session in chunks under the 2,048-byte guidance, or keep a key in SecureStore and the encrypted session in ordinary storage, with a migration that reads the old single value. Check before the next Expo SDK upgrade (with F-123).
**Update 2026-10-31 (56a):** expo-secure-store 57 no longer checks the value's size, so the warning is gone and nothing throws; the session survived a reinstall on the iOS Simulator. The value is still over Apple's guidance, so the finding stays open for a decision.
**Resolution:** Fixed 2026-12-08 (fix/mobile-startup-costs). A value over 1,800 bytes is stored in pieces under its key, never splitting a character, with a head that names the pieces. Each write uses the other of two piece sets and writes the head last, so an interrupted write leaves the earlier value readable; a missing piece reads as nothing, and an old single value still reads as it is.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): apps/mobile/src/shared/lib/local-storage.ts has CHUNK_BYTES = 1800, chunk keys with a generation and splitIntoChunks, as the resolution describes. (`68797bc49`, #1017)

### F-129 [P2] closed - Hard page loads wait on serial edge-to-Oregon round trips in the proxy

**File:** `apps/web/src/proxy.ts:367-395` (verify before anything else), `:126-146` (`readMemoized`: Redis, then the database), `:703-741`; `apps/web/src/lib/auth/verify-token.ts:69` (`createRemoteJWKSet`)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** Speed Insights (production, US desktop, p75) shows a 2.53s TTFB, about 70% of the 3.67s LCP. The proxy runs at the edge PoP, not in pdx1. On a fresh isolate it fetches the JWKS from Supabase (about 735ms measured 2026-09-26). It then reads org access as a Redis GET and, after the 10s memo and 30s Redis TTL lapse, a PostgREST query, one after the other. It verifies the token before starting those reads, though they need only `claims.org_id`. A hard load after idle hits every cold path.
**Suggested fix:**

- Verify against keys shipped with the build (`createLocalJWKSet`, falling back to the remote set on an unknown `kid`).
- Start the org reads from `decodeJwt` alongside `jwtVerify`.
- Read org visibility straight from the database rather than Redis then the database, or lengthen `mwOrgAccess`'s TTL (writers already invalidate it).
- Consider pinning the proxy to pdx1, checking `x-vercel-id` on a deploy.
- Measure first with `PERF_TIMING=1` and a `mw_session` span.
  **Resolution:** Fixed on fix/login-speed (2026-10-30): the proxy verifies with keys shipped in the build (`getProxyJwks`, remote only for a key added since) and reads org visibility and state from the memo straight to the database, dropping the Redis layer and its writers. Local Server-Timing on a fresh process: `jwt_verify` 35 to 1.2ms, `mw_org_access` 472 to 128ms. Not done: overlapping the org reads with verification (nothing left to overlap) and pinning the proxy to pdx1 (would add a hop to static public pages). Re-examined 2026-10-30 (second /audit pass): verification and org access hold, so it stays fixed. Not closed: the billing-policy leg of the same `Promise.all` still goes Redis then database (F-157), route handlers still verify against the remote key set (F-158), and the post-idle token refresh runs before the org reads (F-159).

**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): proxy.ts:383 verifies with getProxyJwks() (keys shipped in the build, tested in proxy-jwks.test.ts) and the memo comment at line 55 states the Redis layer was dropped for the database read; follow-up #232 (87fa6ecee) also on dev. (`a4054c605`, #221)

### F-131 [P2] closed - App pages paint nothing until the browser re-checks the session over the network

**File:** `apps/web/src/components/RouteGuards.tsx:94-100`; `apps/web/src/components/AuthProvider.tsx:90-102`; `apps/web/src/lib/browser-auth.ts:190-198`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** `ProtectedRoute` shows `BrandLoadingScreen` while `isLoading || !user`. `isLoading` clears only after `getBrowserAuthSession()` and then `supabase.auth.getUser()`, which is a round trip to Supabase Auth. Only then do permissions, bootstrap and the page's queries start. The server has already verified the token, so this is a client waterfall in front of every signed-in page, on top of downloading and hydrating 450-620 KB gzip of JS.
**Suggested fix:** Seed `AuthProvider` with the user and claims the server verified, so `isLoading` starts false, and run `getUser()` in the background as revalidation. Next step: server-prefetch the org bootstrap into the QueryClient.
**Resolution:** Fixed on fix/login-speed (2026-10-30): the `(app)` layout passes the user id its check verified, and `AuthProvider` paints with the cookie session's user when it matches and the token is unexpired, running `getUser()` behind it; a failed check signs out as before. Tested (`AuthProvider.test.tsx`), and seen in the browser: page queries start before `getUser`. Re-examined 2026-10-30 (second /audit pass): holds for hard loads. Not closed: the soft navigation after sign-in still waits on the browser `getUser` (F-155), two-factor sign-in repeats it (F-160), and the background `getUser` holds the auth lock (F-162).
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): AuthProvider.tsx (lines 64 and 156) paints from the cookie session's user before getUser answers, and AuthProvider.test.tsx exists. (`a4054c605`, #221)

### F-132 [P2] closed - The sign-in pages load the whole signed-in app shell

**File:** `apps/web/src/app/(app)/login/`, plus `forgot-password`, `reset-password`, `accept-invite` and `auth/verify` under `(app)`; `apps/web/src/app/(app)/layout.tsx:47, 79-126`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** `/login` (Speed Insights 73) inherits `force-dynamic`, the layout's session and flag reads, and AuthProvider, QueryProvider, PostHog, AppShell, Header and `app-ui.css`. A production build puts its first-load JS at about 470 KB gzip, more than `/dashboard`. PageSpeed (desktop, 2026-10-30) scored it 76, with 460ms Total Blocking Time and 221 KiB of unused JS, 141 KiB of it in one chunk. It also reports an unused Supabase preconnect and 43 KiB of render-blocking CSS; on mobile that CSS is 1.33s of LCP render delay against a 20ms TTFB.
**Suggested fix:** Move the sign-in routes into a sibling group such as `(auth)` with a thin layout holding only what `OrgLogin` needs (AuthProvider, QueryClient, SignInPrefetch). Keep `app-ui.css` and AppShell out of it.
**Resolution:** Fixed on fix/login-speed (2026-10-30), differently from the suggestion: the sign-in pages stay under `(app)` (they need its auth provider, query cache and `app-ui.css`), and `AppChrome` loads the shell through `next/dynamic` everywhere else. First-load JS gzip: `/login` 467 to 413 KB, `/accept-invite` 467 to 381 KB, `/forgot-password` 461 to 371 KB. Re-examined 2026-10-30 (second /audit pass): holds for `/login`'s own bundle. Not closed: the repair added a chunk download in series after sign-in (F-154), and `SignInPrefetch` still pulls app modules into `/login` (F-161).
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): components/AppChrome.tsx loads AppShellProviders through next/dynamic (line 10) so sign-in pages skip the shell. (`a4054c605`, #221)

### F-133 [P3] open - Every signed-in route renders in a function because the nonce CSP forbids prerendering

**File:** `apps/web/src/app/(app)/layout.tsx:47` (`export const dynamic = "force-dynamic"`); `apps/web/src/proxy.ts:217-219, 269-273`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** The pages render no server data, so their shell could come from the CDN. Instead each hard load invokes a function, which can cold start. The cold-start share of TTFB is unmeasured.
**Suggested fix:** Check Vercel's function cold-start metrics first. If they matter, move to a hash-based CSP or SRI (`experimental.sri`) and drop `force-dynamic` for shell routes. This is architectural, so do it after F-129 to F-132.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** the suggested fix now conflicts with later work. The layout verifies the session on the server to paint at once (F-131) and reads client flags (F-158), and the sign-in pages moved onto the nonce policy (F-204). Prerendering would lose the first and need `'unsafe-inline'` again. Measure cold starts before pursuing it.
**Measured 2026-12-18, now open:** the cost is real and it is the cold start. Six requests in a row to production `https://www.dubgrid.com/login` (a dynamic route under the same root layout and nonce policy, all `x-vercel-cache: MISS`, edge `sfo1` to function `pdx1`) took 1.62 s to first byte for the first, after idle, then 0.12 to 0.24 s; a static asset (`/icon.png`) took 0.15 s. So a warm function costs about what the CDN does, and a cold one adds about 1.4 s to a hard load. Locally, a production build renders a signed-in RSC payload in 5 to 8 ms with the proxy under 4 ms (`PERF_TIMING=1`). The fix is still the architectural one above, with the 2026-11-13 conflicts, so it stays open rather than taken here.

### F-134 [P2] closed - Sentry's full SDK, Session Replay included, downloads and parses on every page at boot

**File:** `apps/web/src/lib/sentry.ts:84` (`void import("@sentry/nextjs")` at module load); `apps/web/src/instrumentation-client.ts:60-68`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** The async chunk is 588 KB raw / 184 KB gzip and contains rrweb and `replayIntegration`, though Replay only attaches with consent. It competes with page chunks for bandwidth and the main thread during hydration, which feeds TBT and INP.
**Suggested fix:**

- Import the SDK on `requestIdleCallback` or after `load`; the existing queue already covers early errors.
- Load Replay through `lazyLoadIntegration` only after consent.
- Add Sentry's `bundleSizeOptimizations` (exclude the replay iframe, shadow DOM and worker).
  **Resolution:**
  **Update 2026-11-13 (re-check against dev):** still open. Don't use `lazyLoadIntegration`: it loads from Sentry's CDN, which the CSP doesn't allow. Import the SDK on idle or `load` and add `bundleSizeOptimizations`; Replay stays in the one SDK chunk on purpose.
  **Update 2026-11-13 (fix/web-page-weight):** fixed as the re-check suggested. `lib/sentry.ts` starts the SDK import after the page's load event and an idle callback (a 500ms timer where Safari has none), and until it loads an uncaught error or rejection is queued for it (`bufferEarlyErrors`), so nothing thrown at startup is lost. On a local production build the page's chunks finished at 0.66s, load at 0.70s, and the 158 KB gzip Sentry chunk was requested at 3.7s. Tested in `sentry-loading.test.ts`. `bundleSizeOptimizations` not added.

**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): lib/sentry.ts defers the SDK import until after load and idle with early-error buffering (lines 54-80) and lib/sentry-loading.test.ts exists. Could not run the test locally (vitest failed to start in this worktree). (`a6e72a720`, #539)

### F-135 [P2] closed - Each staff-search keystroke re-renders every Schedule grid section

**File:** `apps/web/src/components/ScheduleGrid.tsx:1076-1090` (`sectionBlockPropsAreEqual`); `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:2920-2930`; `Toolbar.tsx:636`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** `searchMatchedEmployeeIds` is a new Set per keystroke and reaches every section as `highlightEmpIds`. The comparator returns false for any changed prop outside `CELL_READ_KEYS` and `CONTENT_COMPARED_KEYS`, and this one is in neither. Rows and cells are not memoized, and React Compiler is off, so every cell re-renders while typing. `MonthView` is not memoized either. This is a likely part of the 360ms p75 INP.
**Suggested fix:** Pass `useDeferredValue(staffSearch)` (or a 150ms debounce) to the grid. Compare `highlightEmpIds` by membership for the section's own employees. Wrap `MonthView` in `memo`.
**Resolution:** Fixed on fix/performance-quick-wins (2026-11-13), as suggested: the grid and Month view highlight from `useDeferredValue(staffSearch)`, so the field updates at once and the grid follows in a render React can interrupt. `sectionBlockPropsAreEqual` compares the highlight with `sameSearchHighlight` (whether anyone matched, and which of the section's own people did), and `MonthView` is memoized. Tested in `schedule-grid/searchHighlight.test.ts`; the INP change is not measured.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): SchedulePageClient.tsx:3440 uses useDeferredValue(staffSearch), ScheduleGrid.tsx:927 compares with sameSearchHighlight, and schedule-grid/searchHighlight.test.ts exists. (`8555142c7`, #533)

### F-136 [P2] closed - The Schedule Builder's suggestion engine re-runs synchronously in render every 30s and on every edit

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:651-654` (30s `setCurrentTimeTick`), `:3474-3480`, `:7134-7158` (`suggestCoverageFixes` in `useMemo`)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** While the panel is open, the clock tick changes `hasDateAndTimeStarted`. That rebuilds `coverageMatrix` and re-runs the whole engine every 30s even when nothing changed, and again on every save and peer broadcast. Its own speed test measures about 40ms on a laptop for 40 people over 14 days, so a slower device lands a long task on whatever the user clicks.
**Suggested fix:** Round the tick to the next shift start or keep it in a ref, so it changes only when a shift actually starts. Compute suggestions in a transition or a Web Worker (the input is plain data), and debounce after edits.
**Resolution:** Partly fixed on perf/coverage-clock (2026-11-30): the coverage check reads its own clock, which moves only when `startedShiftsKey` changes (the organization's day and which of its shifts have started), so the 30-second tick no longer rebuilds `coverageMatrix` or re-runs `suggestCoverageFixes` while nothing starts; the clock still ticks every 30s for the time-zone clocks and the grid's own started checks. Still open: the engine still runs synchronously in render on every save and peer broadcast; moving it to a transition or a Web Worker and debouncing after edits remain. Not exercised in a browser: no local organization has coverage requirements, so the panel showed its empty state.
**Update 2026-12-02 (perf/coverage-suggestions-off-render):** fixed. `suggestCoverageFixes` no longer runs in render after an edit. The page builds the engine input in render (cheap), and `useSettledComputation` runs the engine at once only when the panel opens or its period or rows change. Otherwise it keeps the last suggestions until edits and peer updates stop for 250ms, then runs once in a timer as a transition, so a burst of saves costs one run instead of one per save. Build, Apply all and the counts read the current input, and Apply already checks the live draft ("no longer free"). A Web Worker was ruled out: the engine carries closures (availability, work limits) that can't be sent to one. Tests in `useSettledComputation.test.ts`. Checked in a browser against Calm Haven with temporary requirements, removed afterwards: the panel opened with 76 suggestions for Dec 3, applying one left 74 with the person's other suggestion gone, and Undo restored 76.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): The ledger's 'still open' part was closed by #834: SchedulePageClient.tsx:8585 runs findCoverageFixes through useSettledComputation (hooks/useSettledComputation.test.ts exists) and #756 (57cdd1559) stops the 30s tick from recomputing. (`b19bb5368`, #834)

### F-137 [P2] open - Per-save grid commit cost grows with cells

**File:** `apps/web/src/components/ScheduleGrid.tsx:1091-1098` (comparator re-reads every cell twice), `:5202-5300` (two employee-by-day scans per section), `:604-760` (a Popover root per cell); `DroppableCell.tsx:25`, `DraggableShift.tsx:23`; `apps/web/src/hooks/useSchedulePresence.ts:531` (`cellEditors`, not in the comparator)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:**

- Every `setShifts` changes every accessor. The comparator then runs `readSectionCell` (about 25 lookups, a `JSON.stringify` and a linear `requests.find`) on both sides for every cell.
- Each section scans all employees by days twice.
- Every cell carries a Popover root and dnd-kit hooks.
- A peer's focus rebuilds `cellEditors` and re-renders all sections in other tabs.
- The size is unprofiled.
  **Suggested fix:** Profile a save, a drag and a peer focus in a 2-week view of a large org. Then:
- pass per-section change versions from the save path;
- index requests by key;
- build the guest index once;
- use one delegated hover card;
- give each section only its slice of `cellEditors`.
  **Resolution:**

**Measured 2026-12-18, now open:** a local production build, Calm Haven's 2 Weeks view (994 grid cells, 938 of them empty and addable, about 5,300 DOM nodes), signed in as `qa-admin@dubgrid.test`. Pasting one shift into an empty cell (Cmd+C, Cmd+V) cost one 73 ms long task on an unthrottled Apple Silicon Mac, and 7 long tasks totaling 927 ms, the longest 302 ms, under a 4x CPU throttle (Chrome DevTools Protocol), so a mid-range laptop stalls about a second per save at this size. The suggested fixes stand; none is cheap enough to take inside this pass.

### F-138 [P2] closed - Returning to the Schedule tab refetches and replaces the whole ±90-day window

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:2660-2661`, `:1308-1366` (`refetchScheduleData`), `:2323-2335` (publish and discard broadcasts); `_lib/schedule-cache.ts:42`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** After 10s away, or on any publish or discard in the org, every open tab fetches 180+ days of shifts and notes. It replaces every entry (so F-137's work runs for every cell) and `setQueryData` deep-compares the whole map through structural sharing.
**Suggested fix:**

- Refetch the visible period first and backfill on idle.
- Keep entry identity when unchanged.
- Set `structuralSharing: false` on the schedule cache key.
  **Resolution:** Partly fixed on perf/schedule-refetch-identity (2026-11-30). `replaceWithinWindow` keeps the object the grid already holds for every cell and note a refetch returns unchanged, and returns the current map itself when nothing changed, so returning to the tab re-renders only what moved (and nothing when nothing did); the schedule window cache sets `structuralSharing: false`, since the merge already keeps identity. Checked in the browser: a simulated return to the tab refetched shifts, notes and published ranges, and the grid kept its 469 cells with no errors. Still open: the refetch still asks for the whole loaded window; fetching the visible period first and backfilling on idle remains.
  **Update 2026-12-02 (perf/schedule-visible-first):** fixed. Returning to the tab and a peer's publish or discard refresh the dates on screen first: the visible period padded a week each side (`splitVisibleFirst`), then the rest of the loaded window before and after it when the browser is idle, each part replacing only its own dates. A newer refresh drops a pending backfill. Reconnects, request reloads and window changes keep the single refresh. Checked in the browser on Calm Haven's week of Nov 29: a simulated return to the tab fetched Nov 22 to Dec 12 first, then Sep 3 to Nov 21 and Dec 13 to Mar 2, with no errors and the grid and other-week draft banner unchanged. Tests in `schedule-window.test.ts`.

**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): splitVisibleFirst in schedule/_lib/schedule-window.ts:271 is used by SchedulePageClient.tsx:1762 to refresh the visible period first and the rest when idle, with schedule-window.test.ts present. (`d84b73649`, #828)

### F-139 [P2] closed - The staff page waterfalls and fetches the whole organization's records for one person

**File:** `apps/web/src/components/staff-detail/StaffDetailPage.tsx:291-308` (`fetchEmployeeById`, then `fetchRecurringShifts`), `:976` (every profile change request), `:1014-1033` (org-wide corrections and notes over up to a year, filtered on the client), `:983` (`directory.find` per row)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** `/people/[id]` scores 74 and ships 538 KB gzip of first-load JS. Its data cost grows with the organization rather than the person.
**Suggested fix:** `Promise.all` the two fetches. Filter corrections, notes and change requests by `emp_id` on the server. Use a Map for the directory.
**Resolution:** Re-examined 2026-10-30 (second /audit pass) after the staff page rework: shift requests are now filtered by `empId` (`StaffDetailPage.tsx:962`). Still open: the employee-then-recurring waterfall (`:295-318`), organization-wide corrections and notes filtered on the client (`:1002-1019`, `:1038-1056`), every profile change request (`:969-978`) and `directory.find` per row (`:984`). See also F-168.
**Update 2026-11-30 (fix/staff-page-person-scoped):** fixed. The person's record and their recurring shifts load together rather than one after the other. Corrections and schedule notes take an optional `empId` (`fetchCorrections`, `fetchScheduleNotes` in `schedule/manage`), and `GET /api/people/change-requests` an optional `employeeId` (refused unless a UUID), so the staff page reads only that person's rows for the chosen period; its query keys carry the id. Request rows look names up in a Map built once, not `directory.find` per row. Checked in the browser on a Calm Haven staff page: the recurring fetch starts beside the record, all three requests carry the person's id, and October's three corrected days still read Corrected with their Was text. The first-load JS size the finding cites is not addressed here; F-168 covers the page's rendering cost.
**Update 2026-11-13 (re-check against dev):** requests are filtered by `empId`, and these queries now load only on the Schedule or Requests tab. The employee-then-recurring waterfall, organization-wide corrections and notes, every profile change request, and `directory.find` per row are still open.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): The 'still open' note was superseded by #751: StaffDetailPage.tsx loads the person and recurring shifts as separate parallel queries (lines 238-260) and fetchCorrections/fetchScheduleNotes take employeeId (lines 982, 997). (`2d76e02a5`, #751)

### F-140 [P3] closed - Code splitting gaps across signed-in routes

**File:**

- `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:29, 38-40, 66` (MonthView, PublishHistoryPanel and modals imported statically)
- `components/staff-detail/StaffDetailPage.tsx:10-16, 89` (the invite, access and edit modals)
- `app/(app)/settings/page.tsx:7` (static `BillingSettings`, which defeats `SettingsPage.tsx:93`'s `dynamic()`)
- `components/Header.tsx:33, 41-43` (sandbox and nav dialogs)
- `lib/subdomain.ts:1` (pulls zod onto the landing page)
- `app/layout.tsx:38-52` (DM Sans and DM Mono preloaded on every route)
  **Found:** 2026-10-30 by /audit (scope: full; lens: performance)
  **Why it matters:** First-load JS is 612 KB gzip on `/schedule` and 538 KB on `/people/[id]`. Most of the code above runs only on a click.
  **Suggested fix:**
- `next/dynamic` each on-demand component.
- Load dnd-kit only for editors.
- Read `NEXT_PUBLIC_*` directly in `subdomain.ts`.
- Preload only Inter in the root layout.
  **Resolution:**
  **Update 2026-11-13 (re-check against dev):** every part is still present. Narrow the font advice: keep the DM Sans preload (every header's wordmark uses it) and drop only DM Mono if it isn't above the fold.
  **Update 2026-11-13 (fix/web-page-weight, measured):** a production build of dev puts first-load JS at 585 KB gzip on `/schedule`, 579 on `/people/[id]`, 556 on `/people` and 384 on `/dashboard`; 371 KB is shared by every app page (React DOM 72, Supabase auth and realtime 65, Next runtime 41, React Query and zod). Loading Schedule's Month view, history panel and modals, the person page's dialogs and the sandbox dialog on demand saved only 6, 2 and about 1 KB, so those were left static; Settings' billing-only screen loads `BillingSettings` on demand (-14 KB). The remaining weight is the pages' own grid and editors, not on-click code.
  **Resolution 2026-12-08 (fix/web-first-load):** `subdomain.ts` reads `NEXT_PUBLIC_BASE_DOMAIN` directly, so the landing page's static imports no longer reach zod (traced before and after; `lib/env` is reached only through the session effect's dynamic import). The root layout preloads only the Latin DM Sans and Inter files; DM Mono sets two small schedule figures and loads on demand. dnd-kit stays in the grid: it is about 15 KB of a 585 KB page, and loading it only for editors would mean a second, hookless version of every grid cell's drag and drop wrapper.

**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): subdomain.ts reads NEXT_PUBLIC_BASE_DOMAIN directly (line 66), the root layout notes DM Mono loads on demand (layout.tsx:37), and BillingSettings is dynamic() in settings/page.tsx:17 (from #539, a6e72a720). (`369cc5764`, #1015)

### F-141 [P2] closed - RLS policies call SECURITY DEFINER helpers per row instead of once per query

**File:** `supabase/migrations/003_rls_policies.sql:578-590, 937-941`, `035_draft_state_editor_only.sql:12-35`, and the `gridmaster_all_*` policies; helpers in `016_harden_authorization_boundaries.sql:32` and `002_functions_triggers.sql:88-102`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** 221 policy uses of `caller_org_id()` and none wrapped as `(SELECT ...)`, likewise `check_admin_permission`, `is_gridmaster` and `auth.uid()`. Unwrapped, Postgres may evaluate them per row; each queries membership tables. The grid reads cells, snapshots and segments through RLS with the browser client (`lib/db/shifts.ts:54-66`), and Realtime re-checks policies per change per subscriber.
**Suggested fix:** EXPLAIN ANALYZE a grid read on a seeded large org. If the helpers appear per row, add a migration recreating the hot policies with `(SELECT public.caller_org_id())` and the like.
**Resolution:** Confirmed and fixed 2026-12-01 (perf/rls-helpers-once-per-query). EXPLAIN ANALYZE of a signed-in Super Admin's 90-day grid read on the seeded database (schedule_cells with snapshots and segments, 667 rows) showed every helper in each table's row filter and took 797 ms. Migration 151 rewrites the 153 policies in `public` and `realtime` that called `caller_org_id()`, `is_gridmaster()`, `caller_org_role()`, `auth.uid()` or `check_admin_permission('<permission>')` bare, wrapping each as `(SELECT ...)`; the statements are the policies' own expressions read from the schema at 150, with only those calls changed. Calls that take the row (`is_own_sandbox_org(organization.id)`, `check_admin_permission_for_org(..., org_id)`) are unchanged. The same read now resolves each helper once as an InitPlan and takes 10 ms, with the same rows. All 92 live-database integration test files (526 tests) pass with 151 applied, and `migration-151-rls-helpers-once-per-query.integration.test.ts` fails if any policy brings a bare call back. `coding-standards.md` states the rule.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 151_rls_helpers_once_per_query.sql exists and migration-151-rls-helpers-once-per-query.integration.test.ts still fails on any bare helper call in a policy. Not run here (needs the database). (`22e8c1df7`, #792)

### F-142 [P2] closed - The hourly expiry cron re-dispatches every lapsed invitation, forever

**File:** `apps/web/src/app/api/cron/expire-requests/route.ts:85-105`; `apps/web/src/app/api/cron/trial-expiry/route.ts:111-145` (pass 2, daily)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:**

- The query selects every expired, unaccepted, unrevoked invitation, with no "notified" marker and no ORDER BY, and `.limit(500)`.
- It dispatches each one serially. Each dispatch runs three lookups before its dedupe check.
- The work grows with every invitation that ever lapses. Past 500, newly lapsed ones may never be picked.
- The cron routes set no `maxDuration`.
- Trial-expiry pass 2 re-dispatches every expired, never-paid organization daily.
  **Suggested fix:** Bound the window (`expires_at > now() - interval '2 hours'`) or add an `expiry_notified_at`. Add an ORDER BY. Dedupe before the lookups. Set `maxDuration`.
  **Resolution:** Fixed on fix/performance-quick-wins (2026-11-13): the invitation pass reads only invitations that lapsed in the last six hours, oldest first. Six hours rather than two because the hourly run comes from GitHub Actions, whose schedules can run late or be skipped, and the dedupe makes the repeats harmless. Every cron route sets `maxDuration = 60`, which the Hobby plan allows with or without Fluid compute. Tested in `expire-requests/route.test.ts`, which fails on the old query. Left alone: dedupe before the lookups, and trial-expiry pass 2, which needs organizations whose trial ended up to the longest grace before it to raise lock alerts, so bounding it is a separate change.

**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): expire-requests/route.ts bounds the invitation pass with .gt(expires_at, now - INVITATION_LOOKBACK_MS) (lines 110-118), every cron route sets maxDuration, and route.test.ts exists. (`8555142c7`, #533)

### F-143 [P2] closed - The notification dedupe has no index to use, and notifications are never pruned

**File:** `apps/web/src/features/notifications/server/events.ts:1462-1474` (`hasExistingNotification`: `org_id`, `type`, `metadata->>key`); notifications indexes in `001` all lead with `user_id`; `sender.ts:289` (an email-tracking row per email)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** Likely a scan of the org's notifications on each dedupe. The crons in F-142 and the Stripe webhook call it per row, and the table only grows.
**Suggested fix:** EXPLAIN it. Add a partial index on `(org_id, type)` or dedupe per recipient through the `user_id` index. Add retention for read, archived and email-tracking rows.
**Resolution:** Re-examined 2026-10-30 (second /audit pass): no notifications index leads with `org_id` (`001:1432-1436`), so the dedupe can only filter after reading across organizations; five overlapping `user_id` indexes also slow every insert. Still needs EXPLAIN.
**Update 2026-11-13 (re-check against dev):** still open. Add the `(org_id, type)` index; don't dedupe per recipient, which would send a duplicate to someone added after the first alert.
**Update 2026-12-01 (fix/notification-dedupe-index):** confirmed and half fixed. EXPLAIN on the seeded database showed a sequential scan of every notification for the dedupe (cost 166); migration 150 adds `idx_notifications_org_type` on `(org_id, type)` for rows with an organization, and the same lookup becomes an index scan (cost 8). `migration-150-notification-dedupe-index.integration.test.ts` checks the plan. Still open: retention. Pruning read, archived and email-tracking rows deletes people's alert history, which the Privacy Policy covers only under general account data, so how long to keep them waits on an owner decision.
**Update 2026-12-01 (fix/alert-retention):** fixed. Owner decision (2026-12-01): read and archived alerts are deleted after 180 days, email records after 90 days, and unread alerts are kept. A daily job, `/api/cron/prune-notifications`, deletes them in batches of 500 behind the `cron_prune_notifications` kill switch. It never deletes the six alert types whose row stops a repeat (`REPEAT_GUARD_NOTIFICATION_TYPES`, which also types `hasExistingNotification`), because the trial cron re-dispatches daily and would alert again. The Privacy Policy and the Alerts page say so. Tests in the route's `route.test.ts`; the filters were checked against the local database.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 150 creates idx_notifications_org_type; retention landed in 6984c62d0 (#804): prune-notifications cron route exists, is scheduled in apps/web/vercel.json, uses 180/90 day constants and excludes REPEAT_GUARD_NOTIFICATION_TYPES; route.test.ts present. (`b02f78a87`, #791)

### F-144 [P2] closed - Creating or answering a shift request waits for every approver's alert to send

**File:** `apps/web/src/app/api/schedule/requests/route.ts:238, 256, 562, 606, 663`; `packages/mobile-api-core/src/shift-requests.ts:168, 180, 550, 573, 594`; `apps/web/src/features/notifications/server/sender.ts:152-300`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** These handlers `await` the dispatch. Per recipient, `sendNotification` makes 6-8 sequential calls (facts, insert, Expo push, preferences, throttle, dedupe, `getUserById`, org name, Resend, insert) before the requester gets a response.
**Suggested fix:** `after(() => dispatchNotificationEvent(...))`, as `shifts/publish/route.ts:149` already does.
**Resolution:** Fixed on fix/performance-quick-wins (2026-11-13): `dispatchNotificationEventAfterResponse` (`features/notifications/server/after-response.ts`) hands the send to `after()`. The web requests route uses it for every action, and the mobile routes pass it to `mobile-api-core` as the injected dispatcher, so the package stays free of Next. `settleOrNotify` still settles and picks the alert before answering, since the response reports the settlement. Route tests show the response comes back before the alert is sent.
**Update 2026-11-13 (re-check against dev):** still open: #286 moved other routes to `after()` but not these. Keep `settleOrNotify`'s choice of event synchronous and defer only the dispatch.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): after-response.ts wraps dispatchNotificationEvent in after(); apps/web/src/app/api/schedule/requests/route.ts calls dispatchNotificationEventAfterResponse at lines 407, 425, 773, 816, 895, and the mobile shift-request routes use it too, with tests. (`8555142c7`, #533)

### F-146 [P2] closed - Publish alerts fan out with no concurrency limit and a query chain per recipient

**File:** `apps/web/src/features/notifications/server/publish-alerts.ts:126-147`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** `Promise.allSettled` over every affected person, each through F-144's 6-8 call chain. A 150-person publish is about 1,200 queries and 150 concurrent Resend calls. Resend failures are only logged, so a rate limit would drop emails silently.
**Suggested fix:**

- Load contacts, preferences and throttle counts for all recipients in one query each.
- Bulk-insert the in-app rows.
- Cap concurrency.
- Use Resend's batch send.
  **Resolution:**
  **Update 2026-11-28 (fix/publish-alerts-bounded):** concurrency is capped: a publish sends at most 8 people's alerts at once (`mapInBatches`, `PUBLISH_ALERT_CONCURRENCY`), every result still collected and logged. Still open: loading contacts, preferences and throttle counts for all recipients in one query each, and bulk-inserting the in-app rows.
  **Update 2026-11-13 (re-check against dev):** still open; 51j's can-still-sign-in check adds to each recipient's chain. A batched version must keep 51j's gating and 46f's visibility rules.
  **Update 2026-12-01 (fix/publish-alerts-batched):** fixed. A publish hands every person's alert to `sendNotificationsToMany`, which reads sign-in facts (51j), email preferences, this hour's sent emails and first names with one query each for everyone, writes all in-app rows in one insert and the sent-email records in another, and sends push and email at most 8 people at a time. Each person keeps the same rules as `sendNotification`: no account or a disabled one gets nothing, Suspended gets the in-app row only, preference and the hourly limit gate email, and a failed throttle read lets email go as before. 46f's visibility is still decided per person before the batch. The email itself is rendered by one helper shared with `sendNotification`. Tests: `sender.bulk.test.ts` (fixed query count for 40 people, concurrency, per-person gating) and `publish-alerts.test.ts`.

**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): publish-alerts.ts:142 hands all alerts to sendNotificationsToMany (sender.ts:322) which batches reads and inserts; sender.bulk.test.ts and publish-alerts.test.ts exist; concurrency cap landed earlier in c42a09bdb. (`721531742`, #781)

### F-147 [P3] closed - Publish reads every cell in the period, not only the changed ones

**File:** `supabase/migrations/092_absence_times.sql:966-1015` (`publish_schedule_unguarded`)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:**

- For every cell in the range it calls two non-inlinable SECURITY DEFINER lateral functions (the draft and published payloads), even when a few cells changed.
- `v_changes := v_changes || jsonb_build_array(...)` copies a growing array each time, which is O(n²).
- Unmeasured.
  **Suggested fix:** EXPLAIN on a month publish in a large org. Restrict to cells with a draft snapshot (`EXISTS`), and build changes with `jsonb_agg` or direct inserts. Check discard for the same shape.
  **Resolution:** Fixed on fix/publish-scans-drafted-cells (2026-12-03), migration 154; see the last update.
  **Update 2026-11-13 (re-check against dev):** still open (latest definition in 092). A rewrite must keep `ORDER BY c.id` (the lock order shared with discard) and the 114/116 organization advisory lock.
  **Update 2026-12-01 (measured, lowered to P3):** on the seeded database a six-week publish of Calm Haven (643 cells, 22 drafted) took 63 ms in all, and the per-cell draft payload scan 12 ms, about 19 µs a cell. A 150-person organization's month (about 4,650 cells) would spend roughly 90 ms scanning: real but small next to the alert fan-out (F-146) it waits on. Restricting the scan to drafted cells is still the fix, best folded into the next migration that redefines `publish_schedule_unguarded` rather than shipped alone.
  **Update 2026-12-03 (fixed, migration 154):** `publish_schedule_unguarded` now picks the period's cells that hold a draft first (an `EXISTS` on the draft snapshot behind `OFFSET 0`, as discard does since 143), then reads their payloads, and collects changes in a `JSONB[]` grown by `array_append` and expanded with `unnest`. `ORDER BY c.id` and the advisory lock are unchanged; discard already had the drafted-cell filter. Measured in rolled-back transactions on a synthetic month of 1,147 cells: 5 drafts went from 47-68 ms to 21-26 ms, and all 1,147 drafted from 4.0-4.3 s to 1.8-1.9 s, with the same change counts. `migration-154-publish-scans-drafted-cells.integration.test.ts` publishes the same period (new, edited, removed, undone and untouched days) with the 092 function and with 154 and requires identical change rows and snapshots.

**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 154 uses OFFSET 0 drafted-cell filter and JSONB[] array_append/unnest; the latest definition of publish_schedule_unguarded (161) retains OFFSET 0 and array_append, and 164 and 172 only wrap it. (`aa54fb9d9`, #854)

### F-148 [P2] closed - Batch cell saves query per cell

**File:** `apps/web/src/app/api/schedule/manage/route.ts:1502` (`Promise.all` over up to 50 cells), `:1037-1058`, `:805-808` (`readCellStateForAudit`), `:949+`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** Each cell makes two before-state reads, an RPC, possibly a note clear and an audit insert. That is about 150-200 round trips per 50-cell batch, which is how bulk edits, paste and Auto-build Apply save.
**Suggested fix:** One before-state read and one audit insert per batch, with bounded concurrency. A set-based RPC later.
**Resolution:** Fixed in two parts. #749 (fix/schedule bulk saves) caps a batch at 8 cells in flight (`saveCellsInTurn`) and retries a cell whose connection drops. perf/batch-cell-saves (2026-11-30) reads every cell's Before state in one paged query (`readCellStatesForAudit`) instead of two `get_schedule_cell_snapshot_payload` calls per cell, so a 50-cell save makes 1 read where it made 100; the query applies the function's own rule (the draft snapshot, else the published one, segments in position order) and the snapshot time columns are text both ways, so the activity log's Before is unchanged. Each cell keeps its own write RPC and note clear, so its saved, conflict or error outcome stands alone; a set-based write RPC was not needed once concurrency was capped. A route test checks the batch makes no per-cell before-state call and still records each Before.
**Update 2026-11-13 (re-check against dev):** partly fixed: the audit insert runs in `after()` (#286). Two reads and an RPC per cell with no concurrency cap remain; a set-based version must keep the per-cell saved, conflict and error outcomes.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): manage/route.ts defines readCellStatesForAudit (line 977) and calls it once before saveCellsInTurn (lines 1908-1909), which caps concurrency via batch-cells. (`466f9e1cb`, #754)

### F-149 [P3] closed - Smaller server data costs

**File:**

- `apps/web/src/lib/db/shifts.ts:56-58` (unused nested columns)
- `lib/db/shared.ts:229-245` (serial OFFSET paging of 500 rows)
- `get_notification_facets` in `002` (five COUNT scans)
- `lib/audit/employee-activity.ts:261-281` (an OR branch on `details->>employeeId`, unindexed, the F-92 pattern)
- `events.ts:221-234` and `schedule/publish-history/route.ts:88` (independent queries in series)
- `mobile.ts:1379-1400` (mobile People reads every employee ever)
- `return-from-away` and `expire-requests` per-row loops
  **Found:** 2026-10-30 by /audit (scope: full; lens: performance)
  **Why it matters:** Each is small today and grows with org size or history.
  **Suggested fix:**
- Trim the nested selects and use keyset paging.
- Use a single `COUNT(*) FILTER` scan.
- Add an expression index on `audit_log ((details->>'employeeId'))`.
- `Promise.all` the independent reads.
- Leave Offboarded people out of the mobile list by default.
- Use set-based cron updates.
  **Resolution:**
  **Update 2026-11-13 (re-check against dev):** (g) is partly fixed: `return-from-away` batches its away and suspension passes. Everything else is still open.
  **Update 2026-12-01 (fix/p3-small-costs):** (e) is partly fixed: the publish-history route reads the hidden-staff list alongside its history rows instead of after them. The rest is still open.
  **Update 2026-12-01 (fix/p3-small-costs-2):** (e) is fixed: `getAdminsWithPermission` in `events.ts` reads the Super Admins and the Admins together. (a), (b), (c), (d), (f) and the rest of (g) are still open.
  **Update 2026-12-08 (fix/tenant-sandbox-gaps):** closed.
  (a) `fetchShifts` reads only the snapshot and segment columns the grid uses.
  (b) Decided to leave `fetchAllRows` paging one page at a time. Asking for several pages together was tried and reverted: a supabase-js builder's `.range()` changes the builder it is called on, so any of its twenty callers that reused one builder would get every page's request overwritten and stop after the first page, silently. Keyset paging would need a cursor per caller. Reads past 500 rows are rare.
  (c) Migration 167's `get_notification_facets` reads the caller's alerts once.
  (d) 167 adds a partial index on `audit_log ((details->>'employeeId'))`, like 066's for `targetUserId`.
  (f) The mobile People read leaves the Offboarded out in the query for anyone who isn't a staff manager; managers keep them, since their Status filter counts them.
  (g) `expire-requests` marks a batch with one statement per organization and alerts only the requests it changed.
  Tests: `migration-167-smaller-data-costs.integration.test.ts`, `expire-requests/route.test.ts`, `read.test.ts`, `data-access/src/mobile.test.ts`.

**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 167 rewrites get_notification_facets and adds the partial audit_log employeeId index; fetchShifts selects only the grid's snapshot/segment columns; data-access mobile.ts has includeOffboarded=false query filter; getAdminsWithPermission merged in be557a864 (#795). Paging (b) deliberately left, documented. (`b0f463754`, #1027)

### F-150 [P2] closed - Every member's phone refetches after every schedule edit, drafts included, several times over

**File:** `apps/mobile/src/shared/hooks/useMobileRealtimeInvalidation.ts:12-36, 82-84`; `apps/mobile/src/shared/lib/mobile-realtime-invalidation.ts:76-79, 93-95`; `packages/realtime-core/src/debounced-flusher.ts:35-36`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:**

- Every signed-in user subscribes to the draft tables (cells, snapshots, segments), so a manager's draft edit or an Auto-build Apply refetches schedule, requests and dashboard on every staff phone.
- The flusher is a fixed 150ms window, not trailing, so a burst means a refetch about every 150ms.
- `onFlush` invalidates once per table, cancelling and restarting the same families about three times.
- `audit_log` events refetch bootstrap for Super Admins on almost any action.
- The cost lands on the battery and on the server.
  **Suggested fix:**
- Call `invalidateMobileRealtimeQueriesForTables` once per flush.
- Make the flusher trailing with a 1-2s max wait.
- Have non-editors key schedule refetches off `publish_history`.
- Drop `audit_log` from the mobile subscription.
  **Resolution:** Fixed on fix/mobile-realtime-trailing-flush (2026-11-28). By then three points were already gone from dev: draft cells, snapshots and notes arrive on a topic only schedule editors join (140), each flush invalidates once (`invalidateMobileRealtimeQueriesForTables` with all its tables), and `audit_log` is no longer watched. The last was the fixed 150ms window: `createDebouncedTableFlusher` takes an optional `maxWaitMs` that makes it trailing, each event pushing the flush back by the delay but never past the maximum after the burst's first event, and the app uses 150ms with 1.5s. Web keeps the fixed window. Flusher tests cover the pushed-back flush, one flush per maximum wait in a long burst, and nothing after dispose.
  **Update 2026-11-13 (re-check against dev):** one invalidation per flush with `cancelRefetch: false` is fixed. Draft tables for every user, the fixed 150ms window, no `publish_history` keying for non-editors and the `audit_log` subscription are still open. Plan with F-199.
  **Update 2026-11-13 (fix/realtime-private-broadcast):** with F-199, draft cells, snapshots and notes reach only schedule editors (the drafts topic), a bulk write arrives as one message per statement, and the mobile subscription no longer lists `audit_log`. Still open: the fixed 150ms window and keying non-editors' schedule refetches off `publish_history`, which matter far less now.

**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): useMobileRealtimeInvalidation.ts:84-85 uses debounceMs 150 with maxWaitMs 1500 and debounced-flusher.ts implements trailing maxWaitMs; ORG_FILTER_TABLES no longer lists audit_log; drafts split to a separate topic (#549). (`ca0ae7fa1`)

### F-151 [P2] closed - Mobile schedule endpoints load every publish change in the organization and scan it per entry

**File:** `packages/data-access/src/mobile.ts:917-918` (unfiltered `schedule_publish_changes` embed); `apps/web/src/features/mobile/server/data.ts:1012` (`findPublishedChangeForCell` per row), `:867`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** One person's week on `/me/schedule`, `/org/schedule` or `/shift-requests` pays for every employee's changes in every overlapping publish. That is O(rows × changes), with two Zod parses per change. F-150 makes these calls frequent.
**Suggested fix:** Filter the embed by `emp_id` (when scoped) and date, and index changes in a `Map` keyed `emp:date` before the loop.
**Resolution:** Fixed on fix/performance-quick-wins (2026-11-13): `fetchMobilePublishHistoryRows` takes `changesInRange`, which filters the embedded changes to the range's dates and, when set, one person. The schedule entries pass it with their person, the coverage inputs (which read only published dates) pass it too, and the dashboard leaves it out because its activity line counts a publish's whole set of changes. `fetchMobileScheduleEntries` builds one `emp:date` map (`indexPublishedChangesByCell`) and both per-cell lookups read it. Tests show the map returns the same change as the old scan, and that the filters apply only when asked.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): data-access mobile.ts:994-1015 has changesInRange filtering by date and employee; web mobile data.ts:854 indexPublishedChangesByCell and :1129 use the one map; callers at :1072 and :1515 pass it. (`8555142c7`, #533)

### F-152 [P2] closed - Mobile fetches the same data under several keys and refetches more than it needs

**File:**

- `apps/mobile/src/features/schedule/screens/ScheduleScreen.tsx:752`, `useMyScheduleQuery.ts:33`, `RequestsScreen.tsx:444` (`/me/schedule` under three keys)
- `usePrefetchOtherDashboardPeriod.ts:46` (re-prefetches on each refetch)
- `ScheduleScreen.tsx:826-831` (a request action refetches requests twice plus bootstrap)
- `NotificationsScreen.tsx:172-180` with `useMobileNotificationsRealtimeTick.ts:50` (the channel rejoins every render)
- `packages/mobile-api-core/src/shift-requests.ts:395-410` (one RPC per awaiting request)
  **Found:** 2026-10-30 by /audit (scope: full; lens: performance)
  **Why it matters:** Each schedule event can refetch identical data three times. The admin dashboard costs four requests instead of two. Alerts can miss events while the channel rejoins. The approver's request list is N+1.
  **Suggested fix:**
- One key family for `/me/schedule`.
- Drop `currentUpdatedAt` from the prefetch deps.
- Invalidate only `requests` after an action.
- Hold `onChange` in a ref.
- Make a batch draft-cells RPC, or load the cells when Approve opens.
  **Resolution:** Partly fixed on perf/mobile-fewer-refetches (2026-11-30). `useMobileNotificationsRealtimeTick` reads `onChange` through a ref, so a screen's per-render handler no longer leaves and rejoins the alerts channel every render, which could drop events in between; a hook test covers a new handler keeping one subscription and the latest handler being called. A request action's `["mobile", "requests"]` invalidation passes `cancelRefetch: false`, so it no longer cancels and resends the screen's own requests refresh. Already gone on `dev`: the dashboard prefetch (now `usePrefetchAdjacentDashboardWeeks`, once per week shown). Still open: `/me/schedule` under three key families, and the approver list's one draft-cells RPC per awaiting request. Not exercised on a device.
  **Update 2026-12-02 (perf/mobile-one-own-schedule-key):** fixed. Every read of `/me/schedule` (Home's You group and month grid, the Schedule tab's mine scope and calendar dots, the month pane, shift detail, the Requests availability check, and the sign-in and adjacent-week prefetches) uses one key, `mobileQueryKeys.mySchedule`, the same as `schedule(..., "mine", range)`. A schedule event now refetches each range once rather than once per family. Gone with it: `dashboardSchedule`, `shiftRequestAvailability`, the realtime `homeOwnSchedule` key, and Home's copy of its schedule into shift detail's key (they are now the same entry). A claim from Home still refreshes the person's schedule (`["mobile", "schedule", "mine"]`). Tests: `mobile-query-keys.test.ts` (one key), the prefetch, realtime and Home tests; the full mobile suite passes.

The approver list's one `shift_request_draft_cells` call per awaiting request is accepted, not moved to Approve. Installed app builds read `draftCells` from the list to warn that approving replaces a draft, and store releases are on hold, so those builds would lose that warning. The calls run in parallel on the server, one per request awaiting approval. Revisit when the app version can be read, or once installed builds update with the server.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): mobileQueryKeys.mySchedule exists (mobile-query-keys.ts:68) and the old dashboardSchedule/shiftRequestAvailability/homeOwnSchedule keys are gone; useMobileNotificationsRealtimeTick holds onChange in a ref; useShiftRequestActionFlow uses cancelRefetch false; the accepted per-request draft-cells RPC is documented. Earlier part in 1aba69ffa (#760). (`8566a48f7`, #835)

### F-153 [P3] accepted - Mobile startup and list rendering costs

**File:** `apps/mobile/src/shared/providers/AuthSessionProvider.tsx:223` and `StartupSplashGate.tsx:76-104` (session, then bootstrap, then the Home prefetch); `apps/mobile/src/shared/components/Screen.tsx:335, 349` (inline `renderItem`, and a new separator component type each render); `ScheduleScreen.tsx:680` (a one-minute clock re-renders the screen)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance)
**Why it matters:** Three round trips in a row before Home has content. Separators remount and rows re-render on each keystroke or refetch. Needs on-device profiling.
**Suggested fix:**

- Start `/me/schedule` alongside bootstrap.
- Use a stable `renderItem` and separator, and memo the rows.
- Push `now` down to the rows that show relative time.
  **Resolution:** Re-examined 2026-10-30 (second /audit pass): confirmed at the cited lines, so moved to open. It missed the token refresh before bootstrap, fonts and the theme read gating bootstrap (F-183), Home content being a further wave after the splash, and the missing persisted cache (F-181).
  **Update 2026-11-13 (re-check against dev):** partly fixed: bootstrap starts at module load (F-183) and a restored cache starts Home at once (F-181). On a cold cache `/me/schedule` still waits for bootstrap; the inline `renderItem`, separator and minute clock are still open.
  **Update 2026-12-03 (re-check against dev):** the separator costs nothing in practice: no screen passes `itemSeparator`, so the list renders none. `renderItem` stays as it is: the wrapper adds nothing to the inline functions screens already pass, and a stable one would stop rows updating on screen state. Still open, and only with on-device profiling: memoizing list rows, and the Schedule screen's one-minute clock, which a dozen places read (today's date, the hero card, day labels, the hour line). `/me/schedule` on a cold cache still waits for bootstrap, which carries the organization's time zone and the person's role that pick its range.
  **Accepted 2026-12-08 (owner's standing "fix all", decided by reasoning):** what is left has no measured cost and each change carries risk. The Schedule screen's clock renders once a minute; memoizing rows would need on-device profiling to show a gain, and a stable `renderItem` would stop rows updating on screen state. A cold-cache `/me/schedule` waits for bootstrap because the organization's time zone and the person's role pick its range, and a warm start already begins from the restored cache (F-181). Reopen with a profile that shows a dropped frame.

### F-154 [P2] closed - After sign-in, the app shell's code downloads only once the dashboard has rendered on the server

**File:** `apps/web/src/components/AppChrome.tsx:10`; `apps/web/src/components/dashboard/preloadDashboardView.ts:5`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** F-132's fix keeps `AppShellProviders` (AppShell, Header, the gates) off `/login`. After `router.replace`, `AppChrome` asks for that chunk only when the new pathname commits, which needs the `/dashboard` RSC response first. `preloadDashboardView()` runs on submit but warms only `DashboardView`. So every cold sign-in now has one extra chunk round trip and download (about the 54 KB gzip cut from `/login`) in series before the dashboard can paint.
**Suggested fix:** Also `import("@/components/AppShellProviders")` inside `preloadDashboardView()`.
**Resolution:** Fixed on fix/sign-in-cold-open-speed (2026-10-30): `preloadDashboardView()` also imports `AppShellProviders`; in the browser the shell chunk is requested 23ms after submit, beside the login POST.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): preloadDashboardView.ts:8 imports @/components/AppShellProviders alongside the dashboard view; landed in the sign-in cold-open commit (#232). (`87fa6ecee`, #232)

### F-155 [P2] closed - After a password sign-in, the splash still waits on the browser's own `getUser` round trip

**File:** `apps/web/src/components/OrgLogin.tsx:424`; `apps/web/src/features/account/client/auth.ts:162`; `apps/web/src/components/RouteGuards.tsx:94`; `apps/web/src/components/onboarding/OnboardingGate.tsx:55`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** The login route already wrote the session cookies, but the user appears in `AuthProvider` only through the `SIGNED_IN` that `setSession` emits after a browser-to-Supabase `/auth/v1/user` call, which also holds the auth lock. F-131's fast path covers hard loads, not this soft navigation, so the round trip sits on the sign-in critical path whenever it is the slowest of the parallel calls.
**Suggested fix:** Once `sessionCookieSet` is true, have `AuthProvider` read the cookie session (no network) and commit it as server-vouched, as F-131 does on a hard load; run `getUser` behind it.
**Resolution:** Fixed on fix/sign-in-cold-open-speed (2026-10-30): the login route returns the whole signed-in user, and `syncBrowserSessionInBackground` announces the route's session to `AuthProvider` before `setSession`'s round trip; a refusal still signs out. Tested in `AuthProvider.test.tsx` and `auth.session-sync.test.ts`. Not measured on production.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): OrgLogin.tsx:432 calls syncBrowserSessionInBackground(result.session, result.user), which announces the vouched session to listeners before the setSession round trip and signs out on failure (auth.ts:191-216). (`87fa6ecee`, #232)

### F-156 [P2] closed - A cold hard load of the dashboard takes three API waves; only sign-in is primed

**File:** `apps/web/src/app/(app)/dashboard/DashboardPageContent.tsx:64, 119`; `apps/web/src/components/AppShell.tsx:60`; `apps/web/src/components/SignInPrefetch.tsx:119-126`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** Wave 1 is permissions, bootstrap and org context. Wave 2 is the employee roster, which waits for `perms.orgId` though `org_id` is in the session token, and `DashboardContent` mounts only once permissions load. Wave 3 is the dashboard data, because `DashboardView` mounts only after the roster, though `primeDashboardQueries` needs only bootstrap and permissions. `SignInPrefetch` primes all of this only while a sign-in handoff is pending, so a reopened tab or bookmark pays one avoidable API round trip (function time included) on every cold open. A Super Admin's header adds billing, then employees.
**Suggested fix:** Run the sign-in priming on hard loads too, from the server-vouched session, and start the roster from the token's `org_id`.
**Resolution:** Fixed on fix/sign-in-cold-open-speed (2026-10-30): `SignInPrefetch` primes once on a hard load from the vouched session, the roster with the dashboard only. In the browser a cold `/dashboard` now asks in two waves: permissions, bootstrap, org context, terms, billing and the roster together, then the dashboard's data when bootstrap answers.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): SignInPrefetch.tsx mounted in the (app) layout has usePrimeHardLoad that primes bootstrap, access and dashboard queries once from the server-vouched session. (`87fa6ecee`, #232)

### F-157 [P2] closed - The platform billing policy is still read Redis then database, after the org reads, on every page load and API call

**File:** `apps/web/src/lib/billing-policy.ts:82-95` (`getPlatformBillingPolicy`, 10s memo then `cacheThrough`); `apps/web/src/proxy.ts:701-728`; `apps/web/src/app/api/shared/permissions.ts:457-477, 535, 545`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** F-129 dropped Redis for org visibility and access, but the billing-policy leg in the same `Promise.all` still does an edge-to-Upstash GET and, on a miss, a PostgREST query, one after the other, so after a minute idle it can still be the slowest leg of `mw_org_access`. In `requireOrgPermissions` it is worse: revocation (Redis), then three database reads in parallel, then the policy (Redis, then database), then "setup complete" (Redis), four serial waves before the handler starts, though the last two need only `orgId`. The proxy's missing-claims fallback (`proxy.ts:436-470`) also still uses `cacheThrough`.
**Suggested fix:** Read the policy straight from the database with a 5-minute memo (it changes rarely), or return it with the org row in one RPC. In `requireOrgPermissions`, start the policy and setup reads inside the same `Promise.all` as the database wave and ignore the setup result for Gridmasters.
**Resolution:** Fixed on fix/sign-in-cold-open-speed (2026-10-30): the platform policy is read from the database with a one-minute memo and one read in flight (no Redis), and `requireOrgPermissions` starts the policy and setup reads with its database wave. The proxy's missing-claims fallback still uses `cacheThrough`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): billing-policy.ts getPlatformBillingPolicy uses a 60s memo (MEMO_MS) with a single in-flight read from the database and no Redis; later changes (#991) kept that shape. (`87fa6ecee`, #232)

### F-158 [P2] closed - Route handlers and the app layout verify tokens against the remote key set

**File:** `apps/web/src/lib/auth/verify-token.ts:164-170` (`verifyAccessToken` uses `getSupabaseJwks`, a `createRemoteJWKSet`); callers include `apps/web/src/app/(app)/layout.tsx:56-71` and every `/api` route
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** F-129's build-shipped keys (`getProxyJwks`) went into the proxy only. Each fresh function instance fetches the JWKS from Supabase Auth before its first verify, and each route can be its own function, so cold API calls and the layout's first byte pay that round trip. Size from pdx1 is unmeasured (about 735ms from the edge on 2026-09-26). The layout also awaits `layout_client_flags` after its `Promise.all` (`:93-95`) instead of inside it.
**Suggested fix:** Verify with `getProxyJwks()` in `verifyAccessToken` (same remote fallback on an unknown `kid`), and move the flags read into the layout's `Promise.all`. Confirm the production build actually carries `SUPABASE_JWKS`: `next.config.ts:179-193` falls back to remote silently when the build's fetch fails.
**Resolution:** Fixed on fix/sign-in-cold-open-speed (2026-10-30): `verifyAccessToken` uses the build-shipped keys (`getProxyJwks`), the runbook says to redeploy after revoking a key since routes now trust shipped keys too, the layout reads client flags alongside the session, and the build log says when keys could not be shipped (a failed build would break CI builds without Supabase).
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): verify-token.ts verifyAccessToken uses getProxyJwks (build-shipped keys) rather than the remote key set. (`87fa6ecee`, #232)

### F-159 [P3] open - After about an hour idle, the proxy refreshes the token before it starts the org reads

**File:** `apps/web/src/proxy.ts:351` (`getSession`), then `:701`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** A token near expiry is refreshed (a Supabase Auth round trip plus the access-token hook) before any org read starts, so the first page after idle pays both in series. F-129's "nothing left to overlap" considered only verification. Size unmeasured.
**Suggested fix:** Start the org and policy reads from `decodeJwt` of the cookie token alongside `getSession()`, and use them only if the verified `sub` and `org_id` match.
**Resolution:**
**Measured 2026-12-18, now open:** the serial order is confirmed in code: `proxy.ts:371` awaits `supabase.auth.getSession()` (which refreshes a token within 90 s of expiry) before the org reads start at `:728`. On a warm token it costs 0.2 ms locally (`mw_session`, `PERF_TIMING=1`). A refresh adds one Supabase Auth round trip plus the access-token hook in series; a production Auth round trip measured 50 to 140 ms from California. That is the first page after an idle hour, once per user, so it stays P3.

### F-160 [P3] closed - A two-factor sign-in makes two or three redundant `getUser` round trips

**File:** `apps/web/src/components/MFAVerify.tsx:104-108`; `apps/web/src/components/AuthProvider.tsx:197-202`; `apps/web/src/components/OrgLogin.tsx:433-450`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** After the code, `challengeAndVerify` has saved the session and emitted `MFA_CHALLENGE_VERIFIED`, but `AuthProvider` doesn't trust that event and calls `getUser` under the auth lock; `MFAVerify` then calls `setBrowserSession`, a second `getUser` queued behind it; `proceed()` waits on both. Before the form shows, the browser waits on `setSession`'s `getUser`, then `listFactors` calls `getUser` again.
**Suggested fix:** Trust `MFA_CHALLENGE_VERIFIED` (its response carries the user), drop the extra `setBrowserSession` once E2E confirms the aal2 cookie, and return `factorId` from the login route.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** still open. Don't drop `setBrowserSession`: it prevents a 403 race on the aal2 cookie. Replace it with a write that skips the round trip.
**Update 2026-12-08 (fix/two-factor-round-trips):** closed. `AuthProvider` trusts `MFA_CHALLENGE_VERIFIED`, whose session carries the user verify returned, so it no longer calls `getUser` under the auth lock that the session write queues behind. The code form takes the authenticator from the user the login route already returns (`verifiedTotpFactorId`), so `listFactors` and its `getUser` don't run before it shows. Two calls stay on purpose: the session write after the code (it closes the measured aal2 cookie race of 8e65647a6) and the `setSession` before the form, which the browser's challenge needs. Tests: `auth-event-user.test.ts`, `totp-factor.test.ts`, `MFAVerify.test.tsx`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): verifiedTotpFactorId is used by OrgLogin and GridmasterLogin with lib/totp-factor.ts; tests totp-factor.test.ts exist; the two intentional remaining calls are documented in the ledger. (`f377693f1`, #1014)

### F-161 [P3] invalid - `SignInPrefetch` pulls dashboard, roster and billing modules into the `/login` bundle

**File:** `apps/web/src/components/SignInPrefetch.tsx:9-16`, imported by `apps/web/src/app/(app)/layout.tsx` and `OrgLogin.tsx:12`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** It statically imports `dashboardQueries` (shift requests, shift-change formatting, schedule view), `useOrganizationData`, `useEmployees` (realtime-core, step-up) and the gridmaster and billing clients, all of which run only after a submit. Not in F-140; size unmeasured.
**Suggested fix:** Move the priming into a module loaded with `import()` on submit.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** still open. Narrow the fix: since F-156 the same component primes hard loads from the layout, so lazy-load it only on `/login` and the submit path.
**Measured 2026-12-18, invalid:** an A/B production build. `/login` loads 30 chunks, 1,685,902 bytes raw and 513,570 gzipped; with `SignInPrefetch` stubbed out (no imports) it loads 1,657,619 raw and 505,530 gzipped. The component and everything it imports add 28 KB raw, 8 KB gzipped, 1.6% of the page. Since F-156 the `(app)` layout, which also wraps `/login`, imports it for every signed-in page, so lazy-loading it on `/login` would only move those 8 KB to the page right after sign-in. The cost the finding expected isn't there.

### F-162 [P3] closed - The background `getUser` on a hard load holds the auth lock that browser queries wait on

**File:** `apps/web/src/components/AuthProvider.tsx:138`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** auth-js keeps its lock across the `getUser` network call, and every browser-direct query (schedule cells and notes in `lib/db/shifts.ts`, realtime `setAuth`) calls `getSession`, which queues behind it. Probably hidden behind the bootstrap wave; unmeasured.
**Suggested fix:** Call `getUser(session.access_token)`, which skips the lock.
**Resolution:** Fixed on fix/p3-quick-wins (2026-11-13) in `lib/browser-auth.ts`, since `AuthProvider.tsx` calls it: `getVerifiedBrowserUser` reads the session (or takes the token it is handed) and calls `getUser(accessToken)`, which asks the auth server without taking the lock, and `getVerifiedBrowserAuth` passes the token it already read. No session now answers no user without a request. `browser-auth.test.ts` checks the token is passed and fails on the old code; not measured in a browser.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): lib/browser-auth.ts:192 calls supabase.auth.getUser(accessToken) with an explicit token (no auth lock) and AuthProvider uses getVerifiedBrowserAuthUser; comment at :201 explains the lock. (`1e820d709`, #534)

### F-163 [P2] closed - One realtime event is invalidated once per table and re-broadcast to tabs that already received it

**File:** `apps/web/src/hooks/useOrgRealtimeInvalidation.ts:184-190` (`invalidateOrgRealtimeQueries`), `:226-229` (`onFlush`); `apps/web/src/lib/cache-broadcast.ts:39-43`; `packages/realtime-core/src/debounced-flusher.ts`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** A cell save touches `schedule_cells`, `schedule_cell_snapshots` and `schedule_cell_segments`, which map to the same keys, so each key is invalidated three times per flush with the default `cancelRefetch`, restarting fetches whose requests still go out. Every invalidation is also broadcast to other tabs, which got the same event on their own channel and invalidate again, so load grows with the square of open tabs. The 150ms fixed-window flusher fires about seven times a second through a paste or Auto-build Apply. `permissionsRealtime.ts:63-66` already uses `cancelRefetch: false`. The web side of F-150.
**Suggested fix:** Collect the union of keys per flush and invalidate each once with `{ cancelRefetch: false }`; don't re-broadcast keys that came from realtime; make the flusher trailing with a 1-2s max wait.
**Resolution:** Fixed on perf/realtime-no-rebroadcast (2026-11-30). The union of a flush's keys was already invalidated once each with `cancelRefetch: false`, and F-199 made one statement one message. What remained: `invalidateOrgRealtimeQueries` also re-broadcast every key to other tabs, which hold their own subscription (mounted by `AppShell` on every organization page) and invalidate on the same change, so each tab refetched twice. It no longer broadcasts; mutations still do, since a tab's own write is what other tabs have not heard. A test checks a flush invalidates each key once and broadcasts nothing. The fixed 150ms window was left: with one message per statement it is not the cost it was. The billing, account and Gridmaster realtime hooks re-broadcast the same way and were left, since their subscriptions are not mounted in every tab. Not measured across two tabs in a browser.
**Update 2026-11-13 (fix/report-refresh-published-only):** the web org channel now invalidates the union of a flush's keys once each with `cancelRefetch: false` (`getOrgRealtimeFlushKeys`). Still open: the re-broadcast to other tabs and the fixed 150ms window, which move with F-199.
**Update 2026-11-13 (fix/realtime-private-broadcast):** each statement now sends one message, so a paste or Auto-build Apply arrives as a handful of messages rather than one per row, and the flush invalidates each key once. Still open: the cross-tab re-broadcast.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): invalidateOrgRealtimeQueries (useOrgRealtimeInvalidation.ts:219-228) invalidates each key once with cancelRefetch false and no longer broadcasts to other tabs; test in org-realtime-invalidation.test.ts. (`6e713a28d`, #758)

### F-164 [P2] closed - Draft edits regenerate the published-only operations report

**File:** `apps/web/src/hooks/useOrgRealtimeInvalidation.ts:138-145`; `apps/web/src/app/(app)/reports/ReportsPageContent.tsx:479-497`; `apps/web/src/features/reports/server/operations.ts:477, 942`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** `reports.operationsAll` is invalidated on every change to the three cell tables, though the report reads published data only. A manager with a long-range report open has it re-aggregated on the server on every peer's draft save, multiplied by F-163.
**Suggested fix:** Drop `reports.operationsAll` from the cell-table cases; keep it for `publish_history`, `employees` and `recurring_shifts`.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** the suggested fix would regress item 53: a past-day correction writes published cells with no `publish_history` row, so the cell tables are the report's only signal. Invalidate `reports.operationsAll` on correction events (or published-snapshot changes) instead, together with F-163.
**Resolution:** Fixed on fix/report-refresh-published-only (2026-11-13), on published-snapshot changes as the re-check said: the cell tables no longer invalidate `reports.operationsAll`, and `changesPublishedSchedule` adds it to the flush when a `schedule_cell_snapshots` event carries `snapshot_kind = published` (every publish, approval and correction upserts that row) or is a DELETE, whose payload holds only the id. Tested in `org-realtime-invalidation.test.ts`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): changesPublishedSchedule (useOrgRealtimeInvalidation.ts:194-209) adds reports.operationsAll only for published snapshot changes or deletes, and the flush calls it at :305; test file org-realtime-invalidation.test.ts. (`6c9cb78cb`, #544)

### F-165 [P2] closed - The header loads the organization's whole roster on every page for one boolean

**File:** `apps/web/src/components/AppShell.tsx:60-63`; `apps/web/src/hooks/useEmployees.ts:130-135`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** `useEmployees` fetches every employee, archived included, only for `employees.length > 0` in the setup lock. It mounts on every app route, staff included, and keeps `employees.all` observed everywhere, so every employee, department, certification or role change refetches the full roster in every tab. It is also wave 2 of F-156.
**Suggested fix:** Use `useEmployeeCount` (already keyed under `org.employeeCount`), or enable the roster only while onboarding is incomplete.
**Resolution:** Fixed on fix/sign-in-cold-open-speed (2026-10-30): the header reads the bootstrap's `activeEmployeeCount`, as `SetupGuard` does; in the browser `/alerts` loads no roster.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): AppShell.tsx reads activeEmployeeCount from the bootstrap (line 79, used at 87) and no longer calls useEmployees. (`87fa6ecee`, #232)

### F-166 [P3] closed - Opening Schedule refetches the directory in every other tab in the organization

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:1656, 6518, 8975` (`updateScheduleLastViewed`); `apps/web/src/hooks/useOrgRealtimeInvalidation.ts:134-135`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** Writing `organization_memberships.schedule_last_viewed_at` makes the org channel invalidate `org.users` and `org.directory` everywhere that can see the row. `permissionsRealtime.ts:110-113` already ignores that column; the org channel doesn't.
**Suggested fix:** Ignore membership updates that change only `schedule_last_viewed_at`, as the permissions path does.
**Resolution:** Fixed on fix/p3-quick-wins (2026-11-13): `subscribeOrgScopedRealtime` takes a `skipEvent`, and the org channel uses it to absorb a membership UPDATE whose new row matches the cached directory entry in every field the directory takes from the membership (role, permissions, management departments and their admin subset, phone, not archived). Since the stamp also moves `updated_at`, the cached `membershipUpdatedAt` moves forward in place, so the next role or permission edit still passes its conflict check. Anything it can't compare refetches as before: no cached directory, a person whose account the viewer can't see (a regular member's directory has no `userId`), or a timestamp without an offset. Tested in `useOrgRealtimeInvalidation.test.ts` and `org-scoped-subscription.test.ts`; not run against live Realtime, so the payload's timestamp format is assumed to carry an offset (one without refetches).
**Update 2026-11-13 (re-check against dev):** still open. The org channel has no old values to compare, so compare the new row with the cached one, as the permissions path does.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): useOrgRealtimeInvalidation.ts:304 passes skipEvent to subscribeOrgScopedRealtime to absorb membership updates matching the cached directory entry, with the cached updated_at moved forward in place. (`1e820d709`, #534)

### F-167 [P2] closed - Bulk alert actions cause a request storm on the Alerts page

**File:** `apps/web/src/hooks/useNotificationsRealtime.ts:47-57, 103-112`; `apps/web/src/app/(app)/alerts/AlertsInboxPage.tsx:322-335, 394-409`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** Mark all read or a bulk archive updates N rows, so N realtime events arrive with no debounce. Per event the bell and the inbox each invalidate `notifications.all`, the inbox re-runs `refreshFacets()` per cached query, and `realtimeTick` re-runs the full search (the response is dropped, the request is not). Fifty events become roughly 50 searches and a few hundred count and facet requests.
**Suggested fix:** Debounce the shared listener fan-out (about 300ms, trailing), invalidate once per subscription, and debounce `refreshFacets`.
**Resolution:** Fixed on perf/alerts-facets-once (2026-11-30). The storm's cause went with F-199 (a bulk action is one realtime message). The rest: the Alerts page's cache listener used to fetch the chip counts once per cached notifications query an invalidation reached; it now waits 300ms after the last such invalidation and fetches once. A bulk action still refreshes the counts directly as well, since the same tab's write may not come back over realtime. Checked in the browser: marking three alerts unread made one direct and one debounced facet request, where each cached query had added its own; the three were marked read again afterwards.
**Update 2026-11-13 (fix/realtime-private-broadcast):** Mark all read or a bulk archive is one statement, so it now arrives as one message rather than one per alert, which removes the storm's cause. The facet refresh per cached query is unchanged.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): The 300ms debounced facet refresh landed in #757, and #920 (Alerts page redesign) later removed it along with the chip counts and bulk actions, so the page no longer fetches facets per cached query; the realtime storm cause was already removed by one message per statement (#549). (`fbe13b036`, #757)

### F-168 [P3] closed - The staff page fetches the same month twice and keeps the person outside the query cache

**File:** `apps/web/src/components/staff-detail/StaffDetailPage.tsx:285-349` (employee and recurring shifts in `useState`), `:911-933` and `:1526-1539`; `PersonMonthCalendar.tsx:101-106`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** The Schedule tab loads the period's shifts and the month grid loads the padded month under its own key, the same data twice by default. The person and their recurring shifts sit in `useState`, so previous and next, and Back, repeat F-139's two-step waterfall each time, ignore the roster the People list just loaded, and get no realtime refresh.
**Suggested fix:** Serve the grid month from the period's data when it falls inside it; move the person into `useQuery` with `placeholderData` from `employees.all`.
**Resolution:** Partly fixed on fix/staff-page-one-month-fetch (2026-12-01): the Schedule tab loads the period across the whole weeks its month calendar shows (`periodGridRange`), and the calendar reads that load instead of fetching the same days again under its own key; every count still reads only the period's days. `StaffDetailPage.test.tsx` asserts one load. Still open: the person and their recurring shifts in `useState`.
**Update 2026-12-02 (perf/staff-page-person-query):** fixed. The person and their recurring shifts load through `useQuery`, keyed under `employees` and `recurringShifts`, so stepping back to someone already seen shows them at once from the cache, and realtime invalidation of the organization's staff refreshes the open page. Edits write into the cached person (`setQueryData`), and the editor already keeps a draft when a newer version of the same person arrives. A missing person says so without a retry; an access refusal still returns to People; your own record still goes to /profile without rendering. Not taken: seeding the page from the roster list, whose rows lack fields the editor reads and would share the full record's version. Checked in the browser: Next to Thomas, then Previous back to Margaret, showed her page 107 ms after the click with no loading state. Tests in `StaffDetailPage.test.tsx`.
**Update 2026-11-13 (re-check against dev):** still open. The month grid pads past the period, so widen the period query to the padded grid rather than serving the grid from the period.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Schedule tab loads via periodGridRange (6a24366b7, #788) and StaffDetailPage.tsx:241-274 now holds person and recurring shifts in useQuery, no useState; StaffDetailPage.test.tsx exists (not run: packages unbuilt in this worktree). (`d7d4dbfea`, #827)

### F-169 [P2] open - Every in-app navigation waits on the proxy and a function render, Back included

**File:** `apps/web/src/app/(app)/layout.tsx:47` (`force-dynamic`); `apps/web/next.config.ts:64-76` (no `experimental.staleTimes`); `apps/web/src/proxy.ts:824-826` (matcher includes RSC requests)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** The page segments are client wrappers with no server data, yet each click, including Back to a visited page, goes edge proxy (verify, org memo, database) then a pdx1 render before the page swaps, with a bare `ProgressBar` meanwhile. Related to F-133 (hard loads); this is soft navigation. Latency unmeasured.
**Suggested fix:** Set `experimental.staleTimes: { dynamic: 30 }` so visited segments are reused from the router cache; measure a click before and after.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** still open. With `staleTimes`, a revisited route skips the proxy's lock and suspension redirects for up to 30 seconds (APIs still refuse), so confirm an organization switch and impersonation clear the router cache.
**Measured 2026-12-18, now open:** a local production build driven by Playwright confirms every soft navigation, Back to a visited page included, fetches a fresh RSC payload: `next.config.ts` still sets no `experimental.staleTimes`, and the `(app)` layout is `force-dynamic`. The server work is small (proxy 0.6 to 4 ms, RSC first byte 5 to 8 ms locally), so in production each click costs a round trip to the `pdx1` function: 0.12 to 0.24 s warm, 1.6 s cold (see F-133). `staleTimes` remains the fix, but it needs proof that an organization switch, impersonation and a lock clear the router cache, so it is not a cheap change and stays open.

### F-170 [P3] fixed - Schedule's presence and drafts channels rejoin on any organization row change

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:2489-2498, 2586-2593`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** The effects depend on the whole `org` object, which is new after any `organizations` change (a settings save, a billing sync). Presence flickers and `draft_changed` messages sent during the rejoin are lost, since a refetch follows only an error. Also a 30s `now` tick in `useShiftRequests.ts:226` re-renders the whole Schedule page whenever a same-day request exists, on top of F-136's tick.
**Suggested fix:** Depend on `org?.id`; keep the request tick inside the components that show relative time.
**Resolution:**
**Fixed 2026-12-18:** confirmed in code: both Schedule channel effects listed the whole `org` object as a dependency (`SchedulePageClient.tsx`), and the 30-second tick set new state each time. Fixed on fix/schedule-channel-rejoin (#1257): both effects key on `org.id`, and the tick keeps the previous `now` unless a request drops out of the active set. `useShiftRequests.test.tsx` counts renders and fails on the old hook (5 against 4).

### F-171 [P2] closed - Publish and discard read every cell in the period, snapshots and segments included, to count three numbers, and stop silently at 1,000 rows

**File:** `apps/web/src/lib/server/schedule-draft-safety.ts:9-60`; called from `apps/web/src/app/api/shifts/publish/route.ts:88, 97` and `shifts/discard/route.ts:84`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** The read is unpaged, so past PostgREST's `max_rows = 1000` (`supabase/config.toml:18`) the summary written to the audit log undercounts. The notes query loads published notes too. Discard with `scope: "all"` makes the dates optional (`discard/route.ts:26-27`), so it reads the organization's whole cell history. Publish's two pre-reads run one after the other, then the RPC scans the same range again (F-147).
**Suggested fix:** For publish, count `schedule_publish_changes` by kind for the returned history id after the RPC. For discard, join only cells with a draft snapshot and require dates. Run the two reads with `Promise.all`.
**Resolution:** Fixed on fix/draft-summary-pages (2026-11-28). `fetchScheduleDraftBreakdown` reads only cells that hold a draft (an inner `drafts` embed filtered to `snapshot_kind = draft`, beside the full `snapshots` the classification needs; checked against local PostgREST: 22 cells, the SQL count) and only draft notes, pages both through `fetchAllRows` so a summary past 1,000 rows no longer undercounts, and runs them in parallel. A discard with `scope: "all"` and no dates now reads the drafts only, not the organization's history. Publish still reads before its RPC rather than counting `schedule_publish_changes` after it; the RPC's own rescan stays with F-147. `schedule-draft-safety.breakdown.test.ts` covers 1,200 rows across pages and the draft-only filters.
**Update 2026-11-13 (re-check against dev):** still open; the notes pre-read is paged now, the cells read isn't. Counting `schedule_publish_changes` after the RPC must leave out note rows and apply the banner's added-beside-published rule.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): schedule-draft-safety.ts:23-57 reads only cells with a draft via an inner drafts embed filtered to snapshot_kind=draft, ordered by id and paged through fetchAllRows in parallel with notes; breakdown test file exists. (`94345e478`)

### F-172 [P2] closed - The shift-request list has no limit, no paging and no index for its sort or date filter

**File:** `apps/web/src/app/api/schedule/requests/route.ts:303-378`; indexes in `supabase/migrations/001_schema.sql:1460-1466`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** `select('*')` with two employee embeds, ordered by `created_at`, no limit. The History tab (`ShiftRequestBoard.tsx:195`) and the staff page (`StaffDetailPage.tsx:962`) fetch the whole history, which grows with every request ever made and stops silently at 1,000 rows. The date filter ORs `requester_shift_date` and `target_shift_date`, neither indexed, and nothing indexes `(org_id, created_at)`.
**Suggested fix:** Keyset paging with a limit, narrower columns, and an index on `shift_requests (org_id, created_at DESC)`.
**Resolution:** Fixed on fix/shift-request-list-bounds (2026-11-30). The finding was partly overtaken: the History tab already fetches only a shift-date window (recent days by default), and the staff page's per-person list stays whole on purpose, since it marks waiting requests and points to other months, and the per-person indexes already cover it. What remained is fixed: `fetchShiftRequests` reads through `fetchAllRows` in 500-row pages ordered by `created_at` then `id`, so a list longer than PostgREST's row cap is no longer cut short without a word, and migration 147 indexes `(org_id, created_at DESC, id DESC)`, `(org_id, requester_shift_date)` and `(org_id, target_shift_date)`, which the planner uses for the sort. A route test pages 1,002 rows through three pages. Narrower columns were left: the response maps the full row, and the embeds already name only first and last names.
**Update 2026-11-13 (re-check against dev):** still open. Staff are now scoped on the server; paging must keep that scope and the open-pickup pool.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): requests/route.ts:462-505 reads through fetchAllRows ordered by created_at then id; migration 147 creates the three indexes; route.test.ts:211 pages 1002 rows. (`d91029ee8`, #747)

### F-174 [P2] closed - Leaving the grid locks the person's whole schedule history

**File:** `supabase/migrations/100_away_absence.sql:170-212` (`clear_schedule_for_departed_employee`)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** The loop selects every cell for the person with no lower date bound and `FOR UPDATE`, one row per day of tenure per status change, multiplied by bulk changes of up to 100 people. Past days need work only when they hold a draft. The in-progress fix (migration 113) copies this body and adds publish work to the same loop.
**Suggested fix:** Add `AND (c.date >= v_today OR EXISTS (a draft snapshot))` before `FOR UPDATE`; fold it into 113 while that migration is unreleased.
**Resolution:** Fixed on fix/leaving-grid-publishes-removals (2026-11-02): migration 114 adds the lower bound before `FOR UPDATE`, so a past day is locked only when it holds a draft or has nothing published; the integration test checks a past draft is still cleared and a past published day kept.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Latest definition of clear_schedule_for_departed_employee (migration 160) still bounds the locked cells to c.date >= v_today or a day holding a draft before FOR UPDATE OF c; fix landed via migration 114 in #284. (`798f1c835`, #284)

### F-175 [P3] closed - Bulk status changes run one person at a time with no time limit

**File:** `apps/web/src/app/api/employees/status/bulk/route.ts:132`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** Up to 100 people go through `applyStatusChange` in sequence, each several round trips plus F-174's trigger and the away-absence fill. No route sets `maxDuration`.
**Suggested fix:** Bounded concurrency (keep Super Admin offboards serial for the last-Super-Admin check) and a `maxDuration`.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** still open, with less to gain: Offboard and Away with no return take the organization publish lock (114/116), so they run one at a time anyway. Cap concurrency for the rest and add `maxDuration`.
**Update 2026-12-02 (re-check against dev):** `maxDuration = 60` landed in #534. Still open: the people still run one at a time.
**Update 2026-12-03 (perf/p3-small-costs-3):** fixed. The bulk route runs Mark active, Restore, Reinstate and Mark away five people at a time (`createConcurrencyLimit`, moved to `lib/concurrency-limit.ts`), and keeps Offboard and Suspend one after another so the only-Super-Admin guard sees each earlier change. Results come back in the order sent. Mark away with no return date still waits on the organization's publish lock in the database. Tests: the route's tests, including suspending every Super Admin one after another, and `concurrency-limit.test.ts`.
**Update 2026-11-13 (fix/p3-quick-wins):** the route sets `maxDuration = 60`, the Hobby plan's ceiling without fluid compute, matching the cron routes. Still open: bounded concurrency for the actions that don't take the publish lock.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): bulk/route.ts has maxDuration=60 (#534) and runs createConcurrencyLimit with 1 for remove/suspend and a higher limit otherwise (lines 36-172). (`332013f91`, #837)

### F-176 [P2] closed - The hidden-people filter scans every profile on the platform, unindexed, before most schedule and people reads

**File:** `packages/data-access/src/internal-people.ts:17-23`, then `:37-50`; for example `apps/web/src/app/api/schedule/manage/route.ts:1134`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** `profiles where is_internal = true` has no index, so it reads every user across every organization, serially before `fetchHiddenEmployeeIds`, on about 40 call sites. It grows with the platform, not the organization.
**Suggested fix:** A partial index on `profiles (id) WHERE is_internal`, plus a 30s in-process memo, since the list is platform-wide.
**Resolution:** Fixed (2026-11-13): the 30-second memo shipped with F-185, and migration 138 on fix/performance-quick-wins adds the partial index `idx_profiles_internal` on `profiles (id) WHERE is_internal`, so the internal-accounts lookup no longer scans every profile. Checked in a rolled-back transaction on the local stack: the lookup used an Index Only Scan.
**Update 2026-11-13 (re-check against dev):** half fixed: the 30-second memo shipped with F-185. The partial index on `profiles (id) WHERE is_internal` is still missing.
**Update 2026-11-13 (fix/performance-quick-wins):** the index is written as `138_internal_profiles_index.sql` (`CREATE INDEX IF NOT EXISTS idx_profiles_internal ON public.profiles (id) WHERE is_internal`), and in a rolled-back transaction the lookup used it (Index Only Scan). It isn't committed yet: migration 137 is on another branch, and the migration and documentation checks refuse a gap in the numbering. Commit it once 137 is on `dev`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 138 creates idx_profiles_internal and internal-people.ts keeps a 30s memo (INTERNAL_IDS_MEMO_MS). (`8555142c7`, #533)

### F-178 [P3] closed - Gridmaster oversight reads whole platform tables with unordered offset paging

**File:** `apps/web/src/app/api/gridmaster/_lib/oversight.ts:220-301, 782-799`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** Memberships, employees, invitations, every shift request and every session are read on each load, memoized per isolate. `selectAllPages` pages by offset with no ORDER BY, so rows can be skipped or repeated. The 30-day `schedule_cells` read is unpaged (stops at 1,000) with no `created_at` index.
**Suggested fix:** Aggregate in SQL views or RPCs; if paging stays, order by id.
**Resolution:** Partly fixed on fix/oversight-ordered-paging (2026-12-01): every paged oversight read orders by `id`, so offset pages can no longer skip or repeat rows, pages are 500 rows so a lower production `max_rows` can't end paging early, and the 30-day `schedule_cells` read pages too instead of stopping at the first 1,000. `oversight.test.ts` covers the ordering and the cell count past one page. Still open: reading whole platform tables on each load; aggregating in SQL views or RPCs remains. Fixed 2026-12-08 (fix/tenant-and-data-costs): shift requests, invitations and profile change requests, the oversight tables that grow with history, are now filtered in the query to the rows still waiting, which are the only ones the summaries count. The remaining whole-table reads (memberships, people, sessions, device tokens, setup tables) are sized by the platform's current people and setup rather than its history, and stay behind the shared per-isolate load; aggregating them in SQL would rebuild four summaries for an internal page without a measured need.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): oversight.ts:790-806 pages 500 rows ordered by id; request, invitation and profile-change reads are filtered to waiting rows (lines 259-326, #1027 b0f463754); remaining whole-table reads are the documented accepted ones. (`f7d665d84`, #786)

### F-179 [P3] closed - Realtime publishes 29 tables, most with `REPLICA IDENTITY FULL`

**File:** `supabase/migrations/001_schema.sql:1604-1632`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** Includes `audit_log`, `user_sessions`, `notifications`, `profiles` and every schedule table. Each update or delete writes the full old row to the WAL, and Realtime re-checks access per subscriber, compounding F-141, F-150 and F-163. Also, the web org channel registers 24 bindings per tab and each tab opens three more per-user channels (`perms:m`, `perms:e`, `account-freshness`) that could be one.
**Suggested fix:** Remove tables no client subscribes to from the publication, use default replica identity where old values aren't read, and merge the per-user channels.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** still open. Do it with F-199 so the publication is reworked once.
**Resolution:** Fixed on fix/realtime-private-broadcast (2026-11-13) with F-199: migration 141 takes every table out of the publication and sets each `REPLICA IDENTITY FULL` table back to its primary key, and the per-user channels share one `user:<id>` topic.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 141 drops every table from supabase_realtime and resets REPLICA IDENTITY; no later migration re-adds tables to the publication (only 001 has ADD TABLE). (`52397d734`, #549)

### F-180 [P3] closed - Smaller schedule read costs

**File:** `apps/web/src/app/api/schedule/manage/route.ts:1140-1176`; `apps/web/src/lib/server/schedule-context.ts:20-37`; `CacheKey.employees` in `apps/web/src/lib/cache.ts`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:**

- `fetchShifts` loads draft snapshots for viewers who can't edit, then redacts them.
- `fetchAssignmentContext` makes three uncached queries on every schedule read and echoed save, though cached versions exist in `lib/db/config.ts`.
- `CacheKey.employees` is invalidated in about 15 places and read nowhere.

**Suggested fix:** Skip the draft embed when `!canEditShifts`, use the cached config reads, and delete the unused key's invalidations.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** still open. Change (2): the cached reads in `lib/db/config.ts` skip archived rows and use the user client, while the server needs archived rows (117); use an in-process memo instead.
**Update 2026-12-01 (fix/p3-small-costs):** (3) is fixed: `CacheKey.employees` is gone with its invalidations, and the return-from-away cron no longer spends a Redis round trip per pass deleting it. (1) and (2) are still open.
**Update 2026-12-01 (fix/schedule-viewer-skips-drafts):** (1) is fixed: for a viewer who can't edit shifts, `fetchShifts` filters the embedded snapshots to the published one (`snapshots.snapshot_kind = published`), so drafts are never read; the cells still come back, and the redaction stays as a second guard. Checked against local PostgREST: the filter empties the embed without dropping the cell. (2) is still open.
**Update 2026-12-02 (perf/assignment-context-memo):** (2) fixed without a memo. A memo across requests would serve another instance's stale shifts and jobs for a while after an admin adds one, and a save naming the new one could then fail, so each request still reads the organization's assignments fresh. What it no longer does is read them more than once: the recurring fill reads the ids and labels from one read (`fetchAssignmentIdAndLabelMaps`) instead of two, and a Gridmaster's person activity builds its labels, segment maps and shift-change names from one assignment read and one absence-type read (`assignmentLabelMapFrom`, `segmentResolutionMapsFrom`, `shiftChangeResolversFrom`) instead of three and two. Tests: `shared/schedule.test.ts`, the manage route's tests and `person-activity.test.ts`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): All three parts landed: CacheKey dropped (ca0a37ad4 #789), viewer read skips draft snapshots (1d6ff5b67 #794), assignment context read once (e56e719d4 #826). (`e56e719d4`, #826)

### F-181 [P2] closed - The mobile app keeps no data between launches, so every cold open waits on a token refresh and bootstrap before anything shows

**File:** `apps/mobile/src/shared/lib/query-client.ts:33-44` (no persister; none in `apps/mobile/package.json`); `apps/mobile/src/shared/components/StartupSplashGate.tsx:57-106`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** With `jwt_expiry = 3600`, most cold opens start with an expired token. The splash holds through the refresh (GoTrue plus the access-token hook, then a SecureStore write of the over-2KB session), then `GET /bootstrap`, and only then starts the Home queries, so Home shows a skeleton for a further round trip. Nothing from the last session is shown meanwhile. This is the largest single cause of the slow cold open the owner reports. The size of the gain is unmeasured. P2 rather than P1: it is a missing optimization, not a defect, and must not block unrelated work at `/complete`.
**Suggested fix:** Persist the bootstrap and Home query keys (`@tanstack/query-async-storage-persister` or MMKV), keyed by user and org and cleared on sign-out, and lift the splash on the restored bootstrap while the network refreshes behind it.
**Resolution:** Fixed on fix/mobile-persisted-cache-v2 (2026-10-31), once the Dependency Audit gate was green (#234): `@react-native-async-storage/async-storage` 2.2.0 and the TanStack async-storage persister 5.101.4 (pinned to the installed React Query) keep the bootstrap and Home's queries for 24 hours, keyed to the app version, and remove them wherever the cache clears (sign-out, identity change, organization switch). Tested in `query-persistence.test.ts`. Needs a new development build before it shows on a device; not measured on one.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): query-persistence.ts uses createAsyncStoragePersister and persistQueryClient, wired in AuthSessionProvider with clearQueryCache; async-storage and persister deps in package.json; query-persistence.test.ts passed. (`f434dfe3b`, #236)

### F-182 [P2] closed - The mobile login response doesn't carry the bootstrap, so sign-in pays one more round trip and auth wave

**File:** `apps/web/src/features/mobile/server/routes/auth-login.ts:211`; `apps/mobile` `LoginScreen.tsx:266-295`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** The login handler already holds the user, memberships and organization, but the app then calls `/bootstrap` (a full mobile auth wave on the server), awaits it, then prefetches Home, then navigates. Three serial client round trips without MFA. About 300-800ms on cellular, unmeasured.
**Suggested fix:** Return the bootstrap payload with the login response and seed the query cache, so the Home prefetch starts as soon as login returns.
**Resolution:** Fixed on fix/sign-in-cold-open-speed (2026-10-30): the login handler builds the bootstrap with the new token (shared auth memo, bounded to 3s and well inside the login deadline) and sends it as an optional field; `LoginScreen` seeds it and starts Home's queries at once. Older builds ignore the field. Not measured on a device.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): auth-login.ts:71-215 builds the bootstrap with the new token in bootstrapForNewSession and returns it; LoginScreen.tsx:314 seeds response.bootstrap. (`87fa6ecee`, #232)

### F-183 [P2] closed - The bootstrap request can't start until fonts, the theme read and the first render finish

**File:** `apps/mobile/app/_layout.tsx:49, 243-252`; `apps/mobile/src/shared/providers/ThemeModeProvider.tsx:61, 93`; `apps/mobile/src/shared/providers/AuthSessionProvider.tsx:95, 223`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** The root renders nothing until five fonts load; `ThemeModeProvider` then reads SecureStore and returns null until it lands (500ms fallback); only then does `AuthSessionProvider` mount, call `getSession` and start bootstrap. `warmSupabaseSession()` already runs at module scope but nothing chains the bootstrap onto it. The 900ms minimum splash also counts only from the gate's mount (`StartupSplashGate.tsx:17`). Refines F-153.
**Suggested fix:** At module scope, chain the warmed session into `queryClient.prefetchQuery(createBootstrapQueryOptions(token))` and start the theme read there too; count the minimum splash from launch.
**Resolution:** Fixed on fix/sign-in-cold-open-speed (2026-10-30): `warmStartup()` at module load starts the bootstrap for the stored session and the theme read, and the minimum splash counts from launch. Not measured on a device.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): _layout.tsx:53 calls warmStartup() at module load; warm-startup.ts and its test exist. (`87fa6ecee`, #232)

### F-184 [P2] closed - Every mobile API call repeats serial auth work

**File:** `apps/web/src/features/mobile/server/auth.ts:37` (feature flag awaited before verification); `apps/web/src/lib/auth/verify-token.ts:164` (remote JWKS, F-158); `packages/mobile-api-core/src/setup.ts` (`isMobileOrgSetupComplete`, 7 queries, no in-flight dedupe); `packages/mobile-api-core/src/auth.ts`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** Each request awaits the flag, then verifies, then runs about eight parallel reads including a GoTrue `getUser`, plus the 7 setup queries on a cold instance; the 3-5 calls a cold start fires concurrently each run them. Then the handler's own waves follow.
**Suggested fix:** Start the flag lookup alongside verification, dedupe the setup check in flight, and memo the resolved auth context per token hash for a few seconds, as `isSessionRevoked` already does.
**Resolution:** Fixed on fix/sign-in-cold-open-speed (2026-10-30): the `mobile_api` flag is read alongside auth, one resolution per token is shared for 5 seconds (refusals are not remembered), and concurrent setup checks share one read.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): mobile/server/auth.ts starts rememberedContext (5s AUTH_MEMO_MS) before awaiting the mobile_api flag; setup.ts shares in-flight setup reads. (`87fa6ecee`, #232)

### F-185 [P2] closed - Mobile startup handlers run independent database reads in series

**File:** `apps/web/src/features/mobile/server/data.ts:953-971` (`fetchMobileScheduleEntries`); `read.ts:466` and `packages/mobile-api-core/src/shift-requests.ts:330` (`fetchLinkedEmployeeForUser`); `apps/web/src/features/mobile/server/routes/dashboard.ts:79-116` (`hiddenUserIds()`)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** The comparison-rows query waits for six reference reads it doesn't use; the linked-employee read repeats a row auth already loaded; the hidden-people lookup (F-176's unindexed scan) gates every dashboard and shift-request fetcher. One to three extra database round trips on each of the calls Home needs.
**Suggested fix:** Move the independent reads into `Promise.all`, widen the auth employee select and reuse it, and start the hidden-people lookup in the auth wave with a memo.
**Resolution:** Fixed on fix/sign-in-cold-open-speed (2026-10-30): the comparison rows load with the reference reads, and the internal-account list is kept for 30 seconds per process. The linked-employee read stays serial: which requests a person sees depends on it.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Comparison rows load in Promise.all in data.ts and internal-account list uses the 30s memo in data-access; linked-employee stays serial by design. (`87fa6ecee`, #232)

### F-186 [P3] closed - Mobile two-factor sign-in makes two or three redundant round trips

**File:** `apps/mobile/src/shared/lib/api.ts:781-801` (`verifyMobileTotpFactor`)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** An ephemeral `setSession` (a `getUser`), challenge, verify, then a refresh, then the main client's `setSession` calls `getUser` again: seven serial client round trips for a two-factor sign-in.
**Suggested fix:** Send challenge and verify with the bearer token directly; drop the refresh if the verified token already carries the hook claims (check this first).
**Resolution:**
**Update 2026-12-08 (fix/two-factor-round-trips):** closed. Checked first on the local stack with a QA two-factor account: the token verify returns carries the same hook claims as the refreshed one, at aal2, so the refresh is gone. The code is checked from a throwaway client seeded with the pending session and the user id its token names (`createSeededSupabaseClient`), so no `setSession` `getUser` runs either: challenge and verify are the only round trips, down from four. The main client's own `setSession` afterwards stays. Test: `apps/mobile/src/shared/lib/api.test.ts`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): api.ts:848-856 verifies TOTP through createSeededSupabaseClient, no refresh or getUser; api.test.ts exists. (`f377693f1`, #1014)

### F-187 [P3] closed - The mobile session is re-read from SecureStore on every `getSession`, including each realtime heartbeat

**File:** `apps/mobile/src/shared/lib/local-storage.ts:32`; `apps/mobile/src/shared/lib/supabase.ts:28-31`
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:** auth-js re-reads storage on each `getSession`: about five reads of the over-2KB value at launch (initialize, warm, provider, auto-refresh, realtime connect), then one per 25s heartbeat. The comment claiming the work is shared is inaccurate. Cost on the Android keystore unmeasured. Related to F-128.
**Suggested fix:** An in-memory read-through cache in `local-storage.ts`, written through on set and remove.
**Resolution:** Fixed on fix/p3-quick-wins (2026-11-13): `local-storage.ts` keeps each SecureStore value in memory once read or written, shares one read between callers that ask together, writes through on set, and holds `null` after a remove, so sign-out leaves nothing cached. A per-key version stops a read that began before a write from putting the old value back, and a failed write caches nothing. The web path still reads `localStorage` directly. `local-storage.test.ts` covers each case and fails on the old code; not measured on a device.
**Update 2026-11-13 (re-check against dev):** still open; the inaccurate comment is gone. A write-through cache must also clear on remove.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): local-storage.ts:135-154 keeps a per-key in-memory cache with version guard and null on remove; local-storage.test.ts passed. (`1e820d709`, #534)

### F-188 [P3] closed - Smaller mobile startup and sign-in costs

**File:** `apps/mobile/src/shared/providers/AuthSessionProvider.tsx:141-159` and `apps/web/src/features/mobile/server/routes/session-presence.ts:70-115`; `apps/web/src/features/mobile/server/routes/auth-login.ts` (org lookup, `start_trial_for_org`); `apps/mobile` `LoginScreen.tsx:163-188, 341`; `apps/mobile` `prefetch-home.ts:51-61`; `apps/mobile/app.json` (`expo-font` with no `fonts` list)
**Found:** 2026-10-30 by /audit (scope: full; lens: performance; second pass)
**Why it matters:**

- Session presence posts on every launch beside bootstrap (its mark is in memory only), with four serial server steps.
- The login handler looks up the org after the rate limit instead of alongside it, and awaits `start_trial_for_org` on every Super Admin login.
- Sign in stays disabled until the remembered-org lookup answers, so an autofilled submit waits on a cold function.
- Staff shiftmates (`/org/schedule`) aren't prefetched, so they pop in after Home.
- Fonts load at runtime rather than being embedded.

**Suggested fix:** Defer presence until the splash lifts and persist its mark; overlap the org lookup and run the trial start in `after()`; allow submit while the org confirms; prefetch `/org/schedule` when the person can view it; embed the fonts through the `expo-font` plugin.
**Resolution:** Fixed 2026-12-08 (fix/mobile-startup-costs). The presence mark is saved on the device, so a restored session reported within 30 minutes posts nothing; the route's steps stay serial because each depends on the one before. Sign-in starts the organization lookup before hashing and the rate limit, and calls `start_trial_for_org` only for a Super Admin of a trialing organization whose trial hasn't started. Sign in works while a remembered organization is still confirming (the server checks it), and a late lookup can't pull the screen back. A staff member's Home prefetches the team's week when they can see the schedule. Fonts stay loaded at launch: they ship in the bundle, so loading is local registration behind the splash, and embedding them would rename every family per platform for no visible gain.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): auth-login.ts gates start_trial_for_org, prefetch-home.ts prefetches the team week at line 44-47, and presence mark is stored on device; fonts-embed item deliberately declined with rationale. (`68797bc49`, #1017)

### F-189 [P2] closed - zod 3 can exhaust memory validating an oversized constrained collection, and the fix is zod 4

**File:** `package.json`, `apps/web/package.json`, `packages/contracts/package.json` (`zod` 3.24.4); 104 files import it in `apps/web/src` and `packages/contracts/src`; `scripts/audit-check.mjs` allowlist
**Found:** 2026-10-31 while clearing the Dependency Audit gate (fix/dependency-audit-gate)
**Why it matters:** GHSA-mrhx-c7xc-m3w5 (high): a huge array posted against a schema with a length or size constraint walks every element before the constraint fails, so request validation in the web routes and the mobile API can be pushed into memory exhaustion. Vercel caps a request body at 4.5 MB, which bounds what one request supplies. Fixed only in zod 4.6.6.
**Suggested fix:** Upgrade to zod 4 across web, mobile and the packages in one change (Dependabot #190 has the version bump; the schema API changes need the code), keeping one zod copy so `instanceof` checks hold (see the identical-specifier note). The allowlist entry holds until 2026-12-01.
**Resolution:** Fixed on fix/zod-4 (2026-11-13): web, the contracts package and the root go to zod 4.6.7, one copy, and overrides pin the zod 4 copies under eslint-plugin-react-hooks and the shadcn MCP server to it. zod 4 changed `.uuid()` to accept only RFC 9562 UUIDs, which would refuse ids Postgres accepts (fixed seed and test ids such as `00000000-0000-0000-0000-000000000001`), so every `z.string().uuid()` became `z.guid()`, which keeps zod 3's rule. The three `z.record` calls with one argument name their string keys. No schema uses `.default()` inside `.optional()` or an enum-keyed record, the two other changes that pass type-check silently. In the browser zod runs jitless (`lib/zod-jitless.ts`, the first import of `instrumentation-client.ts`): its `new Function` probe breaks the CSP, which forbids eval, and Firefox logged that as an error on every page that parses a schema. The allowlist entry stays, narrowed to zod 3.25.76 inside `@expo/cli`, `@snaplet/seed` and the shadcn CLI, which require zod 3 and validate only our own config and seed templates.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): zod is 4.6.7 in root, web and contracts package.json, zod-jitless.ts is imported first in instrumentation-client.ts and no z.string().uuid() remains in web; one stray z.string().uuid() at packages/contracts/src/schedule.ts:11 (shiftKey, added later in #968) is harmless as keys are random v4 UUIDs. (`96a4fd03b`, #553)

### F-199 [P2] closed - Realtime sends every signed-in user the ids of rows deleted in other organizations

**File:** `supabase/migrations/001_schema.sql:1604` (the `supabase_realtime` publication, 29 tables); `apps/web/src/hooks/useOrgRealtimeInvalidation.ts`
**Found:** 2026-11-06 by /audit (scope: full; lens: security, multi-tenancy)
**Why it matters:** Confirmed live on the throwaway stack: a staff user of org A, subscribed to `schedule_cells` with no filter, received `{"id": ...}` for a row deleted in org B; an UPDATE in org B correctly did not arrive. Postgres Changes cannot apply RLS or filters to DELETE. Only primary keys travel, so the leak is ids, timing and volume, but ids of deleted memberships and profiles are person identifiers.
**Suggested fix:** Move invalidation to Broadcast from the database (`realtime.broadcast_changes`) on the private per-organization channels already in use, then remove these tables from the publication. Until then remove tables no client subscribes to, and check the dashboard's "Allow public access" Realtime setting is off.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** still open. The fix also has to move the mobile invalidation hook. Plan with F-150, F-163 and F-179.
**Update 2026-11-13 (fix/realtime-private-broadcast):** fixed as suggested. Migration 140 adds statement-level triggers on the 29 tables that send one Broadcast message per statement, topic and organization through `realtime.send`. A message carries the table and operation, never row data, on private topics: `org:<id>` for members, `org:<id>:drafts` for schedule editors, `user:<id>` for the person, and `platform` for Gridmasters. Policies on `realtime.messages` decide who may listen, and no client may send on them. Migration 141 empties the `supabase_realtime` publication, so Postgres Changes has nothing to leak. Every web and mobile subscriber listens through `subscribeToTableChanges` in realtime-core, which shares one channel per topic. Live test: `migration-140-realtime-private-broadcast.integration.test.ts`. Not checked: the production dashboard's Realtime "Allow public access" setting, which no longer matters for these topics since they are private.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migrations 140 (private Broadcast triggers) and 141 (empty publication) exist, subscribeToTableChanges lives in realtime-core, and a live integration test file exists; dashboard Allow public access setting is irrelevant per resolution. (`52397d734`, #549)

### F-200 [P2] closed - Super Admins can change write-once organization fields directly, including the subdomain

**File:** column UPDATE grants on `organizations` to `authenticated` (`slug`, `feature_overrides`, `employee_count`, `data_retention_days`, among others); `admin_update_organization`
**Found:** 2026-11-06 by /audit (scope: full; lens: security, multi-tenancy)
**Why it matters:** Confirmed on the throwaway stack: an org A Super Admin updated their own `slug`, `feature_overrides` and `employee_count` through the table. I found no customer path that changes `slug`, which the app treats as permanent. Changing it frees the old subdomain, which another organization's Super Admin can then claim the same way, serving their sign-in page at a name the first organization's staff trust. Taking a name in use and the reserved names were refused.
**Suggested fix:** Revoke UPDATE on `slug`, `employee_count` and any Gridmaster-owned field, or all columns and route writes through `organizations/settings`.
**Resolution:** Fixed on fix/leftover-direct-writes (2026-11-13): migration 137 revokes INSERT, UPDATE, DELETE and TRUNCATE on `organizations` from `authenticated`, which also removes 004's column grants, so no write-once field (the subdomain among them) can be changed through the data API. Every organization write already went through the service client; the unused browser `updateOrganization` is deleted. The live test `migration-137-leftover-direct-writes.integration.test.ts` checks no table or column privilege is left.
**Update 2026-11-13 (re-check against dev):** still open. Revoking every column is safe (settings write through the service client); delete the unused `updateOrganization` in `lib/db/organizations.ts` with it.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 137 line 13 revokes INSERT, UPDATE, DELETE, TRUNCATE on organizations from authenticated and no later migration grants it back; migration-137 integration test exists. (`0ad246db0`, #529)

### F-201 [P2] closed - Gridmaster writes don't always need an impersonation, and starting one doesn't always leave an audit row

**File:** `apps/web/src/app/api/employees/manage`, `organizations/settings`, `import/employees`, `shifts/discard`, `employees/status`, `employees/identity` (none set `gridmasterNeedsImpersonation`); `start_impersonation` (migration 057)
**Found:** 2026-11-06 by /audit (scope: full; lens: security)
**Why it matters:** F-75's rule binds a Gridmaster's organization writes to an active impersonation, but only schedule, requests, recurring, publish and settings/config apply it. A stale or stolen Gridmaster token can edit staff, organization settings or drafts in any organization with no notice to it, and `shifts/discard` uses direct service-role writes that migration 075 doesn't cover. `start_impersonation` writes no `audit_log` row itself: the route does, after the RPC, so a direct call with a fresh-proof token skips it and the notice email (`impersonation_sessions` still records it). The API role stays `gridmaster` while impersonating, so an impersonator isn't limited to the target's rights. Read in code.
**Suggested fix:** Make the impersonation requirement the default for any Gridmaster write in `requireOrgPermissions`, with named exceptions, and apply it in `canManageEmployees`. Write the audit row inside `start_impersonation`, as migration 071 does elsewhere.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** employee import now requires impersonation. Owner decision (2026-11-13): keep 075's rule as it is (schedule, requests, publish and settings need an impersonation) and don't extend it to staff, organization settings or discard. Impersonating never narrows a Gridmaster's powers (see F-250). Still worth doing: `start_impersonation` should write its own audit row.
**Update 2026-11-13 (fix/impersonation-start-audit-row):** migration 139 has `start_impersonation` write the `impersonation.started` row itself, in the same transaction as the session, with the caller's address and user agent, so a direct call through the data API is recorded; the route no longer writes its own. Live test: `migration-139-impersonation-start-audit.integration.test.ts`. With the owner's decision above, nothing else in this finding remains, so it is fixed.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 139 writes impersonation.started inside start_impersonation; integration test exists; the rest was settled by owner decision, not code. (`21bba076f`, #545)

### F-202 [P2] closed - The server code has no enforced tenant boundary: 196 files can reach the service client

**File:** `apps/web/src/lib` and every route using `serviceClient`; `eslint-rules/`
**Found:** 2026-11-06 by /audit (scope: full; lens: security, multi-tenancy)
**Why it matters:** RLS is the boundary for browser reads, but most server work uses the service client, which bypasses it, so each query depends on someone remembering `.eq("org_id", ...)`. F-190 is exactly that miss, in 2 of 21 updates in one file, and earlier audits found the same class (F-8 to F-16, 2026-07). `org-isolation.integration.test.ts` is good but tests policies, not routes, and no check covers a foreign id sent to a route.
**Suggested fix:** Add a tenant-scoped helper (`orgDb(orgId).from(table)` that applies the filter), a lint rule refusing a bare `.eq("id", ...)` on a tenant table in a mutation, and a generated CI test that signs in as org A and sends org B's ids to every mutation route. Turn the probes from this audit into a live test over every table in the inventory.
**Update 2026-11-06 (fix/tenant-mutation-guard):** the lint rule is in. `design/no-unscoped-tenant-write` fails an update or delete on an organization's table in `app/api` and `features/**/server` unless it filters on `org_id` or one account. It flagged 16 existing writes. None was exploitable, since each id came from the server or was tied to a person, and each now carries the filter. Still open: the `orgDb` helper, the generated CI test that sends org B's ids to every mutation route, and writes built across several statements, which the rule can't see.
**Resolution:** Fixed across seven pull requests (fix/tenant-scoped-db-phase-1 to -7, 2026-11-29 to 2026-11-30), as the owner chose ("restructure all", 2026-11-28). Every server file in `app/api`, `features/**/server`, `apps/web/src/lib` and the mobile server reaches tenant tables through `orgDb`, which filters reads, updates and deletes to the organization and stamps it on inserts, or carries a stated cross-organization reason; `design/no-raw-tenant-query` refuses anything else and the pending list is empty. `e2e/cross-organization-ids.spec.ts` signs in to Calm Haven as a member of every organization and sends Harbor Health's ids to the employee reads, seniority reorder, suspend, shift delete and focus area delete under Calm Haven, then naming Harbor Health outright: every Harbor Health row in every table with an `org_id` is unchanged and none of its names come back. It found suspend answering 500 for someone outside the organization, now 404. A Harbor Health shift request is tried when the seed has one; the local seed has none.
**Update 2026-11-29 (fix/tenant-scoped-db-phase-1, phase 1 of the owner's "restructure all", 2026-11-28):** `orgDb(client, orgId)` (`lib/db/org-db.ts`) filters every read, update and delete to the organization (`query(table, build)`) and writes inserts and upserts into it, refusing a row for another. `design/no-raw-tenant-query` refuses a raw `.from("<tenant table>")` in `app/api` and `features/**/server`; `eslint-rules/tenant-query-exceptions.mjs` lists 26 files that cross organizations on purpose, each with its reason, and 47 still to move, a list `tenant-query-exceptions.test.ts` only lets shrink. Four queries moved (publish history, published ranges, employee count, the day-off check in settings); onboarding's stays pending, since its typed query hit TypeScript's instantiation depth through the helper. In scope at the start: 412 raw sites in 78 files (665 across all of `apps/web/src`). Next phases, one area per PR: schedule, staff, settings, account and notifications, reports and exports; then `lib/` and the mobile server, and the generated cross-organization route test.
**Update 2026-11-29 (fix/tenant-scoped-db-phase-2):** the schedule area is on `orgDb`: schedule management (cells, notes, corrections, series, the note upsert), actor names, presence profiles, recurring shifts, shift requests and the request work limits (32 queries). Two read by id alone with no organization filter and are now scoped: resolving a request read its `target_emp_id`, and the schedule's absence names read `absence_types` by the cells' ids. `orgDb.query` no longer constrains its query type, which pushed TypeScript past its instantiation depth on some queries, and checks for `.eq` at run time instead. Still pending here: `publish-history/recent` (changing with 57c) and `shifts/repeat-overwrites` (the signed-in client, behind row level security).
**Update 2026-11-29 (fix/tenant-scoped-db-phase-3):** the staff area is on `orgDb`: the `employees` routes, staff import and `features/employees/server` (57 queries, inserts included; bulk insert takes the organization and `orgDb.insert` checks each row against it). Three files cross organizations by design and are listed with their reasons: deleting an account checks its other memberships, contact conflicts check an email or phone across every organization a person belongs to, and the linked-email repair job reconciles every organization.
**Update 2026-11-29 (fix/tenant-scoped-db-phase-4):** settings and organization administration are on `orgDb`: `settings/config`, the `organizations` and `organization` routes, the email check and `account/permissions` (117 queries). Two reads that took only a row id are now scoped too: a job's shift overrides and the settings segment and snapshot reads that went through the shared service client.
**Update 2026-11-29 (fix/tenant-scoped-db-phase-5):** account, notifications, billing, export and onboarding are on `orgDb`. Notification events now read a request, a staff record or an invitation only inside the event's organization, and the repeat-shift check reads only the session's effective organization (it read whatever the caller's own client could see). Statements that cross organizations by design (account deletion, the first-organization lookup, the other-organization email check, cancelling one's own request, a calendar feed token lookup) carry an inline `design/no-raw-tenant-query` exemption with the reason, so the rest of each file stays checked. `orgDb` accepts any client with `from`.
**Update 2026-11-29 (fix/tenant-scoped-db-phase-6):** reports and the organization exports (CSV and the archive ZIP) are on `orgDb` (23 queries, each already filtered to its organization). Only `publish-history/recent` stays pending, until 57c lands.
**Update 2026-11-29 (fix/tenant-scoped-db-phase-7):** the rule now covers the mobile server and `apps/web/src/lib` (all but `lib/db`, the browser's own client under row level security). Their queries are on `orgDb` (about 30); the published-schedule loader requires an organization rather than filtering only when given one, and the Stripe subscription lookup and the activity-log name lookup carry inline cross-organization exemptions. `publish-history/recent` moved too, and `shift_request_changes` (migration 145) joined the tenant tables, so the pending list is empty: every server file reaches tenant tables through `orgDb` or carries a stated cross-organization reason. Still open from the original finding: a route test that tries another organization's ids end to end.
**Update 2026-11-07 (review):** the lint rule passes `.upsert`, `.insert`, `.rpc`, a table name in a variable or template, a query split across statements, any `user_id` filter beside `.eq("id", id)`, and `.eq("org_id", body.orgId)`. It leaves out `organizations`, `notifications`, `audit_log`, `user_sessions`, `mobile_device_tokens` and others, and doesn't cover `apps/web/src/lib` or `packages/*`. A scan of all 285 write chains found no service-client update or delete whose only filter is a client-supplied id.
**Update 2026-11-13 (re-check against dev):** the lint rule shipped (#383); the `orgDb` helper and the cross-organization route test are still open.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): orgDb exists at apps/web/src/lib/db/org-db.ts, eslint-rules/no-raw-tenant-query.mjs and tenant-query-exceptions.mjs are present, and e2e/cross-organization-ids.spec.ts exists. Phases 1-7 landed (#745 is phase 7). (`70c476a20`, #745)

### F-203 [P2] closed - Deleted organizations' data is kept indefinitely and the retention jobs never run

**File:** `purge_expired_data`, `purge_scheduled_accounts`, `flag_inactive_accounts` (no caller in `apps/`, `packages/`, `.github/` or `apps/web/vercel.json`, no `pg_cron`); `apps/web/src/app/api/organizations/delete/route.ts:107`; `apps/web/src/app/privacy/page.tsx:308`
**Found:** 2026-11-06 by /audit (scope: full; lens: security, multi-tenancy)
**Why it matters:** Organization delete is a soft archive, `purge_expired_data` skips archived organizations, and nothing hard-deletes them, so staff data outlives the customer. The Privacy Policy promises configurable retention, and the open question on self-serve data export is still unanswered. A Supabase dashboard schedule wouldn't show in the repo, so check that first.
**Suggested fix:** Schedule the jobs, define a hard-delete window after archive with a verified per-organization export before it, and align the policy text.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** owner decision (2026-11-13): an archived organization stays restorable by a Gridmaster for 90 days, then a scheduled job deletes it and its staff data; the Super Admin is offered an export in that window, and the Privacy Policy states the 90 days and the backup window. Needs its own spec.
**Resolution:** Fixed on feature/archived-org-purge (2026-11-13), with the owner's answers that day: accounts that belong to no other organization are deleted, the export is offered when deleting, and the organization's activity log goes with it. Migration 142 adds `purge_archived_organization` (service role only), which refuses anything not a real organization archived 90 days ago, deletes the organization's own activity rows (DubGrid support's stay), deletes the organization so its 36 cascades remove the rest, records `org.purged`, and returns the people it had. The daily `/api/cron/purge-archived-organizations` (switch `cron_purge_archived_orgs`) runs it for up to five organizations and deletes each account left with no membership anywhere, never a Gridmaster's or an internal one. **Delete organization** offers **Download your data**, a ZIP of the staff list, every published day, every shift request and the activity log, and a Gridmaster's archived-organization card names the purge date and offers the same download. The Privacy Policy states the 90 days and a 7-day backup expiry, which the owner should confirm against the database plan. Not done: the other retention functions (`purge_expired_data`, `purge_scheduled_accounts`, `flag_inactive_accounts`) stay unscheduled, since running them for the first time could delete data no one has reviewed.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 142 and the daily /api/cron/purge-archived-organizations route (flag cron_purge_archived_orgs) exist and the job is scheduled in apps/web/vercel.json. Other retention functions were deliberately left unscheduled per the resolution, outside the narrowed owner decision. (`4207853c8`, #554)

### F-204 [P2] accepted - Auth cookies are readable by script, and sign-in pages allow inline scripts

**File:** `apps/web/src/lib/auth/session-cookies.ts`, `apps/web/src/lib/supabase.ts`, `apps/web/src/proxy.ts:261` (public pages keep `'unsafe-inline'`), `supabase/config.toml:292`
**Found:** 2026-11-06 by /audit (scope: full; lens: security)
**Why it matters:** No `cookieOptions` are set, so `@supabase/ssr` defaults apply: not HttpOnly, with a 400-day life, which the browser client needs in order to read them. `/login`, `/accept-invite` and `/reset-password` run under `script-src 'unsafe-inline'` though they render dynamically, so an XSS there reads refresh tokens. There is no server-side session time limit; the web idle timeout is client-side only. `connect-src https://*.supabase.co` allows sending data to any Supabase project. Cookies are host-only, which is correct for subdomains. The flag behaviour is from the library's defaults, not observed in production.
**Suggested fix:** Use the nonce CSP on those pages, set Secure and SameSite explicitly, set Supabase's session time-box and inactivity timeout, and narrow `connect-src` to the project host. Moving tokens out of script reach is a larger decision.
**Update 2026-11-08 (fix/sign-in-page-hardening):** the sign-in pages (`/login`, `/goodbye`, `/accept-invite`, `/forgot-password`, `/reset-password`, `/auth/*`) take the nonce policy, `connect-src` names the configured project alone (`https` and `wss`), and every writer of the session cookies sets `SameSite=Lax` and, over https, `Secure` (`authCookieOptions`). The web idle sign-out now runs on one deadline across sleep, reloads and tabs (#410). Still open: cookies stay readable by script, which the browser client needs, and there is no server-side session limit, since Supabase's time-box and inactivity timeout would also sign out the mobile app, which is meant to stay signed in.
**Update 2026-11-08 (fix/web-session-idle-limit):** the server now ends idle web sessions: the web reports activity at most every 5 minutes of use (`touch_web_session`), and the token hook refuses to renew a web session with no report for 35 minutes (migration 128). The access token already issued still runs up to an hour. iOS, Android and a session with no recorded platform are never limited: the app stays signed in until the person signs out (owner, 2026-11-08). Still open: cookies readable by script.
**Resolution:** Accepted by the owner (2026-11-28). The script half was already done on dev (fix/sign-in-page-hardening, 2026-11-08): the sign-in pages take the per-request nonce policy with no `'unsafe-inline'`, `connect-src` names the configured project alone, and session cookies are `SameSite=Lax` and `Secure` over https; the server ends idle web sessions (migration 128). Cookies stay readable by script, which the browser client needs to keep the session; moving tokens out of script reach would move all session handling to the server, and the owner chose not to.
**Update 2026-11-13 (re-check against dev):** drop the session time-box and inactivity timeout from the suggested fix: they would sign the mobile app out, against the owner decision that it stays signed in (2026-11-08). Only script-readable cookies remain, which the browser client needs.
**Update 2026-11-30 (owner re-review):** acceptance confirmed. Page data already goes through `/api` routes that read the cookie on the server; what reads it in the browser is auth itself (sign-in, refresh, MFA, recovery, email and password change, sign-out in `features/account/client/auth.ts`), the session readers (`AuthProvider`, `useOrgClaims`, `InactivityGuard`, `SessionList`) and the private Broadcast hooks, whose socket authorizes with the user's JWT. `@supabase/ssr` keeps the access and refresh tokens in one cookie, so the refresh token alone can't be made HttpOnly. Reasons to keep it:

- Every signed-in and sign-in page runs a per-request nonce with `'strict-dynamic'` in production; only the pre-rendered marketing pages keep `'unsafe-inline'`, on another host the host-only cookies don't reach. The only `dangerouslySetInnerHTML` renders our own email CSS and logo markup.
- HttpOnly helps only after a script already runs on a signed-in page, and even then the script can still act as the user through same-origin API calls. Refresh-token rotation with reuse detection ends a stolen session once the real tab refreshes.
- The alternative weighed was an HttpOnly cookie with the browser handed only the access token by a server route (about 1.5 to 3 weeks, rewriting sign-in, MFA and recovery): it would cap a stolen session at about an hour (`jwt_expiry = 3600`) instead of until sign-out. Full server-side sessions with per-channel realtime tokens add little beyond that for about twice the work.

Revisit, with the HttpOnly-cookie option rather than full server-side sessions, if the app starts rendering user-supplied HTML or markdown, a new third-party script is added to signed-in pages, or a customer security review asks for HttpOnly session cookies.

### F-205 [P2] closed - Mobile access and data outlast a session

**File:** `apps/mobile/src/shared/lib/auth-reset.ts:28`; `apps/mobile/src/features/profile/screens/ProfileScreen.tsx:194`; `apps/mobile/src/shared/providers/AuthSessionProvider.tsx:116`; `apps/mobile/src/shared/lib/query-persistence.ts:22`; `packages/mobile-api-core/src/auth.ts`
**Found:** 2026-11-06 by /audit (scope: full; lens: security, multi-tenancy)
**Why it matters:**

- Push disable is client-only and needs a live token, so a remote sign-out or forced teardown leaves the phone receiving the organization's alerts, with coworker names on the lock screen, until the next sign-in. No revoke path touches `mobile_device_tokens`.
- A session that died while the app was closed never crosses the cache-clear boundary, so team schedules stay in plain AsyncStorage for up to 24 hours. They don't render for another user: keys carry user and org.
- Mobile auth never reads `deactivated_at`, `terminated_at` or `suspended_at`, relying on the Redis marker (which fails open) and `auth.getUser`, while web checks the first two.

Traced, not run on a device. Whether `allowBackup` carries the cache into device backups is unchecked.
**Suggested fix:** Delete `mobile_device_tokens` rows server-side wherever sessions are ended, clear the cache at cold start when the session restores empty, and check account state in mobile auth as web does.
**Resolution:** Partly fixed on fix/mobile-account-state (2026-11-30): the third point. Every mobile API request now reads `deactivated_at` and `terminated_at` with the platform role it already read (`fetchMobileProfileAccess`, one query) and refuses a disabled account with the web's own message, on the token the phone still holds; tests cover the refusal in `resolveMobileAuthContext` and through `requireMobileAuth`. Still open: push tokens survive a revoked session (`mobile_device_tokens` has no session column, so tying a token to the session that registered it needs a migration and deletion wherever sessions end), and clearing the persisted query cache at cold start when the session restores empty.
**Update 2026-11-13 (re-check against dev):** still open. 51j already stops delivery to Suspended and Offboarded people; the gap is a revoked session for someone still a member.
**Update 2026-12-01 (fix/mobile-cold-start-cache):** the rest is fixed. A push token records the session that registered it, and migration 149 turns the token off when that session's `auth.sessions` row is deleted, which every way a session ends does (sign-out, a device revoked from elsewhere, suspension, a Gridmaster sign-out, account deletion); the person's other devices keep theirs. Tokens registered before 149 carry no session until the app registers again at its next sign-in. A cold start that finds no session, cleanly rather than through a failed refresh, clears the stored query cache once it has been restored (`warmStartup`). Tests: `migration-149-push-tokens-end-with-their-session.integration.test.ts`, the push-tokens route test and `warm-startup.test.ts`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): mobile-api-core auth.ts:519 refuses accountDisabled (data-access mobile.ts:761 reads deactivated_at/terminated_at; #761 7096f96fd); migration 149 adds mobile_device_tokens.session_id with an AFTER DELETE trigger on auth.sessions; warm-startup.ts and its test exist (#778). (`982fa33d3`, #778)

### F-206 [P2] closed - The mobile API shows staff more than the organization's settings allow

**File:** `apps/web/src/features/mobile/server/routes/shift-swap-options.ts:207`; `packages/mobile-api-core/src/read.ts:574`; `apps/web/src/features/mobile/server/routes/person.ts:174`; `apps/web/src/features/mobile/server/data.ts:1356`
**Found:** 2026-11-06 by /audit (scope: full; lens: security)
**Why it matters:** Inside one organization: swap options return entries without `withScheduleVisibility`, so item 46f's hidden publisher and change details reach staff. `/people` and `/people/[id]` leave a coworker's suspension, planned status and dates, first day, `orgRole` and `adminPermissions` in the response, and the detail route has no internal-account filter. Staff open shifts are computed from draft rows, so unpublished edits can be inferred. Traced, not run.
**Suggested fix:** Apply the visibility helper to swap options, build the staff response from an allowed-fields list rather than a strip list, and use published rows for anyone who can't edit.
**Update 2026-11-13 (re-check against dev):** partly fixed: #515 blanks colleague status in the list and detail and drops admin permissions from the list. Still open: the detail route returns `adminPermissions`, has no internal-account filter, swap options skip `withScheduleVisibility`, and open shifts come from draft rows. An allowed-fields list must keep `orgRole`, roles and departments (#515, 56e).
**Resolution:** Fixed on fix/f206-staff-visibility (2026-11-14). A regular member's view of a colleague, in the People list and on their profile, is built from named fields (`toColleagueMobilePerson` in `packages/mobile-api-core/src/read.ts`). It keeps orgRole, roles, departments and administrative teams and returns no admin permissions, account or contact details, or status. The profile route answers an internal account as not found to anyone the list hides it from. Swap options apply `withScheduleVisibility`. The open-shifts list counts drafts only for someone who can edit shifts, as the dashboard does. Tests cover each. Only GET on the profile route checks internal accounts; the manager-only person sub-routes were not changed.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): toColleagueMobilePerson (read.ts:646) is an allow-list that blanks contact, status and permissions; shift-swap-options.ts:235 applies withScheduleVisibility. (`fd24cac7d`, #574)

### F-207 [P2] closed - Telemetry sends staff emails to third parties and can't be tied to an organization

**File:** `apps/web/src/components/AuthProvider.tsx:100`; `apps/web/src/components/PostHogProvider.tsx:44`; `apps/web/src/lib/sentry.ts:260`; `apps/web/sentry.server.config.ts`
**Found:** 2026-11-06 by /audit (scope: full; lens: security, multi-tenancy)
**Why it matters:** `setSentryUser` sends the email with no consent gate, despite `sendDefaultPii: false`. `orgId` is never passed, so the `org_id` tag is never set and one customer's events can't be found or removed. PostHog identifies by email (consent-gated) with no organization group. The server config has no `beforeSend`, and `redactSecurityValue` removes secrets, not names or emails.
**Suggested fix:** Send the user id only, set the `org_id` tag, add a server `beforeSend` that drops bodies and emails, and identify in PostHog by id with an organization group.
**Resolution:** Fixed on fix/route-permission-gaps (2026-11-13): Sentry receives the user's id and an `org_id` tag (reset on sign-out), never the email, and server and edge events go through `scrubServerEvent`, which keeps only the user's id and drops request bodies. PostHog already identifies by id and sends the email only with analytics consent, so it is unchanged.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): sentry.server.config.ts uses beforeSend scrubServerEvent and lib/sentry.ts:317 sets only the org_id tag. (`f4b644c05`, #530)

### F-208 [P2] closed - One attacker can trip the shared login limit for every organization

**File:** `apps/web/src/app/api/auth/login/route.ts:413`; `apps/web/src/lib/rate-limit.ts:134`
**Found:** 2026-11-06 by /audit (scope: full; lens: security, multi-tenancy)
**Why it matters:** The email, IP and `login:global` limiters run together in `Promise.all`, so a request the IP limiter refuses may still count against the global 500 per 10 seconds, which is about 50 requests a second from one address. Mobile shares the key, and recovery has the same shape at 100 per 10 seconds. Upstash's counting wasn't run, so this needs a test.
**Suggested fix:** Check the IP limiter first and only then consume the global one.
**Resolution:** Fixed on fix/route-permission-gaps (2026-11-13), keeping one Redis round trip: web sign-in, mobile sign-in and recovery read the global ceiling with `peekRateLimit` (Upstash `getRemaining`, same fail-closed policy) alongside the email and IP limits, and spend it in `after()` only for a request those limits admit. A source the IP limit refuses no longer counts against everyone. A burst inside one round trip can pass the ceiling slightly. Route and unit tests cover the read, the spend only on admission, and the refusal when the ceiling is used up.
**Update 2026-11-13 (re-check against dev):** still open, in three places: web login, mobile login and recovery.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): login route peeks the global ceiling with peekRateLimit (route.ts:492) and spends it inside after() (route.ts:532), so refused sources no longer drain it; peekRateLimit defined in rate-limit.ts:258. (`f4b644c05`, #530)

### F-209 [P3] closed - Smaller multi-tenancy gaps

**File:** see each item
**Found:** 2026-11-06 by /audit (scope: full; lens: security, multi-tenancy)
**Why it matters:**

- `create_shift_request_unguarded` and `change_user_role` look up idempotency keys across all organizations, so a reused key returns or skips on another organization's row. Keys are client UUIDs, so a collision is unlikely.
- `status-change.ts:711`, `offboard-access.ts:32` and `organizations/access/route.ts:520` end a shared person's sessions in every organization. The code says deliberate, and `endAccessInOrganization` already scopes this for Move email.
- `sender.ts:226` throttles email per user with no organization, so a busy org A can stop org B's emails to a shared person.
- `calendar-subscription.ts:57` keeps serving a Suspended person's feed.
- `auth/data-export/route.ts:54` includes former organizations' draft snapshots.
- `cron/expire-requests` alerts staff of archived organizations.
- `admin_profiles_update` lets one organization's admin rename someone whose active organization it is, though the profile is global.
- `recovery-request.ts:88` builds reset links from the request origin, `/api/validate-domain` reveals names by slug, and the reserved slug list omits `auth`, `mail`, `docs` and `support`.
- `audit_log.org_id` and `job_shift_overrides.org_id` have no foreign key (intended for the audit log, so it survives an organization), and `notifications`, `calendar_feed_tokens` and `billing_invoice_events` have no index leading on `org_id`.
- `graphql_public` is exposed though the app doesn't use it.

**Suggested fix:** Fix alongside the larger findings; scope the idempotency lookups and the email throttle by organization first.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** per item: (2) owner decision (2026-11-13): suspending or offboarding someone ends only their sessions in that organization, as Move email does, replacing 51c and 51k's "everywhere". Fixed on fix/sessions-end-in-one-org: `endUserSessionsInOrganization` ends each session whose `active_org_id` is the organization, and Suspend (web, app, bulk, a planned start), Offboard and removing a member use it; the roster guide says so. (9) `job_shift_overrides` now has composite foreign keys (124). Everything else is still open.
**Update 2026-12-01 (fix/p3-quick-wins-2):** (4) A Suspended person's calendar feed stops: the feed's staff lookup requires `suspended_at` to be empty, as suspension already stops schedule email. (6) The expiry cron still expires an archived organization's requests and invitations but alerts nobody in it. Tests in `calendar-subscription.test.ts` and the cron's `route.test.ts`. Still open: (1) idempotency keys, (3) the email throttle per organization, (5) the data export's former-organization drafts, (7) `admin_profiles_update`, (8) reset-link origin, slug lookup and reserved slugs (adding `auth`, `mail`, `docs` and `support` needs a production check that no organization uses one, since the login screens refuse a reserved slug), (9) the missing `org_id` indexes and (10) `graphql_public`.
**Update 2026-12-01 (fix/reserve-more-subdomains):** (8) in part: `auth`, `mail`, `docs` and `support` are reserved. A read-only production check found no organization using one. Creating an organization now skips a reserved subdomain ("Support" becomes `support-2`), which also ends the failed creation of an organization named after an old reserved word such as "Status", refused by the `slug_format` constraint and never retried. The constraint keeps the older list, since the code is the only place a slug is chosen. Tests in `subdomain.test.ts` and the Gridmaster manage route's `route.test.ts`. Still open: (1), (3), (5), (7), the rest of (8), (9) and (10).
**Update 2026-12-02 (fix/f209-org-scoped-leftovers):** (3) The hourly email cap counts each organization's emails apart, so a busy organization can't stop another's emails to someone in both; security emails keep one cap for the account. (5) The data export carries published schedule snapshots only, never drafts. (8) in part: a reset link keeps the request's origin only when it is DubGrid's domain or one of its subdomains, else the configured site, so a forged Host header can't aim it. Tests in `sender.email.test.ts`, the export route's `route.test.ts` and `recovery-request.test.ts`. Still open: (1), (7), the slug lookup in (8), (9) and (10).
**Update 2026-12-02 (same branch):** (10) fixed: the owner removed `graphql_public` from production's exposed schemas (2026-12-02), and `supabase/config.toml` matches. (1) accepted: idempotency keys are client UUIDs held unique across the table, so a reused key can only return an id that row level security then hides from the other organization, and scoping it would rewrite two long functions to turn that into an error. (9) accepted: the tables left (`calendar_feed_tokens`, `billing_invoice_events`) are small and read by token or invoice, never by organization; `audit_log` keeps no foreign key by design. (7) owner decision (2026-12-02): each organization's staff name is its own and a manager's rename reaches the shared account only for single-organization staff; built separately. Still open: (7) and the slug lookup in (8).
**Update 2026-12-02 (fix/shared-person-name):** (7) fixed. Owner decision (2026-12-02), following the workforce and HR standard: each organization's staff record is its own, and the account name is the person's. A manager's rename (web identity and manage routes, the mobile person route, and the app-only user route) reaches the account only while the person belongs to no other active organization (`mirrorManagerRenameToAccount`). For a shared manager with no staff record, whose name lives only on the account, the rename is refused. Mobile renames now update the account for single-organization staff, as web already did. Migration 153 drops `admin_profiles_update`: it let an admin's own token rename any profile homed in their organization, shared person or not, and nothing in the apps writes profiles except the server with the service role. Tests: the routes' tests and `migration-153-shared-person-account-name.integration.test.ts`. Still open: the slug lookup in (8).
**Update 2026-12-02 (owner, chore/f209-accept-slug-lookup):** the slug lookup in (8) accepted. `/api/validate-domain` answers only whether a subdomain belongs to a live organization and its name, which that organization's own login page already shows to anyone who opens it. The lookup is rate limited per IP, and archived organizations read as not found. Hiding the name would cost the login screen its organization name and protect nothing a visit to the subdomain doesn't reveal. Every item is now fixed or accepted, and migration 153 is applied to production (2026-12-02, released in #829).
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Sub-items verified: calendar-subscription.ts:59 filters suspended_at null, subdomain reserved list includes auth, migration 153 present, escaping/export items landed in #816, #821, #802; all items fixed or accepted with recorded owner decisions. (`5aac60634`, #830)

### F-214 [P2] closed - An Admin who can edit notes can publish or delete published notes directly

**File:** `003:391-403` (policies on `canEditNotes`, any status), `004:59`; `apps/web/src/app/api/schedule/manage/route.ts:2528` (published status taken from the client's `existingStatus`)
**Found:** 2026-11-07 by /audit (scope: repairs of F-190 to F-198; lens: security)
**Why it matters:** F-197's hole on `schedule_notes`. On the stack an Admin with only `canEditNotes` inserted a `published` note directly, past publish, the audit log and alerts. Sending `draft_deleted` to the route reaches the same result, traced only. `authenticated` also holds TRUNCATE on the table, which PostgREST can't reach.
**Suggested fix:** Revoke writes as 122 does, after confirming no client writes remain, and read the note's status from the database in the route.
**Resolution:** Fixed on fix/leftover-direct-writes (2026-11-13): migration 137 revokes every write on `schedule_notes` from `authenticated` (all note writes are service-client route writes), and the route reads the note's stored status before saving or deleting instead of trusting the client's `existingStatus`. Route tests fail on the old code: a claimed draft no longer deletes a published note, a claimed `draft_deleted` no longer publishes a new one, and a note already gone writes nothing.
**Update 2026-11-13 (re-check against dev):** still open. Every note write is a service-client route write, so revoking is safe.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 137 revokes writes on schedule_notes from authenticated, and schedule/manage route reads the note's stored status through readNoteStatus instead of the client's claim. (`0ad246db0`, #529)

### F-215 [P2] closed - Deleting a focus area, shift or job directly rewrites published schedule rows

**File:** `003:210, 306, 330` (delete policies), `004:59`; `001` (`ON DELETE SET NULL` on `schedule_cells.focus_area_id`); `schedule_cell_segments` (no foreign key)
**Found:** 2026-11-07 by /audit (scope: repairs of F-190 to F-198; lens: security)
**Why it matters:** Referential actions run as the owner, so 122 doesn't stop them. On the stack a Super Admin's direct `DELETE` on `focus_areas` cleared the focus area from its published cells, past days included, past the settings route's in-use checks. Direct deletes on `shift_categories` or `jobs` should leave segments pointing at nothing, traced only.
**Suggested fix:** Revoke DELETE on these tables from `authenticated`, since the settings route archives or checks use through the service client.
**Resolution:** Fixed on fix/leftover-direct-writes (2026-11-13): migration 137 revokes DELETE and TRUNCATE on `focus_areas`, `shift_categories` and `jobs` from `authenticated`, so their ON DELETE actions can only run through the settings route's service-client deletes, after its in-use checks.
**Update 2026-11-13 (re-check against dev):** still open. The only hard deletes are service-client calls in the settings route, so revoking is safe.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 137 line 24 revokes DELETE and TRUNCATE on focus_areas, shift_categories and jobs from authenticated. (`0ad246db0`, #529)

### F-216 [P2] closed - Archiving a focus area leaves it on every person

**File:** `apps/web/src/app/api/settings/config/route.ts:651`; `remove_focus_area_from_employees` (`002:7533-7536`)
**Found:** 2026-11-07 by /audit (scope: repairs of F-190 to F-198; lens: quality)
**Why it matters:** The route calls the function with the service client, and the function filters on `caller_org_id()`, which is NULL there. On the stack it ran with no error and all 15 people stayed on the area. The route's test mocks the RPC. `validateStaffOrgReferences` should then reject the archived id on that person's next save, traced only. It fails closed, so it isn't a tenant leak.
**Suggested fix:** Pass the organization into the function, and filter on it.
**Resolution:** Fixed on fix/leftover-direct-writes (2026-11-13): migration 137 replaces `remove_focus_area_from_employees(BIGINT)` with `(BIGINT, UUID)`, which removes the area only from that organization's people. The service role may name any organization; any other caller must be signed in to it (`refuse_caller_outside_org`) and allowed to manage focus areas. The settings route passes the effective organization (tested against a sandbox), and the live test proves another organization's people are untouched.
**Update 2026-11-13 (re-check against dev):** still open. When adding `p_org_id`, keep checking it against `caller_org_id()` for non-service-role callers.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 137 defines remove_focus_area_from_employees(BIGINT, UUID) filtering by p_org_id with refuse_caller_outside_org for non-service callers; the settings route is the caller. (`0ad246db0`, #529)

### F-217 [P2] closed - Self-service routes have no session or suspension check

**File:** `apps/web/src/app/api/account/profile/phone/route.ts:44-53` with `features/account/server/profile.ts:484-501`; `account/change-requests/route.ts:63-71`; `account/profile/route.ts:46-65`; `account/self/route.ts:28-32`
**Found:** 2026-11-07 by /audit (scope: repairs of F-190 to F-198; lens: security, multi-tenancy)
**Why it matters:** These take a client organization and are limited to the caller's own record, but read no suspension or session organization, and the phone route reads no membership. An Offboarded person keeps `user_id` on their row, so they can write their phone to that organization's record and add an audit row from another session, and someone suspended can file change requests that alert reviewers. Traced, not run.
**Suggested fix:** Use the session organization, or `requireOrgPermissions` with an own-record rule.
**Resolution:** Fixed on fix/self-service-session-org (2026-11-28). `account/profile/phone`, `account/change-requests` (GET and POST), `account/profile` and `account/self` authorize through `requireSelfServiceOrg`, which is `requireOrgPermissions` for any member, allowed during setup and a billing lock as before. So the organization the browser names must be the session's own, the membership active (an Offboarded row's surviving `user_id` no longer reaches it) and the person not suspended there, and each route writes to the organization the gate returns. `account/profile` decides whether a manager edits directly from their role in that organization, not one elsewhere. The route tests mock the gate on top of their sign-in and sandbox mocks and check that its refusal writes nothing.
**Update 2026-11-07 (review):** `account/profile` (`route.ts:44-58`, `profile-change-requests.ts:833`) reads the role from the client's organization, so someone with a surviving Super Admin membership elsewhere renames their global profile directly, skipping the review their own organization requires. The rule that a manager edits directly should use the session's organization. Traced, not run.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): account/profile, profile/phone, change-requests and self routes all call requireSelfServiceOrg. (`ea15a69bc`, #724)

### F-219 [P2] closed - Losing sandbox rights locks the session out, and Exit can't fix it

**File:** `apps/web/src/app/api/test-sandbox/route.ts:45`; `apps/web/src/lib/api-auth.ts:414`; `apps/web/src/app/api/shared/permissions.ts:453`
**Found:** 2026-11-07 by /audit (scope: repairs of F-190 to F-198; lens: quality)
**Why it matters:** A regression from F-198's repair. On the stack, after a demotion, `POST /api/test-sandbox { action: "exit" }` answered 403, and so did a read of the source organization, because the HttpOnly cookie stays and refuses every request. Only signing out clears it. The route's own comment says someone must always be able to leave. The exit test mocks this path. Another session's Enter deleting the sandbox should do the same, traced only.
**Suggested fix:** Authenticate `exit` without the sandbox rewrite, and clear the cookie when `findUsableSandbox` refuses it.
**Resolution:** Fixed on claude/sandbox-recovery (2026-11-12), as suggested: `/api/test-sandbox` authenticates every action with the token's own claims (`requireAuthenticatedUserWithTokenClaims`), so Exit always works, and a cookie that names no usable sandbox is refused with 403 `SANDBOX_ENDED` from `api-auth.ts` and `requireOrgPermissions`, a response that also clears it (`lib/sandbox-ended.ts`). The proxy clears it on a page load when the row is definitely gone; it had read the raw Cookie header, which carries the value encoded twice, so its sandbox check had never matched. The client reloads once into the real organization on that code and shows why, and the banner moved out of the header into the app shell so a billing or setup lock can't hide it. Enter reuses this session's sandbox only when it was cloned from the session's organization, and asks (409 `SANDBOX_OPEN_ELSEWHERE`) before replacing one open in another session. Route, auth and client tests cover a stale cookie, Exit with one, the reload, the ask and the cross-organization reuse; not run against a live stack.
**Update 2026-11-12 (claude/sandbox-followups):** sign-in no longer deletes every sandbox the person owns, only those whose auth session has ended or idled out (migration 136, `delete_ended_session_sandboxes`), so a second sign-in keeps a sandbox still open elsewhere, and Enter asks before replacing it. Inside a sandbox the header shows billing only to a Super Admin of the source organization (`sandboxSourceRole` on the bootstrap). `e2e/test-sandbox.spec.ts` covers enter, the banner, Exit with User view on, the replace warning and the ended notice.
**Update 2026-11-07 (review):** this got wider. Refusal now covers a person suspended in the source organization and a source that is archived or suspended, and `api-auth.ts:418` answers 403 on every claims route, bootstrap included, while `proxy.ts:624` doesn't re-check. Enter also checks rights on the session's organization but reuses `existing`, which can be another organization's clone (`test-sandbox/route.ts:99,112,128`), so after a switch it answers 200 and then everything answers 403. Sign-out and `POST /api/auth/organizations` still clear the cookie.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): test-sandbox route uses requireAuthenticatedUserWithTokenClaims (route.ts:56); api-auth.ts:430,440 and permissions.ts:443,461 return sandboxEndedResponse; migration 136 present (also in #518 follow-ups). (`40da4d193`, #518)

### F-220 [P3] closed - Smaller regressions and fail-fixed checks from the session binding

**File:** see each item
**Found:** 2026-11-07 by /audit (scope: repairs of F-190 to F-198; lens: security, quality)
**Why it matters:**

- Sandbox billing: `ignoreSandbox` leaves `redirectedToSandbox` false while the token names the source, so `GET /api/billing?orgId=<sandbox>` answered 403 on the stack and the header's billing notice goes.
- `permissions.ts:468` ignores the `employees` read error, so a failed read skips the suspension check. `canManageEmployees` throws instead.
- `readSessionOrgId` returns null on a failed re-verify (`api-auth.ts:262`), which skips the compare on the actor path.
- `employees/identity/route.ts:120-126` writes `email` on a linked row without `employees/manage`'s guard, so the staff row drifts until the daily repair job.

**Suggested fix:** Treat the sandbox as the session organization for billing, and fail closed on both reads.
**Update 2026-11-12 (claude/sandbox-recovery):** the sandbox billing item is fixed differently: the header and its billing notice ask `/api/billing` for the sandbox's source organization, as Billing settings already did, and a pending or refused billing read no longer holds the header inside a sandbox. The other items stay open.
**Resolution:**
**Update 2026-11-07 (review):** `permissions.ts:468` ignores every read error, not only the `employees` one: an `organizations` error skips the sandbox, archived and lock checks, and a `profiles` error skips deactivated. An attacker can't cause these reads to fail. Traced, not run.
**Update 2026-11-13 (re-check against dev):** (1) is fixed (the header asks billing for the source organization). (2), (3) and (4) are still open.
**Update 2026-11-13 (fix/p3-quick-wins):** (2) and (3) are fixed. `requireOrgPermissions` answers 503 (`SERVICE_UNAVAILABLE`, as `api-auth.ts` does for a failed read) and logs when the membership, profile, organization or employees read errors, instead of reading it as no row. `readSessionOrgId` returns the token's refusal when the re-verify fails, and `requireOrgPermissions` passes it on rather than skipping the session comparison. Tests in `permissions.test.ts` fail on the old code. (4), the identity route writing `email` on a linked row, is still open.
**Update 2026-12-01 (fix/p3-quick-wins-2):** (4) is fixed: `PATCH /api/employees/identity` refuses a linked record's email change, or a blank one, with the staff form's own messages, before writing anything, as `employees/manage` does. `route.test.ts` covers it. Every item is now fixed.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): permissions.ts has unavailableResponse (503) used on failed reads; #534 and #787 landed items 2-4 incl. identity route linked-email refusal. (`7f5d79766`, #787)

### F-221 [P3] closed - Smaller gaps left around the repairs

**File:** see each item
**Found:** 2026-11-07 by /audit (scope: repairs of F-190 to F-198; lens: security, multi-tenancy)
**Why it matters:**

- 122 leaves the `admin_write_*` FOR ALL policies, so one broad grant reopens F-197. `supabase/AGENTS.md:141` still recommends that grant, and 069 dropped its policies for this reason. Its comment at `122:9-11` is wrong: `members_select_*` in 035 already lets editors read drafts.
- Sessions moved into a sandbox before 123 stay there until cleanup, because 123 swept nothing and the token hook has no `workspace_kind` filter. Self-limiting within 14 days.
- Clones show internal QA staff, because `user_id` is stripped and `withoutHiddenStaff` no longer matches them (`features/test-sandbox/server.ts:150-158`).
- `account-deletion.ts:114,118`: with someone offboarded in two organizations, one Super Admin's delete removes the other organization's membership and clears its staff link. A leftover sandbox membership also wrongly blocks a delete.
- `validate_job_shift_override` sets `NEW.org_id` from the job (`002:7941`), so changing `job_id` as the service role moves a row past `refuse_org_id_change`. The composite keys still hold.

**Suggested fix:** Fix alongside F-198 and F-214.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** still open. Since 136 keeps live sandboxes across sign-ins, a leftover sandbox membership blocks an account delete more often (item 4).
**Update 2026-12-03 (fix/sandbox-membership-not-elsewhere):** (4) in part. A Test Sandbox clone no longer counts as another organization: `belongsElsewhere` counts only memberships in real organizations, and both account-deletion paths (a Super Admin's delete and an approved deletion request) now use it instead of their own copies. So a leftover sandbox membership no longer blocks a delete, and it no longer stops a manager's rename reaching a single-organization person's account (the F-209 name rule). Test: `shared-membership.integration.test.ts`, which fails on the old count. Still open in (4), for the owner: deleting an account offboarded in another organization also clears that organization's staff link, since the account itself goes. Blocking it would leave anyone who ever worked at two organizations undeletable. Items (1), (2), (3) and (5) are unchanged.
**Update 2026-12-08 (fix/tenant-sandbox-gaps):** closed.
(1) Migration 166 drops the three `admin_write_*` policies; `members_select_*` already gives editors their draft reads, and `supabase/AGENTS.md` now says the post-reset `GRANT ALL` runs only as part of replaying the stream.
(2) Nothing left to sweep: 123 reached production by 2026-11-14, so every session moved into a sandbox before it has passed its 14-day limit, and `switch_org` refuses new ones.
(3) The clone leaves out staff linked to an internal account (`org-bound-references.integration.test.ts`).
(4) Decided as intended: deleting an account must unlink it wherever it was staff, since the account no longer exists; the other organization keeps the person's staff record and history, and refusing the delete would make anyone who ever worked at two organizations undeletable.
(5) 166's `validate_job_shift_override` keeps the row's organization and refuses a job or shift from another one (`migration-166-tenant-write-gaps.integration.test.ts`).
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): belongsElsewhere is used by delete-account and app-only-user routes with tests; later #1027 (b0f463754) closed the rest; ledger notes items closed 2026-12-08. (`1b52ceb07`, #846)

### F-222 [P2] closed - Id arrays aren't bound to the organization

**File:** `jobs.focus_area_ids, department_ids, applicable_shift_ids, eligible_role_ids, required_certification_ids`; `organization_roles.department_ids, required_certification_ids`; `certifications.department_ids`; `employees.role_ids, focus_area_ids`
**Found:** 2026-11-07 by /audit (scope: repairs of F-190 to F-198; lens: security, multi-tenancy)
**Why it matters:** Arrays can't carry a foreign key, so F-192's repair doesn't cover them, and an Admin can write the `jobs` arrays through PostgREST. The eligibility SQL that was read ignores foreign ids, but other readers weren't traced. `employees/manage/route.ts:115-117` showed no organization check by grep. Whether production holds a cross-organization value is unknown.
**Suggested fix:** Check production with a read-only query, then validate these on write as `validate_department_ids` does.
**Resolution:** Fixed in #733 (migration 146, applied to production 2026-11-30): the `jobs`, `organization_roles` and `certifications` id arrays are checked on write to name only rows of their own organization. A read-only production query found no existing cross-organization values. The ledger status was left behind when #733 merged and is corrected here.
**Update 2026-11-13 (re-check against dev):** narrower than written: employees' `role_ids` and `focus_area_ids` are validated by `validateStaffOrgReferences`, and employee writes are server-only (065). The `jobs`, `organization_roles` and `certifications` arrays are still unchecked.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 146 defines refuse-foreign-ids triggers on jobs, organization_roles and certifications (trg_jobs_refuse_foreign_ids etc.). (`346182344`, #733)

### F-223 [P3] closed - Approving a request inside a Test Sandbox is refused

**File:** `resolve_shift_request_unchecked` (`117:517`); `auto_approve_shift_request` (`030:1506`)
**Found:** 2026-11-07 while fixing F-212
**Why it matters:** Both compare the request with `caller_org_id()`, and a sandbox session's token still names the source organization, so a tester can't approve or reject a request there. Run on the stack at 126: `is_own_sandbox_org` answered true, and `resolve_shift_request` raised. It predates this work and leaks nothing. It only limits what Test Sandbox can rehearse.
**Suggested fix:** Replace both checks with `is_authorized_org` the next time those functions are rewritten. The first is about 1,400 lines, too much to copy for this alone.
**Update 2026-11-07 (review):** `shift-request-settlement.ts:47` swallows `auto_approve_shift_request`'s refusal as `reason: "error"`. Migration 126's `refuse_caller_outside_org` comment also says a Gridmaster is held by `refuse_gridmaster_outside_org`, which `change_user_role` doesn't call; that is F-201's gap, not a new one.
**Resolution:** Fixed on claude/sandbox-followups (2026-11-12), as suggested: migration 135 copies `resolve_shift_request_unchecked` (from 117) and `auto_approve_shift_request` (from 030) unchanged apart from their organization check, which now calls `is_authorized_org` (the session's organization or its own sandbox, NULL-safe). Every caller runs as the signed-in user, so no tokenless path loses access. The live test in `session-bound-functions.integration.test.ts` has the owner reject a sandbox request and another session refused.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 135 swaps the org check to is_authorized_org in resolve_shift_request_unchecked (line 75) and auto_approve_shift_request (line 1470). (`6e78f3a16`, #521)

### F-225 [P2] closed - A Super Admin keeps managing staff in a suspended organization

**File:** `apps/web/src/app/api/employees/shared.ts:130`; `packages/domain/src/billing.ts:99`
**Found:** 2026-11-07 by /audit (scope: repairs #397, #399, #401; lens: security)
**Why it matters:** `canManageEmployees` exempts Super Admins from `isLocked`, which is right for a billing lock but also covers an organization a Gridmaster suspended. Run through real HTTP: with the organization suspended, a live token created an invitation (200), while a route on `requireOrgPermissions` answered 403 for the same token. It predates this work.
**Suggested fix:** Refuse on `organization.suspended_at` in `canManageEmployees`, and keep the Super Admin exemption for billing only.
**Resolution:** Fixed on fix/route-permission-gaps (2026-11-13): `canManageEmployees` lets a Super Admin through a billing lock (to bring seats down) but not a suspension, matching `requireOrgPermissions`. Tested in `employees/shared.test.ts`: a suspended organization refuses its Super Admin, an `unpaid` one still admits them.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): employees/shared.ts canManageEmployees lets a Super Admin through a lock except reason suspended (superAdminPassesLock); shared.test.ts exists. (`f4b644c05`, #530)

### F-226 [P3] closed - `escapeLikePattern` leaves `*`, which PostgREST reads as `%`

**File:** `apps/web/src/features/employees/server/contact-conflicts.ts:16`; `apps/web/src/features/mobile/server/routes/people-contact-check.ts:14`; `features/employees/server/linked-email-repair.ts:126`
**Found:** 2026-11-07 by /audit (scope: repairs #397, #399, #401; lens: security, multi-tenancy)
**Why it matters:** Confirmed on the stack: `ilike.*a*` matched as a wildcard. The invitation route is safe because validation refuses `*`, but the mobile contact check doesn't validate its email, so a manager's `*@x.org` gets a false conflict and another employee's id, in their own organization only. Whether the repair job can see a `*` address depends on what Auth accepts, which wasn't checked.
**Suggested fix:** Escape `*` too, or compare `lower(email)` with `.eq`. Validate the email in the mobile check.
**Resolution:** Fixed on fix/p3-quick-wins (2026-11-13): `escapeLikePattern` escapes `*` too, so the contact check and the repair job can no longer send a wildcard. PostgREST maps every `*` to `%` without regard to the backslash, so an escaped `*` reaches Postgres as a literal `%`: an address that really contains `*` finds no match in the pre-flight (the unique index still refuses the save) rather than matching every address. The mobile contact check now applies the web check's rule (`z.string().trim().email()`) and skips the email lookup for an address it refuses, still answering the phone check. Tests in `contact-conflicts.test.ts` and `people-contact-check.test.ts` fail on the old code. The PostgREST mapping is from its source, not run on the stack.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): escapeLikePattern regex /[\\%_*]/g (contact-conflicts.ts:20) escapes the asterisk, used at the ilike call. (`1e820d709`, #534)

### F-229 [P3] closed - Someone suspended in their only organization can't accept an invitation to another

**File:** `sign_in_org_instead_of_default` (`127`); `apps/web/src/app/(app)/accept-invite/page.tsx:154`
**Found:** 2026-11-07 by /audit (scope: #405; lens: security, multi-tenancy)
**Why it matters:** The new membership doesn't exist until they accept, so the fallback finds nothing, the hook refuses them, and accepting needs a session. Traced, not run.
**Suggested fix:** Let an invitation's token carry them through acceptance without a session, or have the hook allow a session with no organization for this case.
**Resolution:** fixed 2026-12-01 (fix/locked-out-invitee-accepts). Owner decision (2026-12-01): the invitation link alone carries them through. When the sign-in on the invitation page is refused as suspended or disabled for an existing account, the page calls `/api/invitations/accept-while-locked-out`, and `accept_invitation_while_locked_out` (migration 152, service role only) accepts as the invited account. It refuses anyone who can still enter an organization (`SIGN_IN_TO_ACCEPT`, so they accept as usual) and any account disabled across the platform. The page then shows the usual success, and their next sign-in lands in the new organization through 127's fallback. Joining grants nothing until they sign in with their password. Tests: `migration-152-locked-out-invitee-accepts.integration.test.ts` (suspended, offboarded, still able to sign in, disabled, spent link, grants), the route's `route.test.ts` and the page's `page.test.tsx`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 152 and the /api/invitations/accept-while-locked-out route with route.test.ts exist. (`65864745a`, #809)

### F-230 [P2] closed - Android's tab layout drops the tab-level error boundary

**File:** `apps/mobile/app/(tabs)/_layout.android.tsx`; `apps/mobile/app/(tabs)/_layout.tsx:18` (`ErrorBoundary`)
**Found:** 2026-11-09 by /audit (scope: apps/mobile; lens: quality, platform divergence)
**Why it matters:** Expo Router takes a route's `ErrorBoundary` from the file it resolves, and on Android that is `_layout.android.tsx`, which exports none. A render error in any tab therefore reaches the root boundary on Android and replaces the whole app, where iOS shows "This tab ran into a problem" and keeps the providers alive, which is what the base file's comment promises. Found by comparing each platform file's exports with its base; it is the only mismatch among the 19 variants. The tab list itself (names, labels, order, role gates) is written three times, in the iOS, Android and web layouts, which is how the boundary was missed.
**Suggested fix:** Re-export `ErrorBoundary` from `_layout.android.tsx` (and `.web.tsx`). Then declare the tabs once (name, label, SF Symbol, Material icon, gate) in a shared module that each layout maps over, and add a test that every platform file exports what its base exports.
**Resolution:** Fixed on feature/56d-platform-consolidation (step 1, 2026-11-09): the tabs are declared once in `src/shared/navigation/app-tabs.ts`, every tab layout maps over it, and each re-exports `TabsErrorBoundary` from a shared module (a re-export from `./_layout` resolves to the Android file itself on Android). `platform-variants.test.ts` fails when any platform file exports less than its base, and failed on the old Android layout. On an Android 17 emulator a thrown render in Profile shows the tab error screen.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): _layout.android.tsx:7 re-exports TabsErrorBoundary as ErrorBoundary from a shared module; apps/mobile/src/shared/platform-variants.test.ts exists. (`b56327d07`, #455)

### F-231 [P2] closed - Unit tests run the web fallbacks, so the iOS and Android code that ships is untested

**File:** `apps/mobile/vitest.config.mts` (resolves base files under the react-native-web shim); `apps/mobile/src/shared/components/ConfirmationModal.native.tsx`, `BottomSheetModal.native.tsx` and the 16 other `.ios`, `.android` and `.native` files
**Found:** 2026-11-09 by /audit (scope: apps/mobile; lens: quality, platform divergence)
**Why it matters:** Vitest resolves `ConfirmationModal.tsx`, the drawn card, so `ConfirmationModal.test.tsx` proves pending, duplicate-confirm and in-place error behaviour that no phone shows. On a device every word-only confirmation is `Alert.alert`, which closes when answered and reports a failure as a second alert with Try again. None of the 18 platform files (1,794 lines, every sheet, confirmation, toast, segmented switch and tab strip) has a test, and only `top-level-stack.ios.test.tsx` runs as a platform. A change to a shared primitive can pass every test and break both apps.
**Suggested fix:** Add Vitest projects for `ios` and `android` that put `.ios.tsx` or `.android.tsx`, then `.native.tsx`, ahead of `.tsx` in `resolve.extensions` and set `Platform.OS`, and run the primitives' tests in all three. Start with `ConfirmationModal.native.tsx`: move its button and message building into a pure, tested function.
**Resolution:** Fixed on feature/56d-platform-consolidation (steps 3 to 13, 2026-11-09), by removing most of what the tests could not reach rather than by adding iOS and Android Vitest projects: 13 platform files are folded into shared controls, so Vitest runs the code both phones ship for them. The five platform files left are tested directly: `ConfirmationModal.native.test.tsx` imports the native file with `Alert` mocked (cancel, destructive, a second action, dismiss as cancel, a failure as Try again, shown again on reopen), and the alert's buttons and message and the native sheet's opening size are pure tested functions (`confirmation-alert.ts`, `sheet-open-size.ts`); each test fails when its behavior is broken on purpose. Not done: a render test of `BottomSheetModal.native` through an `@expo/ui` shim.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): ConfirmationModal.native.test.tsx, confirmation-alert.ts and sheet-open-size.ts exist as described; the resolution states the BottomSheetModal.native render test was not done, which does not change the narrowed claim. (`b56327d07`, #455)

### F-232 [P3] closed - Screens build platform-specific navigation bar buttons themselves

**File:** `apps/mobile/src/features/notifications/screens/NotificationsScreen.tsx:498-524` (`MarkAllReadBarAction`); `apps/mobile/src/features/people/components/PeopleHeaderActions.tsx:20-36`
**Found:** 2026-11-09 by /audit (scope: apps/mobile; lens: quality, platform divergence)
**Why it matters:** `HeaderTextBarAction`, `HeaderFilterAction` and `EditBarActions` keep the iOS and Android forms of a bar button in `shared/navigation`, but these two screens call `Stack.Toolbar` and `useToolbarIcon` directly and branch on `Platform.OS` (words on iOS, a Material icon on Android, waiting for the Android image). The next screen with a bar button will copy one of them.
**Suggested fix:** A shared `HeaderBarAction({ label, sfSymbol, materialIcon, placement, onPress })` that holds the platform choice and the image wait, used by both screens.
**Resolution:** Fixed on feature/56d-platform-consolidation (step 2, 2026-11-09): `HeaderBarAction` in `shared/navigation` holds the platform choice (words or the SF Symbol on iOS, the Material icon on Android once its image exists), and Mark all read and Add person use it. Neither screen imports `Platform` or `Stack.Toolbar`, and no file under `src/features` names `Stack.Toolbar`. Tested in `HeaderBarAction.test.tsx`; seen on the iOS Simulator and an Android 17 emulator.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): HeaderBarAction.tsx in shared/navigation holds the Platform.OS choice and is used by PeopleHeaderActions and PersonDetailScreen; NotificationsScreen has no Platform or Stack.Toolbar. Stack.Toolbar now appears only in SideColumnAlertsBar (Duo side column, #657), a later deliberate use, so the resolution's 'no file names Stack.Toolbar' is no longer literal but the defect is gone. (`b56327d07`, #455)

### F-233 [P3] closed - A searchable screen has to know where each platform draws its search field

**File:** `apps/mobile/app/_layout.tsx:48-56, 162` (`ALERTS_SEARCH_BAR`); `apps/mobile/src/features/people/screens/PeopleScreen.tsx:707-713` (`headerGap`)
**Found:** 2026-11-09 by /audit (scope: apps/mobile; lens: quality, platform divergence)
**Why it matters:** `ScreenSearch` hides the iOS bar against Android's docked field, but Alerts repeats its placeholder and an iOS check in the root layout (the route needs the bar before the push, or iOS 26 draws it over the title), and People adds a gap under the field on Android only. Each new searchable screen has to rediscover both.
**Suggested fix:** Export a `screenSearchRouteOptions(placeholder)` from `ScreenSearch` for the route, and give the Android field its own bottom spacing so screens set none.
**Resolution:** Fixed on feature/56d-platform-consolidation (step 11, 2026-11-09): `ScreenSearch` is `Stack.SearchBar` on both phones (the app-bar search action on Android, in DubGrid's colors), its `.android` docked bar is deleted, and it exports `screenSearchRouteOptions(placeholder, colors)` and `ALERTS_SEARCH_PLACEHOLDER` for the Alerts route, so no screen or layout repeats the placeholder or checks the platform. People's Android-only gap is gone. Seen filtering and clearing on an Android 17 emulator and unchanged on iOS 26.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): ScreenSearch.tsx exports screenSearchRouteOptions and requests/_layout.tsx uses it; the Android-only headerGap is now conditional on requests, not platform. The Alerts search was later removed by item 63 (#928), so the root-layout ALERTS_SEARCH duplication no longer exists. (`b56327d07`, #455)

### F-234 [P3] closed - Small platform duplications outside the primitives

**File:** `keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}` in `Screen.tsx:347, 382`, `BottomSheetModalDrawn.tsx:315` and `features/auth/components/AuthShell.tsx:74`; inline prop types in `SelectionCheck.{ios,android}.tsx` and `SelectionCheckbox.ios.tsx`
**Found:** 2026-11-09 by /audit (scope: apps/mobile; lens: quality, platform divergence)
**Why it matters:** The keyboard rule is copied four times, one in a feature. The selection controls repeat their props in each platform file, where every other variant set shares a `.types.ts`, so their signatures can drift without a type error.
**Suggested fix:** One `KEYBOARD_DISMISS_MODE` constant in `screen-layout.ts`, and `SelectionCheck.types.ts` and `SelectionCheckbox.types.ts` like the other variants.
**Resolution:** Fixed on feature/56d-platform-consolidation (steps 4 and 14, 2026-11-09): one `KEYBOARD_DISMISS_MODE` in `src/shared/components/keyboard-dismiss.ts` serves `Screen`, the drawn sheet and `AuthShell`; the selection controls are single files, so their props can no longer drift. A monospace token and `features/profile/lib/device-copy.ts` took the remaining screen checks, and `design/no-platform-branch-in-mobile-ui` keeps `Platform.OS`, `Platform.select`, `Platform.Version` and platform-suffixed files out of `app/` and feature screens and components.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): keyboard-dismiss.ts defines KEYBOARD_DISMISS_MODE, imported by Screen.tsx, BottomSheetModalDrawn.tsx and AuthShell.tsx; no inline keyboardDismissMode Platform ternary remains, and SelectionCheck and SelectionCheckbox are single files. (`b56327d07`, #455)

### F-235 [P3] closed - Writing a draft cell answers two job questions before checking who is asking

**File:** `supabase/migrations/130_archived_jobs_stay_on_history.sql:91-105` (`write_schedule_cell_snapshot`)
**Found:** 2026-11-09 by /audit (scope: re-review of F-194 and F-224; lens: security, multi-tenancy)
**Why it matters:** `authenticated` can call the wrapper, and it runs `adds_shift_without_job` and `adds_archived_job` with owner rights before `write_schedule_cell_snapshot_any_kind` checks the caller. A signed-in user of any organization can pass another organization's id and a job id and read from the error whether that job is archived, or whether that organization has shifts without a job turned off. It writes nothing and reveals booleans only; job ids are sequential. `volunteer_for_open_shift` runs `refuse_caller_outside_org` first and is not affected. Traced and the grant confirmed on a local stack; not called cross-organization.
**Suggested fix:** Call `refuse_caller_outside_org(p_org_id)` (or the permission check) at the top of the wrapper, before the two job checks, in the next migration that touches it.
**Resolution:** Fixed on fix/draft-write-checks-caller-first (2026-11-30). Migration 148 re-creates `write_schedule_cell_snapshot` with `refuse_caller_outside_org(p_org_id)` first, before `adds_shift_without_job` and `adds_archived_job`; the body is otherwise 130's, and the service role and Gridmasters pass that check as before. A live test archives another organization's job and has a caller signed in elsewhere write a cell with it: before 148 the error named the archived job, after it the caller is refused (42501).
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 148 line 38 calls refuse_caller_outside_org(p_org_id) before adds_shift_without_job/adds_archived_job (lines 46,50); no later migration redefines write_schedule_cell_snapshot, and migration-148 integration test exists. (`b85daa663`, #763)

### F-236 [P3] closed - Two Access suspended answers can show the wrong end date or none

**File:** `apps/web/src/app/api/auth/organizations/route.ts:75-79`; the access token hook (`supabase/migrations/128_web_session_idle_limit.sql:213-221`)
**Found:** 2026-11-09 by /audit (scope: re-review of F-224; lens: security, multi-tenancy)
**Why it matters:** Switching organization into one that suspended you answers `ACCOUNT_SUSPENDED` without `suspendedUntil`, though F-224's resolution says the route returns the date. And someone suspended at this address and in every other organization is refused with the date from their default organization's staff row, not this one's. Neither grants access; both can tell the person the wrong day. Read in code, not run.
**Suggested fix:** Return `suspendedUntil` from the switch route as the login route does, and have the hook name the date of the organization it refused for.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** still open. The hook can't know which organization the person asked for, so the login route should look up that organization's `suspended_until` itself.
**Update 2026-11-13 (fix/p3-quick-wins):** the switch half is fixed: `POST /api/auth/organizations` answers `suspendedUntil` for the organization being switched into, read from `switch_org`'s refusal, which since 127 names that organization's end date (the way the login route reads it); no extra query. `route.test.ts` covers it and fails on the old code. The web switcher doesn't show the date yet. Still open: the sign-in half, where the hook names the default organization's date; the login route, which should look up the requested organization's `suspended_until` itself, was out of this batch's reach.
**Update 2026-12-01 (fix/sign-in-suspension-date):** the sign-in half is fixed. When the token hook refuses a suspended person, the login route reads the suspension of the organization at the address being signed in to (its suspended staff row whose email matches, 022 keeps it on the login email) and answers that organization's end date, or none when that suspension has no end; elsewhere, or when it can't be read, it keeps the hook's date. `route.test.ts` covers it and fails on the old code, which answered the default organization's date.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): organizations/route.ts:78-83 returns suspendedUntil from the switch refusal (#534, 1e820d709) and login/route.ts:248-261 reads the signed-in organization's suspended_until (#782); both route.test.ts files assert suspendedUntil. (`158b783e9`, #782)

### F-237 [P2] closed - The People filter sheet doesn't open on Android

**File:** `apps/mobile/src/shared/navigation/HeaderFilterAction.tsx:30`; `apps/mobile/src/shared/components/BottomSheetModal.native.tsx` (Android path); `apps/mobile/src/features/people/screens/PeopleScreen.tsx:711`
**Found:** 2026-11-10 while restoring the native segmented switch
**Why it matters:** On the Android emulator, tapping People's Filter calls `onPress` (logged) and sets the sheet visible, but no sheet appears and nothing is logged. It happens with the drawn switch and the native one, and with People's search action removed from the bar, so neither causes it. iOS opens the same sheet. Only the emulator's development build was tried, not a release build or a phone, and other native sheets on Android weren't checked.
**Suggested fix:** Check whether any `BottomSheetModal.native` sheet opens on Android, then whether 56d's `sheetOpenSize` refactor changed the Android first render (it now reads `androidResizableRef` before setting it).
**Update 2026-11-13 (re-check against dev):** still unknown. Nothing since 2026-11-10 changed `HeaderFilterAction` or `sheet-open-size.ts`, and #506's People filter change wasn't run on Android.
**Resolution:** Fixed on fix/android-people-filter-sheet (2026-11-14). The sheet was never the problem: People is the only screen that renders sheets inside a list (`Screen` with `list`), where they sit in the `FlatList` header. Android's `FlatList` defaults `removeClippedSubviews` to true, and `@expo/ui`'s Android sheet mounts a zero-height Compose host at the header's top edge (padding 0), which the clipping pass treats as off screen and detaches, so the Material sheet never composes. `Screen` now passes `removeClippedSubviews={false}` in list mode, which covers People's other sheets too; `Screen.test.tsx` asserts it. Reproduced on the Pixel 10 Pro XL emulator with the 2026-11-10 release build (Filter does nothing), then the same native build with today's JS and the fix opens Filter staff. Not run on a phone.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Screen.tsx:441 passes removeClippedSubviews={false} in list mode with the F-237 comment, and Screen.test.tsx:426 asserts data-remove-clipped-subviews is false. Android device behavior was shown only on an emulator per resolution, but the code cause and guard hold. (`8e0713213`, #563)

### F-241 [P2] closed - The mobile admin dashboard ignores Dashboard: View

**File:** `packages/mobile-api-core/src/dashboard.ts:604`; `apps/web/src/features/mobile/server/routes/dashboard.ts:83`
**Found:** 2026-11-10 by /audit (scope: admin permissions; lens: security)
**Why it matters:** It checks only that the caller is an Admin or Super Admin, while web's `/api/dashboard/analytics` requires `canViewDashboardAnalytics`. An Admin with every view off still gets org-wide coverage, every shift request in the range, publish history and staff hours on the phone. The comment assumes approvals default on; `ADMIN_DEFAULT_PERMS` has them off.
**Suggested fix:** Require the resolved `canViewDashboardAnalytics` (and per-section keys where web has them), and add a contract test that web and mobile refuse the same Admin.
**Resolution:** Fixed on fix/mobile-dashboard-permissions (2026-11-13), section by section rather than by refusing the dashboard, since web shows every Admin its dashboard and gates cards one at a time. The loader now takes the resolved permissions (`resolveDashboardSections`): pending approvals and the queue need `canApproveShiftRequests`, publishes in the activity feed need `canViewDashboardAnalytics`, sign-ups need `canManageEmployees`, and drafts (the draft summary, and drafts counted in coverage, open shifts and staff hours) need `canEditShifts`; without it the coverage summary reads published cells only. Request events cover the whole organization only for someone who can approve, edit shifts or edit staff, otherwise their own requests and open pickups, as web's request list does. Coverage, open shifts and staff hours stay for every Admin, as on web, where the schedule is always readable. A Super Admin keeps everything. The app hides the approvals card and figure for an Admin who can't approve, reading the bootstrap's permissions. Tests in `dashboard.test.ts` (package and route), `data.test.ts`, `DashboardHeroCard.test.tsx` and `AdminHomeScreen.test.tsx`; the package tests fail against the old loader. Not run on a device.
**Update 2026-11-13 (re-check against dev):** still open. Use the resolved `canViewDashboardAnalytics`, not the stored key.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): packages/mobile-api-core/src/dashboard.ts:68 resolveDashboardSections gates approvals, publishHistory (canViewDashboardAnalytics), sign-ups and drafts by resolved permissions and is applied at line 671. (`8d2ed12ce`, #532)

### F-242 [P2] closed - A non-approver Admin may get a request approved, and published, in an approver's name

**File:** `create_shift_request_unguarded` (099:98), `claim_shift_request` and `volunteer_for_open_shift` (130), `auto_approve_shift_request` (030:44-66); `apps/web/src/app/api/schedule/requests/route.ts:199`
**Found:** 2026-11-10 by /audit (scope: admin permissions; lens: security)
**Why it matters:** The database lets any Admin act for another employee with no permission key; the route narrows it to Schedule or Staff edit, but PostgREST calls skip the route. An Admin without approve or publish rights could file a call-off as an approver's employee row, and auto-approval would then publish it as that approver. Traced by a subagent, not run.
**Suggested fix:** Confirm on the stack. If it holds, require `canEditShifts` or `canManageEmployees` in the SQL for acting on someone else, and never auto-approve a request that someone other than the requester filed.
**Resolution:** Confirmed by reading dev on 2026-11-28: an Admin with only Edit shifts (through the route) or with no permission key at all (straight to PostgREST) could file a call-off for an approver, and `auto_approve_shift_request` then approved and published it with the approver's rights. Fixed on fix/approver-rights-own-action by migration 144. `create_shift_request`, `volunteer_for_open_shift`, `claim_shift_request` and `respond_to_shift_request` refuse acting for another employee without Edit shifts or Manage staff, as the routes do. Each request records `filed_by_user_id`, and auto-approval uses an approver's rights only when the approver is the caller or the requester who filed it; the branch that used a target's rights when someone else called is gone. `migration-144-approver-rights-own-action.integration.test.ts` covers the refusal, an Admin's call-off for an approver staying in the queue, an approver's own call-off still approving at once, and the system filing nothing.
**Update 2026-11-13 (re-check against dev):** still unverified. Request functions were rewritten since (121, 126, 129, 135); start any fix from those.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 144 adds shift_requests.filed_by_user_id and redefines create/volunteer/claim/respond/auto_approve; later create_shift_request_unguarded (163:48-49) still requires canEditShifts or canManageEmployees, and no later migration redefines auto_approve_shift_request. migration-144 integration test exists (not run, needs DB). (`265fdce26`)

### F-246 [P3] closed - Permission counts and change summaries disagree with the editor

**File:** `apps/web/src/components/staff-detail/PersonInfoCards.tsx:177, 191`; `access-management.ts:53-63` (`formatAdminPermissionsSummary`); `admin-permission-count.ts`; `access/route.ts:400` and `notifications/server/events.ts:1278`
**Found:** 2026-11-10 by /audit (scope: admin permissions; lens: UX, quality)
**Why it matters:** Seen locally for the same Admin: the Access card reads "24 of 25" (raw stored keys, a total no Admin can reach) while the editor reads "16 of 16 turned on". The save review says "10 permissions enabled → 12", not which areas changed, so granting Staff: Edit looks like granting Reports. For a first edit of a `NULL` set, the alert, email and activity log list every standard permission as newly added.
**Suggested fix:** Count with `countPermissionLevels` everywhere, list each flipped area and level in the review and alert ("Staff: Edit on"), diff against `buildInitialPermissions(before)`, and remove the unused raw counter.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** the mobile count and the NULL first-edit diff are fixed (131). The web Access card's raw count, the review summary and alert diffs by raw key remain; drop the unused `adminPermissionCount` contract field.
**Update 2026-12-01 (fix/permission-levels-everywhere):** fixed. `@dubgrid/authz` lists the levels the editor shows (`permissionLevels`, which `countPermissionLevels` now counts), so the web Access card reads "16 of 16" as the editor does, and the save review names each level the save turns on or off under Before and After ("Staff: Edit: Off" then "On"), compared from the defaults the editor showed for a never-saved set; removing Admin keeps the summary. Alerts already name each change by its editor level ("Staff: Edit"), keys sharing a level collapse into one, and 131 fixed the first-edit diff, so they are unchanged. `adminPermissionCount` stays in the mobile contract: the app no longer reads it, but builds already installed may still parse it. Tests: `access-management.test.ts`, `permission-modules.test.ts`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): authz permission-modules.ts exports permissionLevels/countPermissionLevels and PersonInfoCards.tsx:180 counts with countPermissionLevels(buildInitialPermissions(...)), matching the editor. (`9a42bf827`, #783)

### F-247 [P3] closed - The editor hides the Recurring dependency, mobile shows no notes, and Select all grants Staff: Edit unchecked

**File:** `apps/web/src/components/PermissionsEditor.tsx:177, 282-288`; `apps/mobile/src/features/people/components/PermissionsSheet.tsx:97, 178-183`
**Found:** 2026-11-10 by /audit (scope: admin permissions; lens: UX)
**Why it matters:** `impliedNote ?? mod.note` replaces "Applying to the grid and creating series also need Schedule: Edit." with "Included with Edit." whenever Recurring Edit is on, which is the default (seen locally). The phone sheet shows neither note, so "Included" and "Off" come with no reason, and swiping it down discards edits without asking. Select all turns on every switch, Staff: Edit included, in one click.
**Suggested fix:** Show both lines, warn inline when Recurring Edit is on without Schedule Edit, render notes on mobile, prompt before discarding, and leave Staff: Edit out of Select all (or confirm it).
**Resolution:**
**Update 2026-11-28 (fix/permission-notes-both-platforms):** the notes are fixed: `permissionModuleNotes` (authz) returns what another switch grants a row and the row's own note, both shown on web and now in the app's Permissions sheet, so "Included with Edit." no longer hides Recurring's need for Schedule: Edit. Select all stays as it is (owner, 2026-11-28): saving shows the review of every change and, with F-249, asks for fresh proof before any permission turns on. Staff: Edit cannot create or change a Super Admin: roles, permissions and invitations above User need a Super Admin or Gridmaster, and `change_user_role` refuses an Admin touching an Admin or Super Admin.
**Update 2026-11-13 (re-check against dev):** the mobile sheet now asks before discarding (#469). The hidden Recurring note, notes on mobile and Select all granting Staff: Edit remain.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): permissionModuleNotes in authz is used by web PermissionsEditor.tsx:185 and mobile PermissionsSheet.tsx:207; Select all left as is by owner decision with fresh-proof gate from F-249 covering the grant. (`231941370`)

### F-248 [P3] closed - Permission alerts and the activity log use a second, hardcoded vocabulary

**File:** `permission-labels.ts:18-23` (`PERMISSION_LABELS`)
**Found:** 2026-11-10 by /audit (scope: admin permissions; lens: quality, UX)
**Why it matters:** Alerts, email and the activity log say "Manage schedule areas" and "Manage repeating shifts", which match neither the editor's rows nor the organization's own term for focus areas (a standards rule).
**Suggested fix:** Derive these labels from `PERMISSION_MODULES` and the organization's labels.
**Resolution:** Fixed on fix/p3-quick-wins (2026-11-13): `PERMISSION_LABELS` is built from `PERMISSION_MODULES`, naming each flag by the editor row and level that sets it ("Staff: Edit", "Departments & labels: View"), with the three flags no row shows named the same way (Schedule: View, Staff: View, Organization settings: Edit). Several flags share a level, so the alert, email, activity log, access summary and Gridmaster card list each level once, and the alert reads "turned on Reports: View, and turned off Schedule: Edit". The row titles name no organization term (the focus-area term appears only in a row's description), and these callers don't hold the organization's labels, so nothing is customized per organization. Tested in `permission-labels.test.ts` and `audit-registry.test.ts`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): permission-labels.ts builds PERMISSION_LABELS from PERMISSION_MODULES (line 15 loop, line 31) with permission-labels.test.ts present. (`1e820d709`, #534)

### F-249 [P3] closed - Super Admins grant Super Admin and change permissions without fresh proof

**File:** `apps/web/src/app/api/organizations/access/route.ts:300-303`; `change_user_role` (053:95)
**Found:** 2026-11-10 by /audit (scope: admin permissions; lens: security)
**Why it matters:** Fresh proof is required only of a Gridmaster. A stolen or left-open Super Admin session can mint another Super Admin (who then holds billing and can change the original's role) with no password or code. Step-up already guards credential changes and exports; granting authority is the same class.
**Suggested fix:** Require `requireSensitiveActionAuth` for any role change and any permission change that turns a switch on; the client already runs these through `useStepUpAction`.
**Resolution:** Fixed on fix/authority-grants-need-fresh-proof (2026-11-28). Changing a joined member's role, or saving permissions that turn any switch on (`grantsAdminPermission` in `@dubgrid/authz`, which reads both sides as an editor would), needs fresh proof from anyone, not only a Gridmaster: `PATCH /api/organizations/access` on web, and the app's `people/[id]/permissions`, `people/[id]/org-role`, `people/[id]/management-access` and `management-users/[id]` routes. Turning switches off and editing administrative teams need none. The web screen already ran these through `useStepUpAction`; the app's person screen and roster actions now run them through `useMobileStepUpAction`, hiding their sheet while the identity check is up as Move email does. Route tests cover the refusal on each route and that turning a switch off asks nothing. Still without fresh proof: a Super Admin creating or replacing a pending invitation at Super Admin, which grants nothing until accepted.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): access/route.ts:307-309 calls requireSensitiveActionAuth when grantsAdminPermission(current,next), plus line 475 for role changes; mobile person-permissions.ts:88 gates on grantsAdminPermission too. (`779bd7410`)

### F-250 [P3] closed - The server never applies the impersonation narrowing the app shows

**File:** `apps/web/src/app/api/shared/permissions.ts:563-567`; `packages/authz/src/index.ts:109-121`
**Found:** 2026-11-10 by /audit (scope: admin permissions; lens: security)
**Why it matters:** `buildPermissionContext` turns off staff, settings, approvals and notes while a Gridmaster impersonates, but `requireOrgPermissions` never passes `isImpersonating`, so routes grant all of it and only the client hides it. Part of F-201's gap.
**Suggested fix:** Pass the impersonation state into the resolver in `requireOrgPermissions` and the mobile auth context, with F-201.
**Resolution:**
**Update 2026-11-13 (re-check against dev):** owner decision (2026-11-13): impersonating never narrows a Gridmaster's powers. Remove the narrowing from `buildPermissionContext` rather than applying it on the server, and remove the dead `skip: isImpersonating` branch in the requests route.
**Resolution:** Fixed on fix/impersonation-keeps-powers (2026-11-13), as decided: `buildPermissionContext` no longer turns off staff, settings, approvals, notes, user management or admin-permission editing while impersonating, so the app shows what the role can do and `isImpersonating` only marks the session. The dead `skip` option is gone from `settleShiftRequestAfterTransition` and the requests route; `auto_approve_shift_request` still never auto-approves for a Gridmaster (135), so "It's sent for approval" stays true.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): packages/authz buildPermissionContext no longer narrows anything on isImpersonating (it only records the flag at line 136) and the requests route no longer passes a skip option. (`d196127d5`, #548)

### F-251 [P3] closed - `departments.permissions` is written from client input and read by nothing

**File:** `supabase/migrations/001_schema.sql:257-262`; `apps/web/src/app/api/settings/config/route.ts:2406`; `apps/web/src/lib/db/employees.ts:71`
**Found:** 2026-11-10 by /audit (scope: admin permissions; lens: quality)
**Why it matters:** The column's comment still says it "defines what members can do", the settings route stores whatever the client sends, and nothing reads it. A future change that trusts it would grant permissions from data anyone with Departments: Edit can write. Beside the Access card's "Administrative Teams" line, it also suggests teams grant something.
**Suggested fix:** Drop the column (or at least stop writing it and fix the comment) in a forward migration.
**Resolution:** Fixed on fix/draft-write-checks-caller-first (2026-11-30), taking the smaller option. Neither department writer (`settings/config` saveDepartments and `lib/db/employees.ts`) stores the client's `permissions` any more, and `departmentChanged` no longer compares it, so nothing a client sends lands in the column. Migration 148 replaces the column's comment with one saying it is unused and grants nothing. The column itself stays: dropping it is a destructive change for no gain while nothing reads it.
**Update 2026-11-13 (re-check against dev):** still open; the `mgmt_permissions_only` CHECK constraint goes with the column.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Neither lib/db/employees.ts nor settings/config route writes department permissions any longer, and migration 148 comments the column as unused (lines 64-65). Column intentionally retained. (`b85daa663`, #763)

### F-252 [P3] closed - The mobile requests list still colors a requester's avatar from their id

**File:** `apps/mobile/src/features/schedule/components/MyScheduleSections.tsx:1874`
**Found:** 2026-12-03 by /audit (scope: current; lens: all) during fix/avatar-palette-b2
**Why it matters:** Every other avatar now uses the person's stored, balanced color, but the requests list hashes `requesterEmpId`, because the shift-request payload carries no color. The same person can show one color on People and another on their request.
**Suggested fix:** Add the requester's (and target's) `avatar_color` to the shift-request embeds in `packages/data-access/src/mobile.ts` and an optional field on `mobileShiftRequestSchema`, then pass it here.
**Resolution:** Fixed on fix/request-avatar-colors (2026-12-08): the mobile shift-request reads embed each person's `avatar_color`, the payload carries `requesterAvatarColor` and `targetAvatarColor` (optional, so older servers still parse), and `RequestWho` passes the stored color to `getAvatarTone` on Home, My schedule and Requests. `data.test.ts` covers the mapping.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): MyScheduleSections.tsx:1631 and 1812 pass request.requesterAvatarColor to the avatar, carried by the mobile request payload. (`834345394`, #1011)

### F-253 [P1] closed - Publishing a period with old drafts rewrites past published days without a correction

**File:** `supabase/migrations/161_day_staffing_needs.sql:352` (`publish_schedule_unguarded`); `apps/web/src/app/api/shifts/publish/route.ts`; `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx` (DraftBanner shown on `canEditShifts && hasUnpublishedChanges`, ~10075, regardless of `periodPassed`, ~7364)
**Found:** 2026-12-07 by /audit (scope: full; lens: all)
**Why it matters:** Past days change only through Correct this day: a typed reason, the 14-day Admin limit, no staff alert, a Corrected mark (item 53). `write_schedule_cell_snapshot` refuses new past drafts (111), but drafts written while a day was still ahead stay in the table once it passes, and the publish function has no `org_today()` guard. Reproduced on calmhaven as qa-admin: "Drafts in 2 other pay periods" links to 10/25 - 11/7, a wholly past period, which shows the draft banner ("6 new, 16 removed") with Publish enabled. In a rolled-back transaction `publish_schedule_unguarded(calmhaven, '2026-10-25', '2026-11-07', qa-admin)` succeeded with change_count 22 and left 0 past drafts, rewriting published days 4-6 weeks old with no reason, no Corrected mark, past the 14-day limit, and with ordinary publish alerts. The everyday path: an edit for tomorrow left unpublished becomes a past draft overnight.
**Suggested fix:** In `publish_schedule_unguarded` (forward migration), skip or refuse draft rows dated before `org_today()` and report how many were left; mirror it in the publish route. In the grid, a period (or the past part of one) offers only Discard for past drafts, with a pointer to Correct this day, and the out-of-window banner leaves past-only periods out or labels them as drafts to discard.
**Resolution:** Fixed on fix/publish-never-rewrites-past-days (2026-12-07): migration 164 makes `publish_schedule` refuse a period that has wholly passed and, for one that starts before today, discard the drafts on the days before today and publish from today on. The publish route checks the organization's today first (409 for a past period), summarizes, records notes and audits only the days it publishes, and reports how many past changes it discarded; the toast says so. On a past period the draft banner keeps Discard and disables Publish with a hint pointing to Correct this day. Tested in `migration-164-publish-never-rewrites-past-days.integration.test.ts` and the publish route tests. Closed 2026-12-08 by /audit (scope: F-253 repair, `da97704e7`; lens: all): `publish_schedule` (164) refuses a wholly past period and discards drafts before `org_today()` (cells, notes and staffing needs, every author) before calling `publish_schedule_unguarded`, which only `service_role` can execute and whose one other caller, `clear_schedule_for_departed_employee`, publishes only days from today on. The publish route, the only caller of the RPC, checks the organization's today first (409) and publishes from today on; the draft banner disables Publish on a past period. The migration-164 and publish route tests pass (14 of 14 with F-261's). The repair's confirmation count is F-269.

### F-254 [P2] closed - Dashboard Overtime watch counts weeks from the period's first day, not Sunday to Saturday

**File:** `apps/web/src/lib/dashboard-stats.ts:203-255` (`computeEmployeeWeeklyHours`); `apps/web/src/components/dashboard/DashboardView.tsx:177-191, 296-317`; `apps/web/src/components/dashboard/AdminDashboard.tsx:146`
**Found:** 2026-12-07 by /audit (scope: full; lens: all)
**Why it matters:** The product's work week is Sunday to Saturday (items 49 and 60). The dashboard cuts the period's days into 7-day chunks from its first day: Month starts on the 1st (the last chunk is 2-3 days), and 2 Weeks follows the pay period start, so a person over 40 hours in a real week can be missed and one who isn't can be listed. The card's subtitle "Staff over 40h these 2 weeks" also reads as a 2-week total while the rows show one week's overtime (K. Crawford listed at 76.5h with "+2.5h OT"). `computePeriodHours` in `lib/staff-detail-stats.ts:328` already buckets by Sunday correctly.
**Suggested fix:** Bucket hours by the Sunday week start (reuse the `computePeriodHours` approach or the shared work-limits counter), counting a week cut by the period edge from schedule data outside it, and word the subtitle "over 40h in a week".
**Resolution:** Fixed on fix/dashboard-weeks-and-urgency (2026-12-07): `computeEmployeeWeeklyHours` measures overtime per Sunday-to-Saturday week the period touches, counting a cut week's days outside the period from the loaded shifts; the dashboard now loads through the Saturday of the period's last week and passes every loaded day; both overtime cards read "Staff over 40h in a week". The mobile dashboard already asks for one Sunday-to-Saturday week, so it was right. Tested in `dashboard-metrics.test.ts` (50 hours across two weeks isn't overtime; a cut week counts its days before the period) and `dashboardQueries.test.ts`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): computeEmployeeWeeklyHours in dashboard-stats.ts:224-235 buckets overtime per Sunday-to-Saturday week via getScheduleWeekStartDate, counting days outside the period; dashboard-metrics.test.ts exists. Fix commit not isolated by pickaxe (history shows only the baseline snapshot), so SHA is the nearest touching commit; verified in current code. (`2a5fbc534`, #1002)

### F-255 [P2] closed - Status changes run a day late for Hawaii and Alaska organizations

**File:** `apps/web/vercel.json:14` (`"0 8 * * *"`); `apps/web/src/app/api/cron/return-from-away/route.ts:22-23, 176-178`; `apps/web/src/lib/timezones.ts:14-15`
**Found:** 2026-12-07 by /audit (scope: full; lens: all)
**Why it matters:** The daily status job runs at 08:00 UTC on the stated assumption that this "lands just after midnight across US timezones", and each change is filtered by its organization's today. Organizations can pick Pacific/Honolulu and America/Anchorage, where 08:00 UTC is 22:00 or 23:00 the previous day, so planned Away starts, last-day offboards, suspension starts and ends, planned returns and Away returns all happen a day late there. A planned suspension leaves sign-in open an extra day; an Away person returns a day late to the grid and seat count.
**Suggested fix:** Run the job at 10:00 UTC (00:00 in Honolulu), or hourly since it is idempotent per org day, and fix the route comment.
**Resolution:** Fixed on fix/small-audit-fixes (2026-12-07): the daily status job runs at 10:05 UTC, just after midnight in Honolulu, the westernmost US timezone, so every US organization is on the day its changes are due. Vercel's daily schedule allows one time; an hourly run is the follow-up if organizations outside the US arrive.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): apps/web/vercel.json schedules /api/cron/return-from-away at '5 10 * * *' (just after midnight in Honolulu). Fix commit not isolated by pickaxe; verified in current config. (`f6875f66e`, #1005)

### F-256 [P3] closed - The shift editor shows hours with the unpaid break included; every other surface subtracts it

**File:** `apps/web/src/components/PillTimeEditor.tsx:60-69` (`durationText` via `calcTimeDuration`, `apps/web/src/lib/utils.ts:191-201`)
**Found:** 2026-12-07 by /audit (scope: full; lens: all)
**Why it matters:** The editor reads "Standard shift time 7:00 AM - 3:30 PM (8h 30m)" and gives custom times the same gross length, while the grid hover card, Settings (`calcNetDuration`), hours and reports subtract `break_minutes` and show "8 hrs" for the same shift. A scheduler sizing a custom time against the 40-hour limit sees a different number than the warning uses.
**Suggested fix:** Pass the shift's `breakMinutes` into `durationText` and show net hours (optionally "8h, 30m break").
**Resolution:** Fixed on fix/small-audit-fixes (2026-12-07): `calcTimeDuration` takes an optional break, and the shift editor passes each shift's `breakMinutes` from the same resolver the panel's hours use, so 7:00 AM - 3:30 PM with a 30-minute break reads 8h, as the hover card and reports do. Tested in `calc-time-duration.test.ts`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): PillTimeEditor.tsx durationText takes breakMinutes (line 64) and calls calcTimeDuration with it; utils.ts:196-199 subtracts the break, with calc-time-duration.test.ts present. (`f6875f66e`, #1005)

### F-257 [P3] closed - The out-of-window draft banner splits 2-week periods by each draft's own week

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:1294-1318` (`computeOutOfWindowDraftGroups`); `packages/schedule-core/src/pay-period.ts:56-67` (`getDashboardPeriodStartIso`)
**Found:** 2026-12-07 by /audit (scope: full; lens: all)
**Why it matters:** With no `pay_period_start_date` (calmhaven), the period start falls back to each draft's own week start, so the 2 Weeks banner listed overlapping "10/25 - 11/7 (16)" and "11/1 - 11/14 (6)", and the first link opened 22 drafts, not 16. It also says "pay periods" for an organization that has none.
**Suggested fix:** Group by the same 14-day steps the grid's navigation uses from the current window start, and say "periods" when no pay period is configured.
**Resolution:** 2026-12-07, `fix/publish-never-rewrites-past-days`. Drafts outside the window group by `getViewPeriodStart` (`apps/web/src/lib/schedule-view.ts`), the grid's own 14-day steps from the period on screen when no pay period is set, and the banner says "period" rather than "pay period" then. Test: `schedule-view.test.ts`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): getViewPeriodStart lives in lib/schedule-view.ts, is used by SchedulePageClient.tsx, and schedule-view.test.ts exists. (`da97704e7`, #1006)

### F-258 [P3] closed - Staff open the Schedule to old publishes as "Recently published"

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:1898-1907`; `apps/web/src/app/api/schedule/publish-history/recent/route.ts`
**Found:** 2026-12-07 by /audit (scope: full; lens: all)
**Why it matters:** With no last-viewed mark, staff get every publish over the loaded window: qa-regular sees "Recently published: Your shifts changed in 1 other pay period 10/18 - 10/31 (2)" for an Oct 22 publish about Oct 26 and 28, six weeks ago (Month says "1 other month" with that 2-week range). Item 62's rules say a change is news only from today on and that someone never asked starts at their first look.
**Suggested fix:** For staff, set the baseline at first look and count only changed days from today on, matching `schedule_change_views`; label the range with the view's own span.
**Resolution:** 2026-12-07, `fix/publish-never-rewrites-past-days`. For anyone who doesn't edit or publish, both Recently published bars count only their own changed days from the organization's today on, and the other-periods bar groups those days by the view's own periods, so its ranges match its noun. Editors keep one group per published period. Tests: `publish-notice.test.ts`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): lib/publish-notice.ts and publish-notice.test.ts (23 cases) exist and the staff Recently published bars were adjusted in #1006, with later schedule highlight work (#1202) building on it without reverting. (`da97704e7`, #1006)

### F-259 [P3] closed - Settings tells every Admin "Some settings are read-only for you" on sections they can edit

**File:** `apps/web/src/components/settings/SettingsPage.tsx:287-293`
**Found:** 2026-12-07 by /audit (scope: full; lens: all)
**Why it matters:** The note shows on every section for anyone not a Super Admin or Gridmaster, so qa-admin sees it beside an Edit button on Certifications and on Labels (with Manage labels on). It reads as if the section in front of them is locked.
**Suggested fix:** Show it only when the active section is view-only for the viewer, or name which sections are.
**Resolution:** Fixed on fix/small-audit-fixes (2026-12-07): `canEditSection` in `nav-config.tsx` says whether the viewer can change the active section, and the note (now "You can view this section but not change it.") shows only where they can't. Tested in `nav-config.test.tsx`.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): SettingsPage.tsx:298 shows the read-only note only when !canEditSection(activeSection, perms); nav-config.tsx:117 defines it and `__tests__/nav-config.test.tsx` exists. (`f6875f66e`, #1005)

### F-260 [P3] closed - The app's status marks use the phone's date, not the organization's

**File:** `apps/mobile/src/features/people/components/StatusMark.tsx:94, 216`; `apps/mobile/src/features/people/screens/PeopleScreen.tsx:1354`
**Found:** 2026-12-07 by /audit (scope: full; lens: all)
**Why it matters:** Status icons, the status card and the "planned" line beside a name decide today with `formatLocalDateKey(new Date())`, while Home and the schedule use `getIsoDateInTimeZone(now, timeZone)` from the organization. A manager whose phone is in another timezone (travel, or late evening across zones) sees a planned Away or a first day as started or not a day off from the rest of the app.
**Suggested fix:** Pass the organization's timezone (from bootstrap) and use `getIsoDateInTimeZone` as `useMyNextShift` does.
**Resolution:** Fixed on fix/small-audit-fixes (2026-12-07): a `useOrgToday` hook gives the organization's date from bootstrap, and the status icon, the status card and the People row's planned line use it.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): useOrgToday hook (apps/mobile/src/features/auth/hooks/useOrgToday.ts) now feeds StatusMark.tsx:94,211 and PeopleScreen.tsx:1358; no formatLocalDateKey(new Date()) remains in either file. (`f6875f66e`, #1005)

### F-261 [P1] closed - In US evenings nobody can call off, swap or give away tonight's shift

**File:** `supabase/migrations/157_requests_end_when_their_shift_starts.sql:155-156, 427-428` (`create_shift_request_unguarded`); `respond_to_shift_request_unguarded` (`130_archived_jobs_stay_on_history.sql:722-723`); `resolve_shift_request_unchecked` (`161_day_staffing_needs.sql:1980-1981`)
**Found:** 2026-12-07 by /audit (scope: full; lens: all)
**Why it matters:** These functions decide "past" with `CURRENT_DATE`, the database's UTC date, while the apps and every other guard use the organization's day (`org_today()`). From 4 PM Pacific (7 PM Eastern) until midnight, the UTC date is already tomorrow, so a request about tonight's shift is refused as past, though the shift hasn't started. The apps still offer it (mobile `isPastScheduleDate` uses the organization's timezone), so staff hit "Cannot create a request for a past shift" exactly when evening and night workers call off. The same check refuses accepting a swap ("Cannot accept a request for a past shift") and approving one ("Cannot approve: swap includes a past shift") that touches tonight. Reproduced at 6:48 PM Pacific on calmhaven in a rolled-back transaction: with Kenneth's Dec 7 shift set to 11:00 PM and `org_today()` = 2026-12-07 but `CURRENT_DATE` = 2026-12-08, `create_shift_request_unguarded(..., '2026-12-07')` raised "Cannot create a request for a past shift".
**Suggested fix:** In a forward migration, replace `CURRENT_DATE` with `public.org_today(org_id)` in all three functions (the started-shift checks already handle a shift that has begun). Add a live-database test that runs a request at a UTC instant where the org's date is a day behind.
**Resolution:** Fixed on fix/requests-use-org-today (2026-12-07): migration 163 compares each of the three checks with `org_today()` instead of `CURRENT_DATE`; the started-shift checks still refuse a shift that has begun. `migration-163-requests-use-org-today.integration.test.ts` runs with the session's date a day ahead of the organization's and proves today is accepted, yesterday is still refused, and no request function reads `CURRENT_DATE`. Closed 2026-12-08 by /audit (scope: F-261 repair, `ae1f1f2ff`; lens: all): each function in migration 163 is its latest prior definition (157, 130, 161) with only the date comparisons changed, so nothing later was lost. On the local database (through 164) no request function reads `CURRENT_DATE`; the three that still do are recurring-schedule functions, where it is a loop variable or `upsert_recurring_shift`'s fallback for `p_effective_from`, which the route always sends (required by its schema). The migration-163 test runs with the session's date a day ahead of the organization's and passes.

### F-262 [P3] closed - Open-shift urgency uses the server's UTC date, so tonight's gaps lose "urgent" in US evenings

**File:** `apps/web/src/features/mobile/server/data.ts:1670-1671, 1884`; `packages/schedule-core/src/coverage.ts:896-902` (`classifyOpenShiftUrgency`); `apps/web/src/features/dashboard/server/needs-you.ts:126-133`
**Found:** 2026-12-07 by /audit (scope: full; lens: all)
**Why it matters:** `buildMobileOpenShiftsFromGaps` takes today as `new Date()` at local midnight, which on Vercel is the UTC day. In US evenings that is tomorrow, so a gap tonight that hasn't started gets `daysUntil = -1` and reads "needed" instead of "urgent" on the app's Open shifts card, and the manager's Needs-you count drops it when it is the only urgent gap. Later gaps are a day closer than they are (the day after tomorrow reads urgent). Local dev runs in the Mac's Pacific time, which hides it.
**Suggested fix:** Pass the organization's today (`getIsoDateInTimeZone(now, timeZone)`, already in scope as `input`) and compare ISO days rather than `Date` midnights.
**Resolution:** Fixed on fix/dashboard-weeks-and-urgency (2026-12-07): the app's open-shift feed and the web dashboard both take today as the organization's day (`getIsoDateInTimeZone`) at the same local midnight the gap dates use. Tested in `dashboard-metrics.test.ts` with an organization a day ahead of the host.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): data.ts:1673 now uses getIsoDateInTimeZone(new Date(), input.timeZone) and needs-you.ts:78 uses getIsoDateInTimeZone(now, timeZone); dashboard-metrics.test.ts covers an org ahead of the host (Pacific/Kiritimati). (`2a5fbc534`, #1002)

### F-263 [P2] closed - Impersonating "as User (read-only)" gives the Gridmaster the person's real role, with editing on

**File:** `apps/web/src/components/gridmaster/EnhancedImpersonation.tsx:165-171, 473-495, 692, 784` (Role Override, written only to the cookie); `apps/web/src/components/ImpersonationBanner.tsx:113`; `apps/web/src/proxy.ts:592-594` and `apps/web/src/app/api/account/permissions/route.ts:103` (both use the membership's role from `verifyImpersonationSession`)
**Found:** 2026-12-07 by /audit (scope: Gridmaster portal; lens: all)
**Why it matters:** The portal offers Role Override "User (read-only)", the confirmation reads "Impersonate qa-admin@dubgrid.test in Calm Haven as user?", and the banner says "Viewing Calm Haven as user". The choice is stored only in the client cookie; the proxy, the permissions route and every write route use the target's real role (and, since F-250, a Gridmaster's powers are never narrowed). Reproduced as qa-gridmaster: started "User (read-only)" on qa-admin, landed on Schedule with Settings, the drafts banner and an editable shift editor. A Gridmaster who chose read-only to look safely at a customer's schedule can change it. 25d2c called the override "a display-only knob"; the labels say otherwise.
**Suggested fix:** Remove Role Override (the owner decided on 2026-11-13 that impersonating never narrows), and have the banner and confirmation name the verified role from the session, not the cookie's copy.
**Resolution:** Fixed on fix/impersonation-shows-real-role (2026-12-08). Role Override is gone from both impersonation panels, so nothing offers a read-only or other role, as the 2026-11-13 decision has it: impersonating never narrows. The cookie now carries the person's own membership role, the same one `verifyImpersonationSession` reads, so the confirmation ("as Admin?") and the banner name the role that is actually in force. `EnhancedImpersonationStepUp.test.tsx` covers it.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Role Override is gone from EnhancedImpersonation.tsx; dialog title uses selectedUser.orgRole ('as Admin?') and the banner uses imp.targetOrgRole; EnhancedImpersonationStepUp.test.tsx:160-168 asserts no Role Override/read-only text. (`b0cba7460`, #1001)

### F-264 [P3] closed - Every Test Sandbox entry alerts every Gridmaster that a new organization was created

**File:** `supabase/migrations/002_functions_triggers.sql:1049` (`notify_gridmasters_of_org_event`, `trg_notify_gridmasters_of_org_event` on every `organizations` insert, no `workspace_kind` check); `apps/web/src/features/test-sandbox/server.ts:246` (`createSandboxForUser`)
**Found:** 2026-12-07 by /audit (scope: Test Sandbox; lens: all)
**Why it matters:** Entering a sandbox as qa-admin at 04:32:10 UTC wrote "New organization created: Calm Haven (Sandbox) was just created." to qa-gridmaster and the owner's Gridmaster account. Enter, Reset and each new session's Enter clone a new row, so production Gridmasters get one alert per sandbox, for organizations the portal hides (dashboard and manage route filter `workspace_kind = 'real'`) and that are gone after Exit (the alert's `orgId` then names nothing). Locally 2,138 such alerts exist and the portal bell reads "Alerts (1992 new)", which buries real lifecycle alerts (archive, suspend, trial).
**Suggested fix:** In a forward migration, return early from `notify_gridmasters_of_org_event` when `NEW.workspace_kind = 'sandbox'`, and delete existing `org_created` alerts whose `metadata->>'orgId'` is a sandbox or no longer exists.
**Resolution:** Fixed on fix/gridmaster-sandbox-p3 (2026-12-08). Migration 165 recreates `trg_notify_gridmasters_of_org_event` with `WHEN (NEW.workspace_kind = 'real')`, so a sandbox clone alerts nobody (Gridmasters, or the clone's own Super Admins), and deletes the `org_created` platform alerts already written for a sandbox, kept or gone (a `sandbox-` slug whose organization no longer exists). Rolled back locally it removed about 2,200 of 4,222. `migration-165-gridmaster-alerts-and-permission-actor.integration.test.ts` covers both.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 165 recreates the trigger with WHEN (NEW.workspace_kind = 'real') and deletes sandbox org_created alerts; integration test migration-165 exists. (`282bbcf09`, #1009)

### F-265 [P3] closed - The Gridmaster dashboard's activity and compliance counts stop at the newest 1,000 audit rows

**File:** `apps/web/src/app/api/gridmaster/_lib/oversight.ts:287-295` (`.limit(1000)` on 30 days of `audit_log`), used at `:360-381` (Last 24h, Last 7 days, by type, busiest organizations), `:472` (each organization's last publish and settings change), `:554` (force logouts), `:742-743` (GDPR and account-deletion events)
**Found:** 2026-12-07 by /audit (scope: Gridmaster portal; lens: all)
**Why it matters:** The dashboard showed "1000 Last 7 days" while `audit_log` held 2,691 rows for 7 days (7,183 for 30). The type breakdown sums to 1,000 and shifts as new rows push old ones out (Security went 418 to 416 after two impersonation rows). In production any busy month undercounts activity, can report an organization's last publish as older than it is, and drops GDPR, deletion and force-logout events past the cutoff from Compliance.
**Suggested fix:** Count per window and action with `count: "exact", head: true` queries or one SQL aggregate (RPC) instead of filtering a capped row list; read the last publish per organization with its own query.
**Resolution:** Fixed on fix/gridmaster-sandbox-p3 (2026-12-08). `loadOversightFactsUncached` pages through every `audit_log` row of the 30-day window with `selectAllPages`, as it does for the other tables, then sorts newest first for the lists that take the latest 25. `oversight.test.ts` reads 1,202 rows through a mock whose `limit` now truncates, and checks the 7-day count, an organization's last publish behind 1,200 newer rows, and a GDPR event past them; it fails on the old query.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): oversight.ts:295 loads audit_log via selectAllPages with no limit(1000); oversight.test.ts:388-423 feeds 1,200 extra rows and expects last7dCount 1,202. (`282bbcf09`, #1009)

### F-266 [P3] closed - Gridmaster Recent Activity shows every permission edit as "Unknown changed X from Admin → Admin"

**File:** `supabase/migrations/002_functions_triggers.sql:446` (`log_permission_change` records `auth.uid()`); `apps/web/src/app/api/organizations/access/route.ts:354` and `apps/web/src/features/mobile/server/routes/person-permissions.ts:95` (service-client updates, so `auth.uid()` is NULL); `apps/web/src/components/gridmaster/GridmasterDashboard.tsx:149-171` (renders every row as a role change; `get_audit_log` doesn't return `change_type`)
**Found:** 2026-12-07 by /audit (scope: Gridmaster portal; lens: all)
**Why it matters:** All six local `role_change_log` rows are `permission_change` with `changed_by_id` NULL, and the dashboard lists them as "Unknown changed qa-admin@dubgrid.test from Admin → Admin". The platform's role and permission ledger loses who granted Admin permissions, and the line reads as a no-op role change. The organization's own `audit_log` entry from the route does name the actor.
**Suggested fix:** Have the routes record the actor (call an RPC that takes `p_changed_by_id`, as `change_user_role` does, or set it in the same transaction), and return `change_type` from `get_audit_log` so the row reads "X changed Y's permissions".
**Resolution:** Fixed on fix/gridmaster-sandbox-p3 (2026-12-08). Migration 165 adds `update_member_admin_permissions` (service role only), which names the actor for the transaction, and `log_permission_change` records `COALESCE(auth.uid(), app.permission_changed_by)`. The web access route and the phone's permissions route save through it. `get_audit_log` returns `change_type`, and the dashboard reads a permission change as "X changed Y's permissions". Rows already written keep their missing actor. Covered by the live migration test and both route tests.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 165 adds update_member_admin_permissions and COALESCE(auth.uid(), app.permission_changed_by) in log_permission_change; access/route.ts:355 and person-permissions.ts:94 call the RPC; get_audit_log returns change_type. (`282bbcf09`, #1009)

### F-267 [P3] closed - Sandbox Exit and Reset discard a sandbox open in another window or device without asking

**File:** `apps/web/src/app/api/test-sandbox/route.ts:77, 143-160`; `apps/web/src/features/test-sandbox/server.ts:385-405` (`deleteSandboxForUser` deletes every sandbox the person owns, in any session)
**Found:** 2026-12-07 by /audit (scope: Test Sandbox; lens: all)
**Why it matters:** F-219's follow-up (migration 136) stopped sign-in from deleting a sandbox still open in another session, and Enter now answers 409 `SANDBOX_OPEN_ELSEWHERE` before replacing one. Exit, Reset, and an Enter that finds this session's sandbox cloned from another organization still delete every sandbox the person owns, so Reset in one window silently ends the work in the other, which then gets `SANDBOX_ENDED`. Traced in code; not run with two live sessions.
**Suggested fix:** Scope Exit and Reset to this session's sandbox plus ended-session ones (`delete_ended_session_sandboxes`), or give them the same 409 confirmation Enter has.
**Resolution:** Fixed on fix/gridmaster-sandbox-p3 (2026-12-08). A person holds one live sandbox at a time (`organizations_one_active_sandbox_per_user`), so Reset and the re-clone only ever reach this session's own sandbox. Exit was the real path: the web runs it at sign-in after a second factor and on an organization switch, and it deleted a sandbox open on another device. Exit now calls `deleteSessionSandboxes`, which removes this session's sandbox and, through `delete_ended_session_sandboxes`, any whose session has ended; one open in a live session stays. `route.test.ts` checks the session scope.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): route.ts exit action calls deleteSessionSandboxes, which deletes only this session's sandbox plus ended-session ones via delete_ended_session_sandboxes (server.ts:414-440); route.test.ts exists. (`282bbcf09`, #1009)

### F-268 [P3] closed - The phone's Swap sheet gives an overnight shift's hours without its days, twice

**File:** `apps/mobile/src/features/schedule/screens/ShiftDetailScreen.tsx:2504-2512` (`SwapSummaryCard`: `getScheduleEntrySegmentTimeRange(primarySegment)` and `getScheduleEntryTimeRange(entry)` without the date or `namesDays`), plus the title from `getActionSegmentLabel`
**Found:** 2026-12-07 by /audit (scope: mobile, iOS Simulator; lens: all)
**Why it matters:** Times shown to people name both days when a shift crosses midnight. On the iPhone 17 simulator as qa-staff, Wed Dec 9's Evening Shift reads "Wed 3:30 PM - Thu 12:00 AM" on the shift card, but the Swap sheet's "Your shift" reads "Evening Shift · 3:30 PM - 12:00 AM" and "Skilled Nursing · 3:30 PM - 12:00 AM". "You give" and "You get" use the same card.
**Suggested fix:** Pass `entry.date` to `getScheduleEntrySegmentTimeRange` and `namesDays: true` to `getScheduleEntryTimeRange` in `SwapSummaryCard`, and drop the time from one of the two lines.
**Resolution:** Fixed on fix/gridmaster-sandbox-p3 (2026-12-08). `SwapSummaryCard` reads `getSwapSummaryText`: the title is the shift's name and the line under it gives the focus area and the hours once, naming both days ("Skilled Nursing · Wed 3:30 PM - Thu 12:00 AM"). `shiftDetailHelpers.test.ts` covers an overnight and a split day. Not run on a simulator.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): getSwapSummaryText is used by SwapSummaryCard and shiftDetailHelpers.test.ts:12-21 asserts 'Skilled Nursing · Wed 3:30 PM - Thu 12:00 AM' once. (`282bbcf09`, #1009)

### F-269 [P2] closed - Publishing a period that started before today counts past drafts it will discard

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:1178` (`draftBreakdown` over the whole `publishWindowDateRange`), `:11525` (confirm title), `:10085` (DraftBanner)
**Found:** 2026-12-08 by /audit (scope: F-253 repair; lens: all)
**Why it matters:** Since F-253's repair, publishing a period that started before today discards the drafts on its past days and publishes from today on. The banner and the confirmation still count the whole period, so "Publish 22 changes for Dec 6 - 19?" can publish 16 and discard 6, and the person learns that only from the toast afterward. The comment above `draftBreakdown` states the contract this breaks: the banner count and the publish must agree on the same set. Confirmations come before the action, and insights must be exact.
**Suggested fix:** Count the confirmation and banner from today on when the period started earlier, and, when past drafts exist, say in the confirmation that their N changes will be discarded and that past days change through Correct this day.
**Resolution:** Fixed on fix/publish-counts-from-today (2026-12-08): `publishableDateRange` gives the window from today on, the split the publish route makes. The confirmation's title, editor cards, coverage line and work limits use it, its title names the days it publishes, and a first summary point says how many past changes it discards and points to Correct this day. The draft banner keeps the whole window (its chips are the key for every highlighted draft, and Discard clears them all) and disables Publish when every draft is on a past day. Tested in `draft-utils.test.ts` and `PublishChangeSummary.test.tsx`; checked in the browser with one past and one future draft.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): SchedulePageClient.tsx:1207 uses publishableDateRange(publishWindowDateRange, todayKey); PublishChangeSummary.test.tsx and draft-utils tests exist; migration 164 makes publish skip past days. (`49b204b8e`, #1035)

### F-270 [P2] closed - The tenant lint rule could not see a table named by a variable

**File:** `eslint-rules/no-raw-tenant-query.mjs:45`; `apps/web/src/app/api/settings/config/route.ts:276` (`archiveSettingsRowsByIds`, `hardDeleteSettingsRowsByIds`, `anyPreferenceUses`); `apps/web/src/app/api/schedule/recurring/route.ts:535`; `apps/web/src/app/api/employees/manage/route.ts:458`; `apps/web/src/lib/staff-validation.ts:173`
**Found:** 2026-12-09 in an architecture review (tenant isolation)
**Why it matters:** `design/no-raw-tenant-query` only checked `.from("<literal>")`, so `.from(table)` on the service client, which bypasses row level security, passed silently. Nine such queries scoped themselves by hand with `.eq("org_id", orgId)`; a dropped filter there would have reached every organization, a hard delete included, with lint staying quiet.
**Suggested fix:** Refuse a non-literal table in the rule and move the nine queries onto `orgDb`.
**Resolution:** Fixed on fix/tenant-scoping-gaps (2026-12-09). The rule reports a table it can't read (constructor statics such as `Array.from` and `storage.from(bucket)` stay allowed), with rule tests for both. The nine queries go through `orgDb`, and the preference upsert lets `orgDb` stamp the organization.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): no-raw-tenant-query.mjs:61 reports non-Literal table args; git grep finds no .from(table) left in the four named files. Commit is the tenant-scoping PR; confirmed by code state. (`cf21346e5`, #1042)

### F-271 [P2] closed - A token naming no organization skipped the session-organization check

**File:** `apps/web/src/app/api/shared/permissions.ts:540`
**Found:** 2026-12-09 in an architecture review (tenant isolation)
**Why it matters:** `requireOrgPermissions` compared the requested organization with the session's only when the token named one (`sessionOrgId && sessionOrgId !== orgId`). The token hook drops the claim when the session's organization is archived or suspended or the membership ended, so in that state membership alone let a person act in another organization they belong to from a session that never entered it, the per-session isolation F-194 exists for.
**Suggested fix:** Refuse a missing claim for anyone but a Gridmaster, except where the request was redirected to the caller's Test Sandbox.
**Resolution:** Fixed on fix/tenant-scoping-gaps (2026-12-09). The check is `sessionOrgId !== orgId`. Organization switching (`/api/auth/organizations`) and onboarding don't rely on a missing claim. `permissions.test.ts` covers a session and an actor with no claim; three route tests' fixtures now sign in with a session organization. The full web suite passed (8,747 tests).
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): permissions.ts:543 now refuses when !redirectedToSandbox && sessionOrgId !== orgId, so a missing claim no longer skips the check; permissions.test.ts exists. (`cf21346e5`, #1042)

### F-272 [P2] closed - Settings saves that write more than once could stop half-applied

**File:** `apps/web/src/app/api/settings/config/route.ts` (`replaceCoverageRequirements`, `removeFocusAreaRow`, `saveJobRow`, and the certification, role and department list saves)
**Found:** 2026-12-09 in an architecture review
**Why it matters:** Each save ran as separate statements with no transaction. Replacing a coverage option deleted its rows before inserting the new ones, so a refused insert left the option with no requirements, which the Staffing check and Auto-build read. A new job's overrides were written after the job, so a failure there followed by a retry created the job twice. Archiving a focus area took three writes, and a list save deleted, archived, updated and inserted one statement at a time.
**Suggested fix:** Move each multi-write save into one database function so it applies whole or not at all.
**Resolution:** Fixed on fix/settings-saves-atomic (2026-12-09). Migration 168 adds `replace_coverage_requirements`, `archive_focus_area`, `save_job_definition` and `save_named_settings`, granted to the server role alone and refusing any other caller. The route plans a list save (`planNamedSettingsSave`) and sends it in one call; the restore-by-name of an archived row moved into the function. The live test proves a refused row keeps the old coverage, a refused override creates no job, and a refused list insert leaves the archive and updates undone; route and helper tests cover the calls.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Migration 168 defines replace_coverage_requirements, archive_focus_area, save_job_definition, save_named_settings behind refuse_unless_service_role; settings config route calls the RPCs and planNamedSettingsSave. (`83df03c2d`, #1044)

### F-274 [P2] closed - The Test Sandbox redirect listed each nested orgId by hand

**File:** `apps/web/src/app/api/settings/config/route.ts:1990`
**Found:** 2026-12-09 in an architecture review (large route handlers)
**Why it matters:** Routes that read `orgId` from the body point it at the caller's Test Sandbox before any handler runs. The settings route did so field by field (`data.job.orgId`, `data.focusArea.orgId`, three batch lists); a new nested field left off that list would have sent a sandbox write to the real organization, with nothing to catch it.
**Suggested fix:** Rewrite every `orgId` in the parsed body in one place.
**Resolution:** Fixed on fix/sandbox-org-rewrite (2026-12-09). `redirectBodyOrgIds` (`apps/web/src/app/api/shared/redirect-org-ids.ts`) walks the whole body and points every text `orgId` at the authorized organization; the settings, recurring, requests, schedule manage and employees manage routes use it. Splitting the large route files was left alone: it would move thousands of lines other sessions are editing, for no behavior change.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): redirect-org-ids.ts exists and redirectBodyOrgIds is called in the settings, recurring, requests, schedule manage and employees manage routes. (`e562f3830`, #1046)

### F-275 [P3] closed - Docs called RLS the boundary for routes that bypass it, and miscounted the cron jobs

**File:** `blueprint/context/coding-standards.md:168`, `ARCHITECTURE.md:113`, `blueprint/context/project-overview.md:672`
**Found:** 2026-12-09 in an architecture review
**Why it matters:** The standards and architecture doc said RLS is the real security boundary, but most Route Handlers use the service-role client, which bypasses RLS; a reader trusting the claim could skip the route's own permission check or `orgDb` scoping. The overview counted four daily jobs where `vercel.json` has five, and the plan, secrets and API docs named two or left one out.
**Suggested fix:** Say where RLS applies and what guards service-role routes, and list every scheduled job.
**Resolution:** Fixed on fix/architecture-docs-drift (2026-12-09). The standards and architecture doc name `requireOrgPermissions`, `orgDb` and its two lint rules as the boundary for service-role routes; the overview, plan, API reference, secrets and folder docs list all five daily jobs. `apps/web/AGENTS.md` still carries the old line about the proxy fallback; it is being edited in the shared checkout and is left for that change.
**Closed 2026-12-18:** the remaining line in `apps/web/AGENTS.md` ("RLS is the real security boundary") now names the route's own permission check and `orgDb` scoping, as `coding-standards.md` and `ARCHITECTURE.md` do, changed in this pass; the rest holds on dev (`44e7fb883`, #1047).

### F-276 [P2] closed - An outdated app couldn't be told to update

**File:** `apps/web/src/features/mobile/server/auth.ts`, `apps/mobile/src/shared/lib/api.ts`
**Found:** 2026-12-09 in an architecture review (mobile release safety)
**Why it matters:** The app didn't send its version and the mobile API had no minimum, so a change to the API's shape would break installed apps with no way to tell their users to update; they would see parse errors or wrong screens instead.
**Suggested fix:** Send the app version on every request, let the server refuse versions below a configured minimum, and have the app show an update screen on that answer.
**Resolution:** Fixed on fix/mobile-min-version (2026-12-09). The app sends `x-dubgrid-app-version`; with `MOBILE_MIN_APP_VERSION` set, mobile auth answers 426 with code `app_update_required` to an older or unversioned app (`isMobileAppVersionBelow` in `@dubgrid/contracts`), and `AppUpdateGate` covers the app with "Update the app" and Try again. Unset, every version is served, so nothing changes until a minimum is chosen. Apps installed before this change send no version, so setting a minimum refuses them too; they show the server's message as an ordinary error.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): Mobile api.ts sends x-dubgrid-app-version; MOBILE_MIN_APP_VERSION and 426 app_update_required are tested in auth.test.ts:218-240; AppUpdateGate wraps the app in _layout.tsx:118. (`fa517c745`, #1048)

### F-277 [P3] closed - Web and mobile built the dashboard activity feed separately, and drifted

**File:** `apps/web/src/lib/dashboard-stats.ts:634`, `packages/mobile-api-core/src/dashboard.ts:542`
**Found:** 2026-12-09 in an architecture review (duplicated dashboard logic)
**Why it matters:** Each app assembled the feed itself from the shared copy helpers, and the two had already parted: the app named only a request's first shift where web named every shift it covered, and called an unknown publisher "Someone" where web said "Schedule published".
**Suggested fix:** Build the feed's events once in `@dubgrid/domain` and let each app add only its own fields.
**Resolution:** Fixed on fix/shared-activity-feed (2026-12-09). `buildDashboardActivity` (`packages/domain/src/dashboard-activity.ts`) lists publishes, requests and accepted invitations newest first with one set of rules; web adds icons, links and relative times, the app adds the week's dates since its rows don't open the week. The draft-or-published rule named alongside this finding was left: the app's copy is one `draft ?? published` lookup that already matches web's, and web's builder carries scheduler visibility the app doesn't need.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): buildDashboardActivity lives in packages/domain/src/dashboard-activity.ts with its test, and both apps/web/src/lib/dashboard-stats.ts and packages/mobile-api-core/src/dashboard.ts use it. (`5ded6e657`, #1052)

### F-273 [P2] closed - Alerts were sent once, and push never read Expo's answer

**File:** `apps/web/src/features/notifications/server/sender.ts:182`, `apps/web/src/features/mobile/server/push.ts`
**Found:** 2026-12-09 in an architecture review (alert delivery)
**Why it matters:** An alert ran after the response, inside `after()`, with one try each for the in-app row, the push and the email; a dropped connection or a busy Expo or Resend lost it with only a log line. Push read only the HTTP status, never Expo's tickets or receipts, so a token for an uninstalled app was sent to forever and failed deliveries went unseen.
**Suggested fix:** Retry transient failures a bounded number of times without risking duplicates, disable tokens Expo reports gone, and read receipts on a schedule.
**Resolution:** Fixed on fix/alert-delivery-retries (2026-12-09). The in-app insert retries a lost connection or overloaded database twice; the Expo send retries a network error, 429 or 5xx twice; each email carries a Resend idempotency key and retries the same way, so a retry can't send it twice. A ticket reporting `DeviceNotRegistered` disables its token, other tickets are kept in `mobile_push_tickets` (migration 169), and `/api/cron/push-receipts`, called hourly by the cron-expire-requests workflow, reads their receipts, disables gone devices and drops tickets once read or a day old. No outbox: an alert still lost after its retries (the function stopping mid-send) is not replayed.
**Closed 2026-12-18:** re-reviewed on dev (f7a27049c): push-receipts cron route and test (DeviceNotRegistered) exist, mobile_push_tickets table is in migration 169, cron-expire-requests.yml calls push-receipts hourly, and sender.ts:565 sets a Resend idempotencyKey. (`88b79e69b`, #1056)

### F-278 [P3] fixed - Pasting a shift on the grid says someone else changed it

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx` (grid paste and undo save path)
**Found:** 2026-12-18 while measuring F-137 on a local production build
**Why it matters:** In Calm Haven's 2 Weeks view, signed in as `qa-admin@dubgrid.test` alone, pasting a shift into an empty future cell (Cmd+C over a shift, Cmd+V over the cell) and pressing Cmd+Z about 2.5 seconds later showed the error toast "Someone else just changed this shift. Showing the latest version." Seen twice in two runs. The cell ended empty and nothing was left in `schedule_cell_snapshots`, so the data is right, but the toast blames a peer who doesn't exist and reads as a failure. The likely cause is that the undo saves against the cell version from before the paste's own save landed, so the optimistic version check refuses it.
**Suggested fix:** Reproduce with the steps above, then have undo carry the version the paste's save returned (or wait for that save before undoing), and add a test that undoing your own just-saved edit raises no conflict.
**Resolution:**
**Fixed 2026-12-18:** reproduced locally: the toast came from the paste's own save, not from Undo (the grid has no Undo for a paste). The copy kept the source shift's lasting `shiftKey`, and migration 159's keyed write refuses a key from another day ("That shift isn't on this day"), which the route returns as `SHIFT_CHANGED` (409). Fixed on fix/paste-undo-conflict: `asCopiedScheduleCellInput` drops the keys when a copy fills the clipboard, so the paste saves as new shifts (200, no key sent, verified in the browser). `schedule-cells.test.ts` covers the helper.

### F-296 [P2] fixed - Coverage requirements are read without paging

**File:** `packages/data-access/src/mobile.ts:1291`
**Found:** 2026-12-19 by /audit (scope: reports; lens: performance)
**Why it matters:** Rows are per area, job, shift and weekday; 15 areas, 3 shifts and 3 jobs over 7 days is 945, near the 1000-row cap. Past it, required counts would quietly read low in Coverage and on the Dashboard. Not measured against a real organization.
**Suggested fix:** Page it through `fetchAllRows`.
**Resolution:**
**Fixed 2026-12-20** on fix/reports-open-items: every list read of `coverage_requirements` pages on `id`: the shared open-shift context (`packages/data-access/src/mobile.ts`, which pages its active staff too), organization bootstrap, the Settings config route, `lib/db/config.ts` and the Gridmaster schedule view (which also pages its schedule cells and shift requests). Coverage's added open shifts (`day_staffing_needs_in_range`) page on the function's unique order. Tests with a 1,000-row cap cover the shared context, the Gridmaster view (fails on the old route) and the open-shift pages.

### F-302 [P1] closed - Archiving one shift can lock the whole organization out

**File:** `apps/web/src/app/api/shared/permissions.ts:218; packages/mobile-api-core/src/setup.ts; apps/web/src/hooks/useOrganizationData.ts:115; apps/web/src/app/api/settings/config/route.ts (deleteShiftCategory)`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** The setup check needs every id in a visible job's `applicable_shift_ids` to be an active shift, and nothing prunes jobs when a shift is archived. Setup then reads incomplete and, once the 5 minute cache ends, org-scoped web and mobile requests are refused. Archiving a schedule area has the same effect. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Never re-lock an organization that has finished setup; prune the id from jobs when a shift or area goes.
**Resolution:** Fixed 2026-12-28. A Super Admin finishing onboarding is the permanent record that setup is done, in the web and phone APIs and the web pages, so nothing archived later locks anyone out; an archived shift still named by a job no longer counts against setup either. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced: the real `requireOrgPermissions` answers 403 for User, Admin and Super Admin with one archived id on a visible job. Archiving a schedule area or a scheduled department does the same through its shifts; so does archiving the last role or last certification. A job that is hidden from the grid doesn't. No stored setup flag exempts an organization, and nothing names the job at fault.

### F-303 [P1] closed - A large publish alerts only some people, or nobody

**File:** `apps/web/src/features/notifications/server/publish-alerts.ts:57,86,109`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** The change rows are read without paging, so past 1,000 changed days the rest are dropped silently. The employee and user id lists go in one URL: refused between 200 and 215 ids locally, about 400 estimated on hosted Supabase; the alert send then fails for everyone and is only logged. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** `fetchAllRows` ordered by `id`, and chunk both id lists.
**Resolution:** 2026-12-28: publish alerts page the changed days and split the id lists; tested with 260 people over 5 days. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced at function level: 72 people over 14 days got alerts, but the last person's named 6 days of 14; with 1,001 changes the person on the last row got none, with nothing logged. Locally the employee list fails at 208 ids and the membership list at 206; the error is only logged. 72 people on a full 2 weeks, or about 101 working 10 of 14 days, is enough.

### F-304 [P2] closed - Changing a repeating shift rewrites days that have passed

**File:** `SQL `reschedule_shift_series` (099_away_until.sql:605); apps/web/src/components/RepeatForm.tsx:349`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** It walks from the series' original start with no `org_today` limit: published past days get drafts, unpublished past days are deleted. Migration 118 fixed the sibling functions only. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** New migration limiting every write to `org_today(p_org_id)` and later.
**Resolution:** Fixed 2026-12-28 (migration 202): changing a repeat only touches days from today on. Live test added. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced, title too strong, lowered to P2. Published past days are not changed: they get drafts that mark them removed, and new past drafts appear; unpublished past cells are deleted. Staff, hours and reports read the published copy and stay right. Schedulers see the past weeks wrong until someone discards those drafts, since past days can't be published.

### F-305 [P1] closed - Home says "You're not scheduled" when the shifts failed to load

**File:** `apps/web/src/components/dashboard/DashboardView.tsx:84,473; apps/web/src/components/dashboard/dashboardQueries.ts:163`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** `combineShiftMaps` drops the error, and published ranges end in `.catch(() => [])`, so a failed request looks like an empty week. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Carry `isError`, drop the catch, and show a load error with Try again.
**Resolution:** 2026-12-28: a failed load shows "Couldn't load your schedule" with Try again on the web Home. Try again also reloads the added open shifts.
**Second pass 2026-12-28:** reproduced at hook level. Only a first load (or one after the 5 minute cache ends) that fails twice is affected; a failed refetch keeps the earlier shifts.

### F-306 [P1] closed - Archiving a role, certification or department blocks every edit of its holders

**File:** `apps/web/src/lib/staff-validation.ts:211; apps/web/src/app/api/employees/manage/route.ts:759; apps/web/src/components/EditEmployeePanel.tsx`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** The whole record is validated, so an archived id the person already holds refuses an unrelated edit, and the panel doesn't draw the archived item to untick. F-216 fixed schedule areas only. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Validate only ids added by this edit.
**Resolution:** 2026-12-28: only ids an edit adds must be active, in the shared validation and in `validate_department_ids` (migration 201); live test added. Accepting an invitation that names one now leaves it out.
**Second pass 2026-12-28:** reproduced at validation level, and archiving left the holders' ids in place in a rolled-back transaction. It blocks the person form on web and phone; status and access changes use other routes. A certification can be worked around by picking another; a role or department only by restoring it in Settings.

### F-307 [P1] closed - The signed-in web app can't load in browsers without `AbortSignal.any`

**File:** `apps/web/src/lib/fetch-with-timeout.ts:32; apps/web/src/features/organization/client/api.ts:141`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** Safari before 17.4, Chrome before 116 and Firefox before 124 throw before the organization bootstrap request is sent. Next's default targets still include some of them. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Combine the signals with an `AbortController` when it is missing.
**Resolution:** 2026-12-28: request deadlines fall back when the browser has no `AbortSignal.any`. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced at function level: the bootstrap query throws before any request, and Try again can't succeed. No polyfill exists. The phone app isn't affected. Browser versions not checked against a source.

### F-308 [P1] closed - Recurring schedules past 1,000 rows are cut off

**File:** `apps/web/src/app/api/schedule/manage/route.ts:2708; apps/web/src/app/api/schedule/recurring/route.ts:246; apps/web/src/app/api/settings/config/route.ts:1204`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** Unpaged reads: at 143 people on 7-day templates, or 200 on 5 days, Fill from Recurring skips people and reports success. (The settings read is reported by the reviewer, not re-read.) Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Page all three on `id`.
**Resolution:** 2026-12-28: recurring shifts are read in pages everywhere. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** confirmed in code; the exact sizes are 143 people on 7 days or 201 on 5. The settings read counts archived rows too, so it can miss a use sooner and let a shift, job or absence still in a recurring schedule be permanently deleted. `loadActiveRecurringStateDependencies` (`settings/config/route.ts:1171`) has the same gap.

### F-309 [P2] open - A production-size database serves about 2 phone opens a second

**File:** `apps/mobile/src/features/dashboard/hooks/usePrefetchAdjacentHomeWeeks.ts; apps/web/src/lib/service-read-cache.ts`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** Estimated from code at 120 to 200 PostgREST calls per phone open, neighbour weeks included. No load test exists.
**Suggested fix:** Load-test a staging project; skip the cold-open prefetch, and lengthen the settings cache.
**Resolution:**
**Second pass 2026-12-28:** still unverified. About 10 to 11 HTTP calls per staff cold open were counted; the 120 to 200 database calls figure is neither confirmed nor refuted. Needs a load test.
**Load test 2026-12-29:** confirmed and measured with `k6 run load-tests/phone-open.js`, on a local copy with production's database settings and 1 GB of memory, held to one core of an M1 Mac as an estimate of the hosted size, behind four server copies. One cold open makes 185 (staff) to 195 (manager) database calls, 75 to 91 of them for the neighbour weeks. At 2 opens a second Home was ready in 0.3 to 0.6 s (median; p95 1.6 to 2.3 s) with no failures. At 3 a second p95 was 3.1 to 5.2 s, with up to 2.3% of requests failing in one run and almost none in another. 74 phones opening in the same second all loaded, in about 15 s; 150 at once mostly failed. Other work kept the Mac busy, so the hosted limit may be higher; it was not measured there.
**Severity:** P2, because production has 74 active staff with accounts, who would all have to open the app within about 40 seconds to reach the comfortable rate.
**Tried:** sharing identical schedule reads that start within 50 ms of each other. Alternating it on and off showed no fewer database calls, so it was not kept.
**Remedies, in order:** a larger Supabase compute size as accounts grow; skipping the neighbour weeks on a cold open, which held p95 near 1 s at 3 a second but gives up instant week stepping; fewer calls per open.
**Update 2026-12-29 (feature/fewer-calls-per-open):** a cold open makes 91 database calls for staff (was 151 in the same setup) and 105 for a manager (was 162), with every response identical before and after. The staffing lookup only reads but is sent as a POST, so it emptied the settings cache on each of its three or four calls per open; functions that can't write no longer do. The reader's own staff record is shared for 1 second between read-only screens, and publishers' names for 5. Schedules, requests and published changes are still never cached. Old and new were load-tested in turn against a database held to one core and 1 GB: at 3 opens a second statements fell from 25,700 to 14,100; at 8 a second Home took 4.5 and 2.9 s on average (was 6.3 and 6.8) and 7 to 9% of requests failed (was 15%). At 4 a second both versions were already overloaded (about 5 s), so the comfortable rate is still about 3.
**What sets the limit now:** one query, the whole team's schedule cells for a week, takes about two thirds of the database's time. Timed alone it runs in 7 to 8 ms, and the same rows read through one flat query in 3.3 ms, so moving that read into a database function is the next step. It needs a migration.
**Update 2026-12-30 (migration 210):** the team's schedule now comes from one database function, `team_schedule_in_range`, instead of a nested query read in pages. 189 comparisons across all 7 seeded organizations, 63,966 rows with 4,069 drafts among them, matched the old read exactly. Held to one core and 1 GB, one week's read fell from 17 to 8 ms alone and from 83-87 to 30-31 ms with 8 at once. Old and new were load-tested in turn: at 8 opens a second the database's work fell from 15.8 to 6.4 seconds over the run, Home's p95 from 1.36 s to 0.10 s, and failures from 0.5% to none. At 12 a second both fail some requests (new: p95 4.7 s, 4.8% failed). The Mac was quieter than for the runs above, so compare old with new, not with the earlier rates.
**What sets the limit now:** no single query. A larger Supabase compute size is the next step as accounts grow.

### F-310 [P1] closed - A very large publish may hit the statement timeout

**File:** `apps/web/src/lib/server/schedule-draft-safety.ts:112; SQL `publish_schedule_unguarded``
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** It loops cell by cell under an 8 s timeout locally. Estimated trouble from 1,200 to 2,500 cells on production; the production timeout and speed are unknown.
**Suggested fix:** Read production's timeout, set one on the function, then make it set-based.
**Resolution:** 2026-12-28: `publish_schedule` has its own 45 second limit (migration 201) and the route 60. The API honors a function's own limit, checked on a scratch stack. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced locally: 3,220 days published in 7.7 s, 3,500 failed at the 8 s limit, and nothing was partly published. That is about 240 people over 14 days, or 108 over 31. Production's speed and limit are unknown. The publish also holds one advisory lock per day, which could run out on a small server.

### F-311 [P2] closed - Claims, pickups and swaps ignore overnight shifts on adjacent days

**File:** `SQL `claim_shift_request_unguarded`, `volunteer_for_open_shift_unguarded`, `resolve_shift_request_unchecked`, `swap_request_conflict``
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** `work_assignment_times_overlap` compares one date only, so a Monday night to 7:30 AM and a Tuesday 7 AM shift can both be held. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Compare with the previous and next day in one shared helper.
**Resolution:** Fixed 2026-12-28 (migration 202): claims, volunteering, swaps and approvals check the day before and after, leaving out the shift given away. Live test added. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced for claim, volunteer and swap: each person ended with 11 PM to 7:30 AM and 7 AM to 3:30 PM the next day. Nobody is warned, the approver included. Manual scheduling warns.

### F-312 [P2] closed - Only the newest 100 publishes are kept, and they decide which days are published

**File:** `SQL `publish_schedule_unguarded`, `clear_schedule_for_departed_employee`; apps/web/src/app/api/schedule/published-ranges/route.ts:34`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** Frequent small publishes push out older rows, so days still published stop reading as published. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Purge by how long ago the period ended, not by count.
**Resolution:** Fixed 2026-12-28 (migration 202): a publish is dropped only once its period ended over two years ago and 100 newer ones exist. Live test added. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced: after 100 later publishes an earlier period has no row, though its shifts are still published. Staff's own shifts, Home and hours are unaffected. Non-editors lose the whole web grid for that period, and coverage and brackets read it as unpublished.

### F-313 [P3] closed - A request that ran out blocks new ones until the cleanup job

**File:** `SQL `create_shift_request_unguarded`, claim and volunteer; apps/web/src/lib/server/waiting-request-days.ts:21`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** The active-request checks read `status` and never `expires_at`. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Add `expires_at > now()` to each check.
**Resolution:** Fixed 2026-12-28 in migration 203 with a live test: a request past its end no longer blocks another, and lists offer its day again. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced, lowered to P3: a request now ends when its shift starts, so it matters mainly for a swap whose later shift stays blocked, and only until the next cleanup. The asker can cancel it.

### F-314 [P2] closed - The hourly job runs every 4 to 11 hours, and the missed-job alarm allows 4

**File:** `.github/workflows/cron-expire-requests.yml; apps/web/src/features/gridmaster/platform-jobs.ts:54; apps/web/src/app/api/cron/expire-requests/route.ts:30`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** GitHub's run history, Dec 21 to 28. Expiry alerts arrive late, invitations that lapsed over 6 hours before a run send none, and the Owners get false "never started" alerts. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** A reliable trigger, a 48 hour invitation lookback, and an allowed gap that fits it.
**Resolution:** Fixed 2026-12-29: Vercel runs both hourly jobs (the owner confirmed the Pro plan, which allows it), GitHub repeats them every six hours as a backup, and alerts look back 48 hours. The alarm keeps its 4 hours, which now fits the schedule.
**Second pass 2026-12-28:** reproduced with the real job code over 7 simulated days: 26 false or late alerts, to Owners and Engineering only. 18 were for the job that was about to start next in the same run. Requests lose nothing, since every action checks the expiry itself; only their alerts are late.

### F-315 [P2] closed - The calendar feed shows a day and night double as one wrong event

**File:** `apps/web/src/features/account/server/calendar-feed.ts:107`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** It uses the first shift's start and the last shift's end: 6 AM to 2 PM plus 11 PM to 7 AM becomes 6 AM to 7 AM. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** One event per shift.
**Resolution:** Fixed 2026-12-28 with tests. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced: 6 AM to 2 PM plus 11 PM to 7 AM gives one event from 6 to 7 AM. A split shift with a gap shows as one block. Single overnight shifts and absences are right.

### F-316 [P3] closed - An organization can lose its last Super Admin who can sign in

**File:** `apps/web/src/app/api/auth/delete-account/route.ts:116; apps/web/src/app/api/cron/return-from-away/route.ts:374`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** These count memberships, and a suspended Super Admin's still counts. `anotherSuperAdminCanSignIn` does it right. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Use that helper in each path.
**Resolution:** Fixed 2026-12-28 with tests: a failed check counts as the only Super Admin, never as not. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** confirmed: no database rule stops it. Only suspended Super Admins are miscounted, not offboarded ones. `api/auth/gdpr-erase/route.ts:100` has it too. Lowered to P3: it needs every other Super Admin suspended first, and DubGrid can recover it.

### F-317 [P2] closed - Two open Checkout pages can create two subscriptions

**File:** `apps/web/src/app/api/stripe/create-checkout/route.ts:115`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** Already-subscribed is checked only when a page is created. A Stripe dashboard setting may prevent it; not checked. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Expire open sessions first, and alert on a second live subscription.
**Resolution:** 2026-12-28: open checkouts are closed before a new one starts, and two live subscriptions raise an alert. Stripe's one-subscription setting stays the owner's to turn on. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** traced: the webhook replaces the first subscription in the database with no alert, while Stripe keeps billing both. Still depends on Stripe's one-subscription setting.

### F-318 [P2] closed - Two schedulers filling the same empty cell overwrite each other

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:6101,6652; SQL `write_schedule_cell_snapshot_any_kind``
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** An empty cell sends no expected version, and a NULL version skips the check. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Send a was-empty flag, as drag and drop does.
**Resolution:** Fixed 2026-12-28 (migration 202): a save says the day was empty, and a shift there now is a conflict. Live and route tests added. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced: the second save wins with no error. The window is the delay before the first person's change arrives. Sending version 0 doesn't fix it, since new cells start at 0.

### F-319 [P2] closed - A repeating shift can't cross planned time away

**File:** `SQL `create_shift_series`, `reschedule_shift_series``
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** Only the start date is checked, so `refuse_unschedulable_employee` rolls the whole series back. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Skip those days and say how many.
**Resolution:** Fixed 2026-12-28 (migration 202): repeats skip days someone is away or has left, and the message says how many. Live test added. A repeat can also be changed while its person is away today.
**Second pass 2026-12-28:** reproduced, narrower: it works when the time away has an absence and Keep existing is chosen; otherwise the whole series is refused. A planned last day does the same.

### F-320 [P2] closed - Making a shift repeat erases its custom times

**File:** `SQL `create_shift_series``
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** The origin day is rewritten with NULL custom times, just after they were saved. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Leave the origin day's times alone, and say what repeats use.
**Resolution:** Fixed 2026-12-28 (migration 202): a repeat keeps the shift's own times. Live test added. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced: 9 AM to 1 PM was gone from the first day and every repeat.

### F-321 [P2] closed - A status change removes the open shift a call-off left

**File:** `SQL `clear_schedule_for_departed_employee`, `close_shift_requests_on_suspension`, `expire_shift_requests_on_employee_archive``
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** All three expire every row where the person is the requester, which includes the vacated shift that is nobody's own request. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Leave rows with a `parent_request_id` open.
**Resolution:** Fixed 2026-12-28 (migration 202): the open shift an approved call-off left stays open when that person is suspended, archived or cleared. Live test added. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced for suspended, offboarded and Away with no return date. Away that ends before the shift leaves it open.

### F-322 [P3] closed - Saving more than 500 recurring changes always fails

**File:** `apps/web/src/app/api/schedule/recurring/route.ts:118; apps/web/src/components/staff/RecurringScheduleSection.tsx:1070`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** The client sends every change in one request and the server refuses over 500. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Send chunks.
**Resolution:** Fixed 2026-12-28: the editor saves in groups the server accepts, and a failure keeps what wasn't saved. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** confirmed in code, lowered to P3: it takes over 500 single picks saved at once (72 people over 7 days). The edits stay on screen.

### F-323 [P2] closed - Failed loads read as empty on the person page, My profile and Publish History

**File:** `apps/web/src/components/staff-detail/tabs/ScheduleTab.tsx; apps/web/src/components/PublishHistoryPanel.tsx:635`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** The error is never passed or shown. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Pass the error and offer Try again.
**Resolution:** Fixed 2026-12-28 with tests. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** confirmed in code for all three; no error is read or passed, and there is no retry. F-346 makes it happen every time on a person's Year view.

### F-324 [P2] closed - Home keeps old shifts after the live connection drops

**File:** `apps/web/src/hooks/useOrgRealtimeInvalidation.ts:318`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** A reconnect refreshes the bootstrap and requests, not shifts, for people without the drafts topic. Timing not observed. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Invalidate shifts, staff, publish history and reports too.
**Resolution:** 2026-12-28: a reconnect refreshes everything the channel keeps current, published shifts included. The refresh after a reconnect also restarts reads that began before it.
**Second pass 2026-12-28:** reproduced for the missing invalidation. A real offline-to-online change does refetch, so only a dropped socket with the browser still online leaves Home stale.

### F-325 [P2] closed - A sign-in limit from Supabase reads as a wrong password

**File:** `apps/web/src/app/api/auth/login/route.ts:604; packages/mobile-api-core/src/auth.ts:178`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** Only no status or 500 and above counts as an outage, so a 429 answers 401. Sign-ins leave from our servers, so per-IP limits are shared. Production's limits not checked. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Answer 429 as busy, and review the limits.
**Resolution:** 2026-12-28: a 429 from Auth answers 503 as busy on web and phone. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** web login confirmed in code, the app reproduced with a test. Two-factor at web sign-in is not affected: it already says to wait. Reach depends on production's limits.

### F-326 [P2] closed - Changing a manager's role in the app always fails without a staff record

**File:** `apps/web/src/features/mobile/server/routes/management-user.ts:107`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** It writes `org_role` directly, which `guard_org_role_change` refuses for every caller. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Use `changeMobileMembershipOrgRole`, as the sibling routes do.
**Resolution:** 2026-12-28: the role goes through `change_user_role`, then the departments. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced against the live trigger as `service_role` (rolled back): a changed role is refused, the same role passes. Only members with no staff record are affected; the web works.

### F-327 [P2] closed - The app's People tab fails for a large organization

**File:** `packages/data-access/src/mobile.ts:575,1603`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** Every person's id goes in one URL; see the publish alerts entry for the limits. The page is also ordered by first name alone. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Chunk the ids and add `id` to the order.
**Resolution:** 2026-12-28: ids are read 150 at a time and people sort by name then id. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced for the query: fails at 200 employee records, archived ones included for managers.

### F-328 [P2] closed - Change history and the Activity Log are cut at 1,000 days

**File:** `apps/web/src/lib/audit/publish-days.ts:97`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** One unpaged read covers every publish in the page's span. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Page it and chunk the ids.
**Resolution:** 2026-12-28: publishes and their days are read in pages, and Publish History reads the rest of a publish cut at 1,000. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** confirmed; over 207 changed people the whole Activity Log page fails. Publish History is cut too: a direct test returned exactly 1,000 of 1,523 embedded rows.

### F-329 [P2] closed - Cleanup jobs can get stuck on a backlog

**File:** `apps/web/src/app/api/cron/prune-notifications/route.ts:50; packages/data-access/src/push-delivery.ts`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** 500 ids in one URL is refused locally, so each run fails on the same rows. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Delete in chunks of 150.
**Resolution:** 2026-12-28: cleanup deletes and push receipts work 150 ids at a time. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced locally at 209 ids. The push receipts job sends up to 1,000, so two publishes to 150 phones are enough, after which dead phones are never turned off. Hosted limit unknown.

### F-330 [P2] closed - One publish sends many live messages and every client refetches at once

**File:** `SQL `broadcast_table_change` triggers; apps/web/src/hooks/useOrgRealtimeInvalidation.ts`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** The reviewer measured 196 messages for 22 cells. The plan's quota was not checked.
**Suggested fix:** One message per publish, and jitter on the refetch.
**Resolution:** Fixed 2026-12-28 (migration 202): one live message per change in a transaction, and refetches after a publish are spread over two seconds. Tests added. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** measured: 10 messages per published day, 5 of them to the Gridmaster topic; clients refetch together with no spread. The plan's quota was not checked.

### F-331 [P3] closed - Ten invitations per 10 seconds from one shared address

**File:** `apps/web/src/app/api/invitations/register/route.ts:50`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** People joining together on one Wi-Fi share a per-IP limit. It clears in seconds.
**Suggested fix:** A looser per-IP limit plus one per token.
**Resolution:** Fixed 2026-12-28 with tests: 300 accounts in 10 minutes per network, and 5 tries in 15 minutes per invitation. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** confirmed in code, lowered to P3.

### F-332 [P2] closed - A new iPhone keeps the old phone's push token

**File:** `apps/mobile/src/features/notifications/hooks/usePushRegistration.ts:26`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** The stored token is returned forever and moves with an encrypted backup. Device behavior not tested. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Ask Expo again when a registration is due, and store it for this device only.
**Resolution:** Fixed 2026-12-28 with tests: the push token is asked for again whenever a registration is due, and kept on this device only. Not run on a phone. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** confirmed in code. The stored token is never cleared or asked for again, and it is kept with the default keychain setting, which a device transfer or encrypted backup carries over. Receipt cleanup doesn't heal it, since the next renewal sends the same token. Android isn't affected. Not run on two iPhones.

### F-333 [P2] closed - One unknown alert type stops the app's Alerts screen

**File:** `packages/contracts/src/mobile.ts:1535; apps/mobile/src/shared/lib/api.ts:1155`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** A closed enum parses the whole page, so a new server type breaks installed apps. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Drop or neutralize rows the app can't read.
**Resolution:** Fixed 2026-12-28 with tests: a value this version doesn't know becomes a neutral one or drops its own row, and never fails the page. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** reproduced with a test: one unknown `type` fails the whole page. The same class covers other closed values in `packages/contracts/src/mobile.ts`: request event kinds, request type and status, bootstrap roles and settings, person status, cell and change kinds. No minimum-version gate can help while the app version stays 1.0.0. P1 before the app is distributed.

### F-334 [P2] closed - Signing out offline leaves push on

**File:** `apps/mobile/src/features/profile/screens/ProfileScreen.tsx:247; apps/mobile/src/shared/lib/auth-reset.ts`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** The server never hears of it and nothing retries; the app can also say sign-out failed. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Unregister on the device and retry the call later.
**Resolution:** Fixed 2026-12-28 with tests: signing out always works offline, push stops on the phone at once, and the server is told when it can be reached. Not run on a phone. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** confirmed in code. The person is signed out on the device, but the message says it failed, and the push token stays on at the server until someone signs in on that phone.

### F-335 [P3] closed - Opened offline after an hour, the app hides the saved schedule

**File:** `apps/mobile/src/shared/providers/AuthSessionProvider.tsx:251`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** A failed refresh ends in the connection screen though the schedule is stored. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Show the saved schedule read only.
**Resolution:** Fixed 2026-12-28 with tests: with an expired token and no connection the app opens on the saved schedule, up to 24 hours old. Not run on a phone. Re-reviewed 2026-12-28.
**Second pass 2026-12-28:** confirmed in code, lowered to P3: no product rule promises offline reading. Within the hour the same cold start does open from stored data.

### F-336 [P2] fixed - The mobile app reports no crashes

**File:** `apps/mobile/app/_layout.tsx`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** No reporting library or error report exists in the app. Traced in code and the live local SQL; not reproduced in the running app.
**Suggested fix:** Add crash reporting.
**Resolution:** Fixed 2026-12-29: release builds report errors and crashes to Sentry by user and organization ID only, and follow the Error Reporting switch.
**Second pass 2026-12-28:** confirmed; a recorded deferral (`apps/mobile/AGENTS.md:161`), so a release-readiness item rather than a defect.

### F-337 [P3] closed - Smaller readiness gaps from the December 28 review

**File:** `several`
**Found:** 2026-12-28 by /audit (scope: full, partial coverage; lens: all)
**Why it matters:** Schedule and person CSV exports lack the UTF-8 mark; schedule saves have no timeout; Windows-encoded staff imports are refused with a misleading message; deleting an organization ignores a failed subscription read; and, reported by reviewers and not re-read: import alerts one by one, partial recurring fills, Stripe event claims left by a killed function, `change_user_role` without fresh proof, `get_org_directory` ignoring View employee details, unpaged staff exports.
**Suggested fix:** Fix each on its own.
**Resolution:** Fixed 2026-12-28: save time limits, one alert per import, abandoned Stripe claims, paged staff exports, Windows-encoded imports, export marks, and the directory function closed to direct calls. A partly filled recurring fill still heals on a retry, and change_user_role still takes no fresh proof when called directly. A deadline that passes while the answer is being read counts too.
**Second pass 2026-12-28:** each item re-checked. Right as written: no save timeout, alerts one by one (in-app only), partial recurring fill (a retry heals it), Stripe event claims, unpaged staff exports (from 1,000 records, archived included). Corrected: the person and operations exports do have the mark, the Schedule and shift records exports don't; a Windows-encoded import isn't refused, its accented rows are; `change_user_role` and `get_org_directory` are guarded in our routes and open only through the data API, where an Admin without the permission read 50 people's contact details in a test. The failed subscription read is now F-339.

### F-338 [P2] closed - A person's data export includes managers' notes about them

**File:** `apps/web/src/app/api/auth/data-export/route.ts:54`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: security)
**Why it matters:** It selects every column of the caller's `employees`, `profiles` and `organization_memberships` rows, so it returns `contact_notes`, `status_note`, `terminated_reason` and who acted. `employeeForSelf` keeps these from the person everywhere else. No screen links the route, but any signed-in member with fresh proof can call it. Confirmed in code, not run.
**Suggested fix:** Name the columns, leaving internal notes out, and pin it in the route's test.
**Resolution:** 2026-12-28: the export names its columns and leaves out notes, reasons and who acted. Re-reviewed 2026-12-28.

### F-339 [P2] closed - Deleting an organization can leave its subscription billing

**File:** `apps/web/src/app/api/organizations/delete/route.ts:133`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The subscription read's error is never checked. Reproduced with a test: with the read failing, the route answered success, cancelled nothing and logged nothing. The purge job doesn't cancel either.
**Suggested fix:** Treat a failed read as a failed cancellation and report it.
**Resolution:** 2026-12-28: a failed subscription read reports that billing wasn't canceled. Re-reviewed 2026-12-28.

### F-340 [P2] closed - A new schedule is announced as a changed one

**File:** `apps/web/src/features/notifications/server/publish-alerts.ts:57`; `apps/web/src/features/notifications/server/shift-change-alert.ts:105`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** Nothing here leaves out a period's first publication, so everyone gets "Your schedule changed on 14 days" for a schedule they never had. The product rule (2026-12-05) says a first publication is never a change, in alerts too. Confirmed in code; the alert text was seen in a test.
**Suggested fix:** For days no earlier publish covered, say a new schedule is out, with its dates, and keep "changed" for the rest. The wording is the owner's call.
**Resolution:** Fixed 2026-12-28 with a test: days no earlier publish covered are announced as a published schedule, with their dates, and changed days keep the changed alert. The owner may still reword it. Re-reviewed 2026-12-28.

### F-341 [P2] closed - Import Previous Schedule reports only its first 1,000 days

**File:** `apps/web/src/app/api/schedule/manage/route.ts:1965`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: performance)
**Why it matters:** The function returns a row per filled day and PostgREST stops at 1,000: the same dry run gave 1,477 rows in SQL and 1,000 through the API. Every day is copied, but the preview, result, skipped list and activity log count only the first 1,000 (75 people over 2 full weeks).
**Suggested fix:** Return counts and only the skipped rows, or page it on a stable order.
**Resolution:** Fixed 2026-12-28 (migration 202): the import returns its outcomes as one value, so the row limit can't cut them. Live test added. Re-reviewed 2026-12-28.

### F-342 [P2] closed - Highlight changes misses days past 1,000 in one publish

**File:** `apps/web/src/app/api/schedule/publish-history/recent/route.ts:72`; `apps/web/src/app/api/schedule/publish-history/route.ts:66`; `packages/data-access/src/mobile.ts:1008`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: performance)
**Why it matters:** The changes are an embedded list, which is capped at 1,000 per publish (measured on another embedded list). The banner's count comes from a column and stays full, so it counts more than the grid marks.
**Suggested fix:** Read the changes in their own query, paged on `id`.
**Resolution:** 2026-12-28: a publish cut at 1,000 days is read in full on the web and the phone. Re-reviewed 2026-12-28.

### F-343 [P3] closed - Reads and id lists that fail only at large sizes

**File:** `apps/web/src/app/api/organizations/users/route.ts:43`; `apps/web/src/features/billing/server.ts:274`; `apps/web/src/app/api/import/employees/route.ts:93`; `apps/web/src/features/test-sandbox/server.ts:102`; `apps/web/src/app/api/auth/data-export/route.ts:107`; `apps/web/src/app/api/cron/expire-requests/route.ts:78`; `apps/web/src/app/api/cron/sandbox-cleanup/route.ts:63`; `packages/data-access/src/mobile.ts:1666`; `apps/web/src/features/schedule/server/request-work-limits.ts:46`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: performance)
**Why it matters:** Over about 205 members, the access window shows a linked person as having no account. Past 1,000 staff records, archived included, seats are undercounted, and import and Practice Mode miss people. The other id lists need over 205 items at once. None is reachable at 150 staff today. Some of these were read by the reviewer only.
**Suggested fix:** Page on `id` and chunk ids with the shared helpers.
**Resolution:** Fixed 2026-12-28 with tests: each list named is read in pages and by groups of ids. Re-reviewed 2026-12-28.

### F-344 [P3] closed - Deleting your own account leaves your staff record working and unlogged

**File:** `apps/web/src/app/api/auth/delete-account/route.ts:107,157,216`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** For someone who can delete directly, the staff record only loses its account link, so they stay Active with their shifts and requests. The `account.deleted` entry has no `org_id`, so the organization's Activity Log never shows it, and nobody is alerted. The only-Super-Admin check also ignores a failed memberships read and lets the deletion go on. Confirmed in code.
**Suggested fix:** Write the entry per organization, alert the other Super Admins, and stop on a failed read. Whether to require offboarding first is the owner's call.
**Resolution:** Fixed 2026-12-28 with tests: each organization's Activity Log records the deletion and its Super Admins are told, including that the staff record is still active. Deleting without being offboarded first stays allowed. Re-reviewed 2026-12-28.

### F-345 [P3] closed - Some CSV files run a cell that starts with a formula sign

**File:** `apps/web/src/features/organization/server/csv-exports.ts:19`; `apps/web/src/lib/export-csv.ts:33`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: security)
**Why it matters:** A manager's note or a shift name starting with `=` or `@` reaches Excel as a formula. Reproduced on the writer; only people who can already edit such text could do it. Reports exports are guarded.
**Suggested fix:** Share the Reports writer, with its UTF-8 mark, and strip the guard again on staff import.
**Resolution:** Fixed 2026-12-28 with tests: every CSV we write goes through one module with the formula guard and the UTF-8 mark, and the staff import reads its own exports back unchanged. Re-reviewed 2026-12-28.

### F-346 [P2] closed - A person's Year view always comes up blank

**File:** `apps/web/src/components/staff-detail/StaffDetailPage.tsx:889; apps/web/src/lib/db/employees.ts:330`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** Year is padded to whole weeks, about 370 days, and the read refuses more than 366, so it fails before any request and shows an empty year (F-323). The refusal was reproduced for 2025 to 2028; the screen was not opened. My profile isn't affected.
**Suggested fix:** Raise the limit to cover the padded weeks, and show load errors.
**Resolution:** Fixed 2026-12-28 with tests. Re-reviewed 2026-12-28.

### F-347 [P1] closed - The app tells a manager "No shifts yet" when their shifts failed to load

**File:** `apps/mobile/src/features/dashboard/hooks/useMyHomeSections.ts:62; apps/mobile/src/features/dashboard/screens/AdminHomeScreen.tsx:293`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The phone's version of F-305, for managers who also work shifts: a failed schedule read counts as loaded, and `scheduleError` is never used, so the calm page says no shifts are published. Reproduced with the real hooks. Staff Home shows an error correctly.
**Suggested fix:** Pass `scheduleError` into the screen's error for My schedule.
**Resolution:** 2026-12-28: the phone's Home shows the error with Try again, never the calm page. The error sits under the header, so other weeks and Team stay in reach.

### F-348 [P2] closed - People says there are no staff when the list failed to load

**File:** `apps/web/src/hooks/useEmployees.ts:164,188; apps/web/src/app/(app)/people/PeoplePageContent.tsx:83`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The hook returns only `loading`, so a failed read shows "No active staff. Add your first staff member." Confirmed in code.
**Suggested fix:** Return the error and offer Try again.
**Resolution:** Fixed 2026-12-28 with tests. Re-reviewed 2026-12-28.

### F-349 [P2] closed - Settings can permanently delete something in use when a check fails

**File:** `apps/web/src/app/api/settings/config/route.ts:1264-1437`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The checks that choose between archiving and deleting read counts and ignore their errors, so a failed count reads as unused. Deleting a schedule area also deletes its shifts and coverage. Needs a database error at that moment. Confirmed in code.
**Suggested fix:** Throw on any error, as the neighboring checks do.
**Resolution:** Fixed 2026-12-28 with tests. Re-reviewed 2026-12-28.

### F-350 [P3] closed - The only-Super-Admin check passes when its read fails

**File:** `apps/web/src/app/api/auth/delete-account/route.ts:108; apps/web/src/app/api/auth/gdpr-erase/route.ts:88; apps/web/src/features/account/server/account-deletion.ts:56; apps/web/src/app/api/cron/return-from-away/route.ts:378; apps/web/src/features/employees/server/status-change.ts:464`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The memberships error is dropped, so the check is skipped. Needs a failed read at that moment. The first path was re-read; the others are the reviewer's.
**Suggested fix:** Stop on a failed read; fix with F-316.
**Resolution:** Fixed 2026-12-28 with tests: a suspended Super Admin no longer counts as someone who can sign in. Re-reviewed 2026-12-28.

### F-351 [P3] closed - Smaller places where a failed read is ignored

**File:** `several`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The bell says "No alerts" (`NotificationBell.tsx:72`); the data export returns 200 with sections missing; approval warnings disappear; alert sending finds no approvers or misses a turned-off email; a Stripe invoice event is dropped when its organization can't be looked up; added open shifts and Corrected marks vanish; a new person gets seniority 1. Mostly the reviewer's reading, not all re-checked.
**Suggested fix:** Read the error and fail, or say so.
**Resolution:** Fixed 2026-12-28: each read named says it failed instead of showing nothing. The phone's work-limit line still drops out when its check fails. Not run in a browser. Try again also reloads the added open shifts.

### F-352 [P2] closed - A Super Admin can't pay until setup is finished, and a locked one can't finish setup

**File:** `apps/web/src/app/api/stripe/create-checkout/route.ts:64; apps/web/src/app/api/stripe/checkout-complete/route.ts:46; apps/web/src/app/api/stripe/billing-portal/route.ts:58`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The three payment routes allow a locked organization but not an unfinished setup, and Settings allows the opposite. After the trial ends with setup unfinished, both are refused, and only DubGrid can free them. F-302 puts an organization in the same state. Reproduced on the real access check.
**Suggested fix:** Pass `allowDuringSetup: true` in all three.
**Resolution:** 2026-12-28: billing routes work during setup. Re-reviewed 2026-12-28.

### F-353 [P2] closed - A locked organization can't download its data or delete itself

**File:** `apps/web/src/app/api/organizations/export/route.ts:46; apps/web/src/app/(app)/settings/page.tsx:143`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The export refuses a locked organization, and a locked Super Admin sees only the billing page, so Delete organization is out of reach though its route allows it. Confirmed in code.
**Suggested fix:** Allow the export when locked and offer both on the locked billing page.
**Resolution:** Fixed 2026-12-28 with tests. Re-reviewed 2026-12-28.

### F-354 [P2] closed - Stripe events are refused while payments are switched off, with no catch-up

**File:** `apps/web/src/app/api/stripe/webhook/route.ts:63; apps/web/src/lib/payments-return.ts`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** Every event gets a 503 while the switch is off. If that outlasts Stripe's retries (about 3 days, not checked), a payment or cancellation in that time is never recorded, and nothing re-reads subscriptions afterward.
**Suggested fix:** Keep processing events while the switch is off, or re-read every subscription when it returns.
**Resolution:** 2026-12-28: Stripe events are recorded while the billing switch is off. Re-reviewed 2026-12-28.

### F-355 [P3] closed - Smaller operations gaps

**File:** `several`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** Ten audit log inserts ignore a returned error, exports, deletions and publishes included. A failed account lookup reads as no account in `contact-conflicts.ts:90,259` and `users/check-email/route.ts:86`. The trial-ending reminder matches one exact day, so a skipped run never sends it. Requests are marked expired before their alerts go out, and email and push calls have no timeout. A missing `CRON_SECRET` stops every job and the health check doesn't say so. The requests export prints `calloff` instead of Call-off (`archive-export.ts:21`). A failed read during a Stripe event answers 200, so the event is lost (`lib/stripe.ts:606-656`). Partly the reviewer's reading.
**Suggested fix:** Fix each on its own.
**Resolution:** Fixed 2026-12-28 with tests: a lost audit entry is logged, a failed account lookup no longer reads as no account, missed reminders and expiry alerts are made up, outside calls have time limits, and the health check says whether scheduled jobs are set up. Re-reviewed 2026-12-28.

### F-356 [P3] closed - A profile change request can carry area and role ids nobody checked

**File:** `apps/web/src/features/account/server/profile-change-requests.ts:32,538`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** Every other staff write checks these ids against the organization; this one stores and applies them as sent, so an archived, unqualified or unknown role can be approved. The database accepted an unknown id in a rolled-back test and refused a department. Nothing from another organization is shown.
**Suggested fix:** Call `validateStaffOrgReferences` when the request is made and again at approval.
**Resolution:** Fixed 2026-12-28 with tests: a profile change is checked against the organization's own lists when asked and when approved. Re-reviewed 2026-12-28.

### F-357 [P3] closed - A customer can set two fields only DubGrid should

**File:** `apps/web/src/app/api/organizations/settings/route.ts:75`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** `featureOverrides` and `dataRetentionDays` are accepted from an organization's own admins through a hand-made request. Nothing acts on either today; it changes what Gridmaster shows.
**Suggested fix:** Refuse both unless the caller is on the DubGrid team.
**Resolution:** Fixed 2026-12-28 with a test: only the DubGrid team can send those two settings. Re-reviewed 2026-12-28.

### F-358 [P3] closed - The busiest signed-in routes have no rate limit

**File:** `apps/web/src/app/api/schedule/manage/route.ts; apps/web/src/app/api/schedule/requests/route.ts; apps/web/src/app/api/settings/config/route.ts; apps/web/src/app/api/employees/manage/route.ts`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** A signed-in member, or a client stuck in a loop, can repeat heavy reads and writes without a limit. Not exercised.
**Suggested fix:** A generous limit per person on each.
**Resolution:** Fixed 2026-12-28 with tests: 1,000 requests a minute per person on the four busiest routes, and requests go through when Redis is down. Re-reviewed 2026-12-28.

### F-359 [P2] closed - Any signed-in member can read everyone's shift requests and the managers' notes on them

**File:** `supabase/migrations (policy shift_requests_select, column grants on shift_requests)`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The apps show staff only their own requests and open pickups, but the database lets any member of the organization read every request with their own sign-in: who called off, swapped or was declined, when, and the manager's note. Reproduced in a rolled-back transaction as a plain User; policy and grants re-read. One organization only.
**Suggested fix:** Limit the policy to approvers, the people on the request and open pickups offered to everyone, and stop granting `admin_note` and `admin_user_id`.
**Resolution:** Fixed 2026-12-28 (migration 202): staff read their own requests and open ones through the data API, never a manager's note or who wrote it. Live test added. Re-reviewed 2026-12-28.

### F-360 [P2] closed - Invitations sent from the phone have no sending limit

**File:** `apps/web/src/features/mobile/server/routes/person-invitation.ts; apps/web/src/features/mobile/server/routes/management-users.ts; apps/web/src/features/mobile/server/routes/management-user-invitation.ts`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The web limits invitations per sender and per address; the phone routes call no limiter, so someone who manages staff can email one address without end, which can hurt delivery for every customer. The phone contact checks (`profile-contact-check.ts`, `people-contact-check.ts`) have none either. Confirmed by search; not exercised.
**Suggested fix:** Apply the web's limiters in the phone routes.
**Resolution:** 2026-12-28: the phone's invitations share the web's limits per sender and per address, and contact checks are limited. The phone's role and department changes that send an invitation count as well.

### F-361 [P3] closed - An Admin without any request or staff permission can cancel someone's waiting request

**File:** `supabase/migrations (cancel_shift_request_unguarded); packages/mobile-api-core/src/shift-requests.ts:693`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The database accepts any Admin role, and the phone route adds no check; the web does. Reproduced in a rolled-back transaction, and the function was re-read.
**Suggested fix:** Require approve, edit-shifts or manage-staff permission in the function when the caller isn't the requester.
**Resolution:** Fixed 2026-12-28 in migration 203 with a live test: canceling for someone else needs approve requests, edit shifts or manage staff. Re-reviewed 2026-12-28.

### F-362 [P3] closed - The database lets signed-in people read or change a little more than the apps do

**File:** `supabase/migrations (invitations_select, admin_memberships_select, own_locks_only, members_select_schedule_cells, shift_series_select, hidden_internal_user_ids)`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** An Admin without View employee details can read invitees' emails and members' phones. A person can delete their own forced sign-out lock (reproduced: it lets them sign in again at once instead of after 5 minutes, only after a forced sign-out; suspended and removed people stay refused). Staff can see that a draft exists for a person and day, and repeating shifts. Anyone signed in can list the ids of DubGrid's internal accounts. Each needs a hand-made request; reproduced by the reviewer, policies re-read except the last.
**Suggested fix:** Tighten each policy, and revoke writes on `jwt_refresh_locks`.
**Resolution:** Fixed 2026-12-28 in migration 203 with live tests for each table named, the staff directory function and the internal account ids. Re-reviewed 2026-12-28.

### F-363 [P2] closed - A phone whose clock runs slow is signed out as each session token expires

**File:** `apps/mobile/src/shared/lib/api.ts:172,236; apps/mobile/src/shared/lib/auth-reset.ts:100; apps/web/src/lib/auth/verify-token.ts:198`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** The app decides whether its token has expired by the phone's own clock. More than about 2 minutes slow, it keeps sending an expired token, gets a 401, finds no newer one and signs the person out. Only phones with the time set by hand. Confirmed in code, not run on a device.
**Suggested fix:** On a 401 with the same token, refresh the session once and retry before signing out.
**Resolution:** Fixed 2026-12-28 with tests. Re-reviewed 2026-12-28.

### F-364 [P3] closed - An overnight shift's page drops On duty after midnight

**File:** `apps/mobile/src/features/schedule/lib/hero-status.ts:35`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** Any date before today reads as done, so at 3 AM Home says On duty while the shift's own page doesn't. Reproduced on the helper.
**Suggested fix:** Treat yesterday's shift as active until its end when it crosses midnight.
**Resolution:** Fixed 2026-12-28 with a test: an overnight shift stays On duty until it ends. Re-reviewed 2026-12-28.

### F-365 [P3] closed - Two leftovers on the phone after a session ends

**File:** `apps/mobile/src/shared/lib/local-storage.ts; apps/mobile/src/features/auth/lib/warm-startup.ts:40`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** Deleting the iPhone app without signing out leaves the sign-in in the Keychain, so reinstalling opens it signed in. And a session ended elsewhere while the app was closed leaves up to a day of cached schedule on the device, which no screen shows. Confirmed in code.
**Suggested fix:** Clear the Keychain on a first launch after install, and clear the cache on any error that isn't a connection problem.
**Resolution:** Fixed 2026-12-28 with tests: a reinstall clears the old sign-in, and a refused session clears the saved schedule. Deleting a version older than this one can't be detected. Not run on a phone. Re-reviewed 2026-12-28.

### F-366 [P3] closed - A hand-made profile change request can mislead or block the managers' queue

**File:** `apps/web/src/features/account/server/profile-change-requests.ts:101; supabase/migrations (own_profile_change_requests_insert)`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** A member can insert their own request straight into the database with any name, email and old values, which the queue shows as stored. A malformed one makes the whole list fail to load for every manager until it is canceled. Approving still changes only the requester's own record. The insert was reproduced in a rolled-back transaction; the failing list is from the code.
**Suggested fix:** Revoke direct writes, read the name and current values live, and skip a row that can't be parsed.
**Resolution:** Fixed 2026-12-28: migration 203 removes direct writes; the queue reads names and current values live and skips a row it can't read. Tested. Re-reviewed 2026-12-28.

### F-367 [P2] closed - A double shift with its own times shows garbled hours

**File:** `apps/web/src/lib/shift-records.ts:86,109`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** Times for two shifts are stored together (`08:00|16:00`), but this treats them as one, so a person's Schedule list, its CSV and Home's hours card can read "8:00|16 AM - 2:00|22 PM". It happens when someone leaves early on a double or either shift has its own times. The hours total is right. Reproduced on the real function.
**Suggested fix:** Split on the separator and format each shift, using its regular times where it has none.
**Resolution:** Fixed 2026-12-28 with tests. Re-reviewed 2026-12-28.

### F-368 [P2] closed - Auto-build takes minutes for a large area

**File:** `packages/schedule-core/src/coverage-suggestions.ts:1556`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** Every step re-checks every gap and person. On an empty two weeks with one area, 40 people took 4.4 seconds and 150 people hadn't finished after 60. At 500 people each step froze for over a second. It doesn't hang and Stop works. Measured outside the browser; staff split across areas would be faster.
**Suggested fix:** Re-check only the days the last step changed.
**Resolution:** Fixed 2026-12-28: each step works out only the day and person it changed. Plans are identical to before in five random schedules and a permanent test; one area of 150 people, which hadn't finished after 60 seconds, takes about 13 on a busy computer. Re-reviewed 2026-12-28.

### F-369 [P3] closed - Auto-build can leave the last day short far ahead

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx:3329; apps/web/src/app/(app)/schedule/_lib/coverage-suggestions.ts:381`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** For a period ending more than about 90 days ahead, the page loads days only up to the period's end. Auto-build can't check the next day, so it schedules nobody on the last one. Reproduced in the engine; the page's part is from the code.
**Suggested fix:** Load a week beyond the period.
**Resolution:** Fixed 2026-12-28: the page loads a week beyond the period on both sides. Type-checked; not run in the app. Re-reviewed 2026-12-28.

### F-370 [P3] closed - The calendar feed names a time zone it doesn't define

**File:** `apps/web/src/lib/ical.ts:44`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** Events use `TZID` with no `VTIMEZONE` block, which the iCalendar standard requires. Many apps accept the zone's name anyway; Outlook wasn't tried, and wrong shift times there would matter.
**Suggested fix:** Try the feed in Outlook, then add the block or send UTC times.
**Resolution:** Fixed 2026-12-28: the feed sends exact UTC moments, so no app has to know the zone's name. Outlook itself wasn't tried. Re-reviewed 2026-12-28.

### F-371 [P3] closed - Anyone who knows an email can block its web sign-in for a while

**File:** `apps/web/src/app/api/auth/login/route.ts:488; apps/web/src/lib/auth/recovery-request.ts:61`
**Found:** 2026-12-28 by /audit (scope: full, second pass; lens: all)
**Why it matters:** 15 wrong passwords in 15 minutes, or 5 reset requests, stop that person signing in or resetting, whoever sent them. It looks like a deliberate trade-off against password guessing.
**Suggested fix:** The owner's call: keep it, or count by email and network together.
**Resolution:** Fixed 2026-12-29, the owner leaving the choice to us: 15 wrong passwords count per email and network (an IPv6 /64 is one), with 60 per email across all networks, spent only by attempts the first limit admits. Reset requests keep 5 per email: whoever sends them, the reset emails still reach the person.

### F-406 [P1] fixed - A live-update channel the server closed never came back

**File:** `packages/realtime-core/src/table-changes.ts`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** Reproduced on the local stack: when a channel's token runs out before a new one reaches it, the server closes the channel. The Supabase client rejoins after an error but never after a close, so web and phone stop hearing changes until a reload while the socket still looks healthy.
**Suggested fix:** As resolved.
**Resolution:** Fixed on fix/live-updates-everywhere. A closed channel is opened again with a refreshed token (2 seconds, doubling to a minute) and everything it keeps current is read again. The Schedule page's own two channels do the same (`useChannelRejoin`).

### F-407 [P1] fixed - The open web Schedule missed changes made anywhere but another open Schedule

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** The grid refreshed only on messages other browsers sent, so an approval, a correction, a status change that clears shifts or a cleared area did not show until the tab was hidden and shown again. Corrected marks, the publish banner and Highlight changes were behind in the same way.
**Suggested fix:** As resolved.
**Resolution:** Fixed on fix/live-updates-everywhere. `useScheduleLiveRefresh` follows the database's own messages, waits for a burst to settle, skips a change a newer read already holds, and refreshes the grid, published days, banner and corrected marks.

### F-408 [P1] fixed - The phone ignored open shifts added or removed by a scheduler

**File:** `apps/mobile/src/shared/hooks/useMobileRealtimeInvalidation.ts`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** `day_staffing_needs` was not followed, so someone could try to claim a shift that was gone, or not see a new one.
**Suggested fix:** As resolved.
**Resolution:** Fixed on fix/live-updates-everywhere. The phone follows it and refreshes requests, the schedule and Home.

### F-409 [P1] fixed - A refresh right after a change could be answered with the old data

**File:** `apps/web/src/features/mobile/server/auth.ts; apps/web/src/app/api/organization/bootstrap/route.ts; packages/realtime-core/src/org-scoped-subscription.ts`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** The phone's bootstrap reused a sign-in context for 5 seconds, and the web's 30-second settings copy could be filled from a 5-second one still holding the old values. No later change corrected the screen.
**Suggested fix:** As resolved.
**Resolution:** Fixed on fix/live-updates-everywhere. The bootstrap resolves the context again, the 30-second copy is read straight from the database, and a settings change is read once more after 6 seconds.

### F-410 [P1] fixed - Gridmaster pages did not update for the working roles, nor most lists for anyone

**File:** `apps/web/src/components/QueryProvider.tsx`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** Only Owners and Administrators hear platform changes, and emails, notes, data requests, legal holds, the team, switches and problems send none.
**Suggested fix:** As resolved.
**Resolution:** Fixed on fix/live-updates-everywhere. Every Gridmaster list refreshes each minute while its tab is in view, and on return to the tab (every 5 minutes for the costly ones). An edit open on an organization's details survives a refresh and its save still catches a conflict.

### F-411 [P2] fixed - Saving Display or Labels could undo another admin's change

**File:** `apps/web/src/components/settings/DisplayMode.tsx; OrganizationLabels.tsx`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** Both forms kept the values they opened with, so a later Save put them back.
**Suggested fix:** As resolved.
**Resolution:** Fixed on fix/live-updates-everywhere. A changed setting resets the form, as Schedule Rules already did.

### F-412 [P2] fixed - Invitations, preferences and profile requests did not update on the pages that show them

**File:** `apps/web/src/components/staff/MembersSection.tsx; components/account/ProfilePanel.tsx`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** People read invitations once per visit, a person's page and My profile read requests under keys nothing refreshed, and shift and job preferences announced no change.
**Suggested fix:** As resolved.
**Resolution:** Fixed on fix/live-updates-everywhere. Invitations and requests are queries under refreshed keys. Preferences are too, but the database announces them only once the follow-up migration lands (F-416).

### F-413 [P2] fixed - On the phone, a changed permission or a quick reopening kept old data on screen

**File:** `apps/mobile/src/features/auth/hooks/useOwnRoleChangeNotice.ts; apps/mobile/src/shared/lib/query-persistence.ts`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** Only a role change refreshed other pages, and data restored within 5 minutes counted as current. The management list and swap choices missed several changes too.
**Suggested fix:** As resolved.
**Resolution:** Fixed on fix/live-updates-everywhere. Any permission change refreshes everything, restored data is always read again, and the missing refreshes are mapped.

### F-414 [P3] fixed - Smaller places that waited for a reload

**File:** `apps/mobile/src/features/auth/hooks/useOrgToday.ts; OrganizationLockedScreen.tsx; apps/web/src/components/profile/NotificationPreferences.tsx`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** The phone's pages kept yesterday past midnight, a reopened organization stayed locked on screen, notification settings ignored another device, reports kept old names, and "Your schedule changed" stayed after being read elsewhere.
**Suggested fix:** As resolved.
**Resolution:** Fixed on fix/live-updates-everywhere. Each now follows its change; `realtime-coverage.integration.test.ts` fails when a table announces changes an app does not follow.

### F-415 [P3] open - A few open windows keep what they opened with

**File:** `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx (open shift popups); the alerts page after Show older`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** An open shift popup shows the shift as it was when opened, and the alerts list stops adding new alerts once older ones are shown. The server still refuses an outdated action.
**Suggested fix:** Read the row from the live list by its key, and merge new alerts into the first page.
**Resolution:**

### F-416 [P3] open - Preferences, and "Your schedule changed" read elsewhere, wait for a migration

**File:** `supabase/migrations`
**Found:** 2026-12-30 by /audit (scope: live updates on web, phone and Gridmaster; lens: quality)
**Why it matters:** The apps already listen for changes to shift and job preferences and to `schedule_change_views`, but the database announces neither, so an open page shows them after its next refresh.
**Suggested fix:** Add the broadcast triggers in the next free migration.
**Resolution:**
