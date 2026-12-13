# Fix: password autofill and app links (canvas rows 15 and 16)

**Type:** Fix
**Status:** complete
**Branch:** `fix/app-links`
**Design:** "Sign-in and first run, refined" canvas, rows 15 and 16 of the
audit table, and the Tour 1 board's note on the invite name. Piece 3 of four.

### The problem

- **Row 15.** Passwords saved for DubGrid in Safari or Chrome never autofill in
  the app: the app claims no web domain, so iOS and Android don't connect the
  two.
- **Row 16.** A DubGrid link tapped on the phone (an invite, a password reset
  email) opens the browser, even with the app installed.
- **Tour name.** The tour's welcome greets by first name only when the app
  knows it, and before sign-in only an invite can tell it.

### What the repo says

- The web serves `https://www.dubgrid.com`; the apex `dubgrid.com` answers 307
  to www at Vercel's domain level, so it can't serve the domain files (Apple
  and Google refuse a redirect). Invites (`emailBaseUrl()`) and reset emails
  (`site_url`) both link to www, so www is the one domain to claim.
- Invites link to `/accept-invite?token=&email=`; reset emails link to
  `/auth/verify?token_hash=&type=recovery&next=/reset-password`.
- The app has no invite screen: accepting (creating a password, the terms) is
  web only. The app resets passwords in place with the emailed code
  (`ResetPasswordScreen`, ephemeral client).
- iOS builds are signed by Apple team `C63B7Y8CBM` (read from the signed
  Release build). No Android release keystore exists; only Expo's public debug
  keystore.

### The fix

1. **Domain files on the web.** `GET /.well-known/apple-app-site-association`
   and `GET /.well-known/assetlinks.json` answer `application/json`, no
   redirect, outside the proxy. Apple: `webcredentials` for the iOS app, and
   `applinks` for `/accept-invite` and `/auth/verify?type=recovery` only, so
   every other page stays in the browser. Google: `handle_all_urls` and
   `get_login_creds` for `com.dubgrid.mobile` with the release certificate's
   SHA-256. Values come from one module: `APPLE_TEAM_ID` (defaults to the team
   that signs today's builds) and `ANDROID_APP_CERT_SHA256` (comma-separated;
   unset serves an empty list, never the public debug key).
2. **The app claims www.dubgrid.com.** `ios.associatedDomains`
   (`applinks:` and `webcredentials:`) and an Android `autoVerify` intent
   filter for the same two paths.
3. **Links route in the app.** `+native-intent` maps an incoming link with a
   tested pure function: an invite goes to a new `/invite` route, a recovery
   link to the reset screen with its token, and anything else to `/`.
   - **Invite:** looks the token up, saves the organization through
     `saveLastOrg` (the remembered-organization path, so sign-in opens on it
     with nothing in `LoginScreen` changed) and the invited first name, then
     opens the invite page in the in-app browser, since only the web can
     create the account. On close it hands off to `/`: the tour (greeting by
     name) or sign-in on that organization. A dead token still opens the
     page, which says why.
   - **Reset:** the reset screen verifies the link's `token_hash` itself
     (same ephemeral client) and goes straight to the new password, or to the
     second factor first; a used or expired link leaves the code step with a
     plain message.
4. **Invite first name.** `GET /api/invitations/lookup` adds `firstName` for a
   live token only (the person's first name, else the invitation's), still
   token-gated and rate-limited, still 404 for any dead token. Stored in
   SecureStore by `saveInvitedFirstName`, read by `loadInvitedFirstName`,
   cleared once a session starts; piece 1's `getInvitedFirstName()` returns it
   synchronously from memory, set by the link and primed at startup.

Must not break: sign-in and the remembered organization, the startup splash
gate and index routing, the code-based reset, the web accept-invite and verify
pages, and the proxy's handling of every other path.

### Build steps

- [x] **1. Web domain files.** `lib/app-links.ts`, the two routes, the proxy
      matcher, server env entries. Done when route tests prove both bodies,
      `application/json`, the claimed paths only, and no debug fingerprint; and
      `curl -I` on a local server shows 200 with no redirect.
- [x] **2. Invite lookup first name.** Done when the lookup test returns
      `firstName` for a live token, nothing for a dead one, and still rate-limits.
- [x] **3. App config and link routing.** `app.json` domains and intent
      filter, `+native-intent`, `resolveIncomingLink` (tested), the `/invite`
      route, invite-name storage cleared at sign-in, the reset screen's token
      path (tested). Done when mobile tests and type-check pass.
- [x] **4. Simulator.** Rebuild the simulator app with the entitlement, then
      `xcrun simctl openurl` an invite and a reset link (scheme form before the
      web is deployed, https after) and see each land where step 3 says.

### Verify

- `npm run type-check`, the web and mobile tests, `npm run lint`.
- `curl -sI http://localhost:3000/.well-known/apple-app-site-association`:
  200, `content-type: application/json`, no `location`.
- Simulator: an invite link opens the in-app browser on the invite, then
  sign-in on that organization (or the tour greeting by name); a reset link
  opens the new-password step.
- Needs a physical phone after a native rebuild: password autofill from
  Safari or Chrome, and https links from Mail on a phone.

### Outcome

- Web (local server on the branch): both `/.well-known` files answer 200,
  `application/json`, no `location`; the AASA names
  `C63B7Y8CBM.com.dubgrid.mobile`, and `assetlinks.json` is `[]` until
  `ANDROID_APP_CERT_SHA256` is set. The lookup returns `firstName` for a live
  token and 404 for a dead one.
- Simulator (iOS 27.2, Debug build on the branch's JS): an invite link opened
  the invite page in the in-app browser; closing it handed off to first run; a
  local recovery link opened "Set a new password" with no code step. `simctl
openurl` stops on iOS's "Open in DubGrid?" prompt, so the links were fired
  from inside the app (same `+native-intent` path).
- Piece 1's `getInvitedFirstName()` was not on `dev` yet; this branch adds it at
  the path piece 1 uses, synchronous and backed by memory, so the two meet in a
  merge there.
- Still needs a phone after a native rebuild: password autofill from Safari or
  Chrome, https links from Mail, and Android verification once the release
  certificate's SHA-256 is set.
