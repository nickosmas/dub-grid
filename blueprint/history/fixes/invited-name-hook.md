# Fix: the tour reads the invite's first name through a hook

**Type:** Fix
**Status:** complete
**Branch:** `fix/invited-name-hook`
**Follows:** `app-links.md` (piece 3 of the "Sign-in and first run, refined"
canvas), at piece 1's request.

## Problem

`getInvitedFirstName()` was synchronous. A name stored by an earlier launch
reached it only through a SecureStore read started by `warmStartup`; a tour
that rendered before that read finished greeted "Hello" and never updated.

## Fix

- `useInvitedFirstName()` returns the name an invite link set this launch at
  once, otherwise reads SecureStore and re-renders with it. It stays null while
  loading, and the greeting reads "Hello" alone then, so a wrong name never
  shows.
- `HomePhonePreview` builds its greeting from the hook. The synchronous getter
  and the startup prime are gone.

## Verified

- `invited-first-name.test.ts` (renderHook): null with no invite, at once after
  a link, null then the stored name after a relaunch, gone after sign-in.
- Mobile suite (268 files, 2,744 tests), type-check, lint, `docs:check`.
