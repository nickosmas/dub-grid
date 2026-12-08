# Current Feature

## Date tiles name the month outside this week and the year past 6 months

**Type:** Fix
**Status:** built; verifying

### The problem

Every date tile reads weekday over day ("SAT / 26"). That names a date only
inside one week. Past requests pages back with no limit, so on Tue Dec 8, 2026
an expired pickup reading "SAT 26" could be Sep 26 or this month's Dec 26, and a
request from last year reads no differently. Home's next shift after time Away,
an open shift later in the month, and What changed for a publish that runs into
January have the same gap. On the web, the request board's swap summary names
the other shift by weekday alone ("for Evening Shift, Sun"), and request
history and staff-page request rows never carry a year.

### The fix

One rule, in `@dubgrid/schedule-core`, approved in the prototype canvas
"Date tiles: weekday, month and year"
(https://claude.ai/artifact/ModNjrN3DXhfseSUyVWzh7):

| The date is                                                  | Tile reads            | Time line                                                                        |
| ------------------------------------------------------------ | --------------------- | -------------------------------------------------------------------------------- |
| In this Sun-Sat week, or the surface already names the month | `SAT` / `12`          | unchanged                                                                        |
| Otherwise                                                    | `SEP` / `26`          | gains the weekday: "Sat 7:00 AM - 3:30 PM" (an overnight range already names it) |
| More than 6 months from today                                | `NOV` / `14` / `2025` | as above                                                                         |

- Inside a 12-month window a month and day name one date, so "Jan 4" seen in
  December needs no year and "Nov 14" from last year does.
- Date-ordered lists (What changed on Home, a shift change alert's days) keep
  weekday tiles and add a month heading over each month's first day, unless
  every day is in this week.
- Text dates follow the same rule: "Sat, Sep 26", "Fri, Nov 14, 2025"; the
  swap summary names the weekday alone only inside this week.
- Screen readers hear the full date, with the year past 6 months.
- Unchanged: week strips, the month grid, grid and Day headers, Publish History
  and activity periods (already dated), and alerts (kept 180 days, inside the
  window). With no known today, a tile keeps reading weekday over day.

### Build steps

- [x] **1. Prototype.** Canvas above, approved by the owner on 2026-12-08.
- [x] **2. Shared rule.** `getScheduleDateTileParts`, `formatScheduleDateLabel`,
      `formatScheduleDayReference`, `withScheduleWeekday` and
      `getScheduleMonthHeadings` in `packages/schedule-core/src/dates.ts`, with
      tests at the week edge, the 6-month edge, and month and year headings.
      Done when the package tests pass.
- [x] **3. Mobile.** Request tickets (Requests, Past requests, Home's request
      lists), Home's featured shift and the shift detail tile use the rule and add
      the weekday to the time line; What changed and the shift change alert sheet
      add month headings. Done when type-check and mobile tests pass.
- [x] **4. Web.** Home's What changed adds month headings; the request board's
      swap summary, request history rows and staff-page request rows use the text
      rule. Done when type-check and web tests pass.

### Verify

- `npm run test -w @dubgrid/schedule-core`, `npm run type-check`,
  `npm run test:web`, `npm run test:mobile`.
- Past requests on the phone: a request from September reads `SEP 26` with
  "Sat 7:00 AM - 3:30 PM"; one from last year shows its year.
