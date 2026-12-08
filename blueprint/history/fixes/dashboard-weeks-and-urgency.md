# Fix: Overtime goes by the work week, and urgency by the organization's day

**Type:** Fix
**Status:** complete (2026-12-07)
**Fixes:** F-254, F-262

## The problem

- **F-254.** The web dashboard's Overtime watch cut the period into 7-day
  chunks from its first day. Month starts on the 1st and 2 Weeks on the pay
  period, so a chunk could straddle two work weeks: 50 hours from Thursday to
  Monday read as 10 hours of overtime though neither Sunday-to-Saturday week
  passed 40, and a heavy week cut by the period's edge was missed. The
  subtitle "Staff over 40h these 2 weeks" also read as a two-week total.
- **F-262.** Open-shift urgency took today as the server's (or browser's)
  midnight. On Vercel that is the UTC day, already tomorrow in a US evening,
  so a gap tonight read "needed" instead of "urgent" in the app and dropped
  out of the manager's Needs-you count.

## The fix

- `computeEmployeeWeeklyHours` measures overtime per Sunday-to-Saturday week
  the period touches, counting a cut week's days outside the period from the
  loaded shifts. The dashboard loads through the Saturday of the period's last
  week and passes every loaded day to the hours pass. Both overtime cards read
  "Staff over 40h in a week". The app's dashboard already asks for one
  Sunday-to-Saturday week, so it needed no change.
- The app's open-shift feed (`buildMobileOpenShiftsFromGaps`) and the web's
  `computeOpenShifts` take today as the organization's day, at the same local
  midnight the gap dates use.

## Verify

- `dashboard-metrics.test.ts`: 50 hours across two work weeks isn't overtime;
  a cut week counts its days before the period; urgency follows the
  organization's day when it differs from the host's.
- `dashboardQueries.test.ts`: the schedule window runs through the last
  week's Saturday.
