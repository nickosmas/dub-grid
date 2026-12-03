# Fix: Days that have passed never show as new

**Type:** Fix
**Status:** complete

Shifts on days before today still carried change tags such as **New**, and
a shift taken off a past day still showed as a removed row. That a finished
shift was new means nothing to anyone. Staff see no change tag on a past
day at all; Admins and Super Admins still see its edits and removals, since
they answer for what was published, and **What changed** stays as the record
for everyone (owner, 2026-12-01). Today in the organization's time zone
decides which days have passed.

### Done when

- [x] Mobile: on a past day, Home's hero card, Your Week and a shift's detail
      page never show **New**; for staff they show no change tag and Your Week
      leaves out a shift taken off the day; Admins and Super Admins
      (`effectiveRole`) still see **Edited** and removed shifts.
- [x] Mobile: a past shift's **What changed** stays for everyone.
- [x] Web: the staff dashboard, including the new Home card's day list
      (61a), shows no change tag, request outcome or removed shift for a past
      day, only **Corrected**; the Admin and Super Admin dashboards' My schedule card and the
      schedule grid's Highlight changes drop only **New** on a past day.
- [x] `past-day-changes.test.ts`, `MyHomeSections.test.tsx`,
      `MyScheduleRow.test.tsx` and `shift-diff-badges.test.ts` cover a past
      day against a later one, for staff and Admins.
- [x] The mobile schedule, dashboard and publishing docs say a past day never
      shows as new.
