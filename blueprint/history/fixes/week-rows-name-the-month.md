# Week rows name the month outside this week

**Type:** Fix
**Status:** verified
**Follows:** `date-tiles-month-and-year.md`

## The problem

The date tile fix left a week's day rows as weekday over day, because the
week's header names its dates. That header line scrolls away, and a row such
as `SAT 7` in another week says nothing about its month. The rows are Home's
week on the phone and the web, and the phone's Schedule week. The web Home's
shift card also kept its weekday tile, though the phone's shift detail names
the month outside this week.

## The fix

- A day in a week's rows keeps its weekday, which a week is read by, and adds
  the month under the date once the week isn't this one (`SUN` / `13` / `DEC`),
  with the year past 6 months (`JUN 2027`). Swapping the weekday for the month
  as request tiles do would leave an "Unscheduled" or "Off" row with no
  weekday. Helper: `getScheduleWeekRowParts` in `@dubgrid/schedule-core`.
- The web Home shift card's tile follows the phone's shift detail: month over
  day outside this week, the year past 6 months, and the weekday in the time
  line ("Sun 7:00 AM - 3:30 PM").

## Verify

- `dates.test.ts`, `homeWeekRows.test.ts` and `homeShiftCardModel.test.ts`
  cover the week edge, the 6-month edge, an overnight shift and an unknown
  today.
- On the iPhone 17 simulator and the local web app as qa-staff, next week's
  rows read `SUN` / `13` / `DEC` while this week's stay `SUN` / `6`, and the
  web card reads `DEC` / `13` with "Sun 7:00 AM - 3:30 PM".
