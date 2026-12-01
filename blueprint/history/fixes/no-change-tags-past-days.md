# Fix: Days that have passed carry no change tags

**Type:** Fix
**Status:** complete

Shifts on days before today still carried change tags such as **New** or
**Edited**, and a shift taken off a past day still showed as a removed row.
Those days are done, so whether they changed no longer matters (owner,
2026-12-01). Today in the organization's time zone decides which days have
passed.

### Done when

- [x] Mobile: Home's hero card and its split-shift labels show no change tag
      for a past day; Your Week leaves out a shift taken off a past day (its
      new or edited tags were already hidden).
- [x] Mobile: a past shift's detail page shows no change tag on its title or
      its split shifts; **What changed** stays as the record.
- [x] Web: the dashboard's My schedule card and the staff dashboard's period
      list show no change chip and no removed shift for a past day.
- [x] `MyScheduleRow.test.tsx` and `MyHomeSections.test.tsx` cover a past day
      against a later one; the existing tests pin their clock before their week.
- [x] `docs/features/mobile-schedule.mdx` says a past day shows no change mark.
