# Fix: The server can tell an outdated app to update

**Type:** Fix
**Status:** complete (2026-12-09)
**Fixes:** F-276

## The problem

The app didn't send its version and the mobile API had no minimum, so an
API change would break installed apps with no way to ask people to update.

## The fix

- The app sends `x-dubgrid-app-version` with every request.
- With `MOBILE_MIN_APP_VERSION` set, mobile auth answers 426 with code
  `app_update_required` to an older or unversioned app. Unset, every version
  is served.
- `AppUpdateGate` covers the app on that answer with "Update the app" and a
  Try again button that asks the server once more.

## Verify

- `app-version.test.ts` (contracts) covers the comparison.
- `auth.test.ts` covers a 426 for an old or unversioned app and none for a
  current one.
- `app-update.test.ts` (mobile) and the root layout test cover the app side.
