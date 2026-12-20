# Current Feature

## Reports name retired shifts apart

**Type:** Fix
**Status:** verified

### The problem

Two cases the reports follow-ups fix left (`blueprint/history/fixes/reports-follow-ups.md`):

- Two archived shifts with one name in different areas both read "Day" in a past range, since each was compared only with current shifts.
- A shift still current in an archived area counted as in use: the Shift categories filter offered it under an area the area filter no longer offers, and a current shift with its name gained an area it didn't need.

### The fix

- A shift is out of use once it or its area is archived, as the schedule's assignable shifts already treat it (`isRetiredShift`).
- The Shift categories filter offers only shifts in use.
- A shift's name carries its area when another shift the report can show shares it: one in use, or a retired one its published days or requests name.

### Build steps

1. [x] Both rules, with a test for each. Done when: both tests fail on the old code and pass on the new.

### Verify

`npx vitest run src/features/reports src/app/api/reports "src/app/(app)/reports"` in `apps/web`, type-check and lint.

### Evidence

- Both new tests fail before the change and pass after it.
- 105 report, route and page tests pass; type-check and lint are clean.
