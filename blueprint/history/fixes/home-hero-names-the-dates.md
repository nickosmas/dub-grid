# Home's hero names the dates, so week rows and the featured shift keep their weekdays

**Type:** Fix
**Status:** verified
**Follows:** `date-tiles-month-and-year.md`

## The problem

After the date tile fix, a week's rows on the phone still read `SAT 7` with no
month. A first pass added the month under every row outside this week, but the
hero above already names the week's dates ("5 SHIFTS · DEC 13 - 19"), so that
repeated it seven times. Two real gaps remained: the hero's dates never named
the year, and the web Home card's hero gave only "Next 2 weeks" and the shift
count, with no dates at all. The phone's Home shift card also named the month
on its tile right under the hero's dates.

## The fix

- `formatScheduleSpan` in `@dubgrid/schedule-core` names a run of days as a
  header does: "Dec 13 - 19", "Nov 29 - Dec 5", and with the year once any day
  leaves today's year: "Dec 27 - Jan 2, 2027", "Dec 21 - 27, 2025". Arrows
  step a header from year to year, so it names the year on crossing, unlike
  tiles in a list, which keep the 6-month rule. Both Month views already title
  themselves with the month and year.
- The phone's week header (Home, Schedule, Admin Home) reads its dates from
  it. The web Home card's caption adds them, as on the phone: "9 shifts · Dec
  6 - 19"; a period titled by its dates and Month keep the count alone.
- Week rows keep weekday over day on both platforms. Home's featured shift
  card on the phone goes back to weekday over day: it always belongs to the
  week or day its header names. Request and open-shift tickets keep the month
  rule, since they list days beyond that week.

## Verify

- `dates.test.ts`, `week-range-label.test.ts` and `homeCardModel.test.ts`,
  including weeks across New Year and in the year before.
- Local web app as qa-staff: "These 2 weeks" reads "9 shifts · Dec 6 - 19",
  and "Next 2 weeks" reads "10 shifts · Dec 20 - Jan 2" over weekday rows.
