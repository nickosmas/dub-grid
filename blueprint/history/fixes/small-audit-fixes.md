# Fix: Four small fixes from the full-app bug hunt

**Type:** Fix
**Status:** complete (2026-12-07)
**Fixes:** F-255, F-256, F-259, F-260

## The problem

- **F-255.** The daily status job ran at 08:00 UTC, the evening before in
  Hawaii and Alaska, so a planned Away, suspension, last day or return there
  took effect about 22 hours late.
- **F-256.** The shift editor showed a shift's clock length (7:00 AM -
  3:30 PM reads 8h 30m) while the hover card, Settings, hours and reports take
  off the unpaid break (8 hrs).
- **F-259.** Every Admin saw "Some settings are read-only for you." on every
  Settings section, beside Edit buttons they could use.
- **F-260.** The app's status marks decided today from the phone's date, not
  the organization's.

## The fix

- `apps/web/vercel.json` runs `/api/cron/return-from-away` at 10:05 UTC,
  just after midnight in Honolulu.
- `calcTimeDuration` takes an optional break; `PillTimeEditor` takes
  `breakMinutes`, which `ShiftEditPanel` reads from the shift's resolver.
- `canEditSection` decides whether the active Settings section is editable;
  the note reads "You can view this section but not change it." and shows
  only where it is true.
- `useOrgToday` gives the app the organization's date; `StatusMarkIcon`,
  `StaffStatusCard` and the People row use it.

## Verify

- `calc-time-duration.test.ts` and `nav-config.test.tsx`.
- Web and mobile type-check; the mobile suite passes.
