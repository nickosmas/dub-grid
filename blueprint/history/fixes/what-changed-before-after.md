# Fix: What changed shows Before and After, and a shift never says what it was

**Type:** Fix
**Status:** complete
**Follows:** feature 62, "Schedule changes are news"

## Problem

Item 62 told a published change on the shift itself: a "Was …" line under
each field that moved, on the web Home shift card and the phone's shift
detail, until the next publish. What changed, opened from "Your schedule
changed" on Home, did the same in quiet text under each field. The owner
(2026-12-05) wants the change told once, from the Home banner, and in the
Before and After form shift changes use everywhere else; the shift's footer
should always say "Published", never "Changed".

## Fix

- The web Home shift card and the phone's shift detail show a shift only as
  it is now: the "Was" lines and the data behind them (`wasName`, `wasTime`,
  `wasSummary`, a fact's `was`, `previousFields`) go.
- The phone's shift detail footer always reads "Published … by …";
  `formatChangedSummary` goes. The web card already said "Published".
- What changed, on the web and the phone, shows each day with its date tile
  and the shared Before and After card (`ShiftChangeCard`, as alerts and the
  activity log use): New for a day that had nothing, No shift after a
  removed one. When the organization hides what a shift was, the day reads
  only its name, time and Added, Changed or Removed.
- The mobile API still sends `change.fields`, so installed app builds keep
  working.
- Product rules in the overview and build plan, and the public Dashboard and
  App schedule pages, say the same.

## Verified

- Web: as a seeded staff member after a local publish moved a shift's hours,
  Home showed the banner, the shift card showed only the new time and
  "Published … by …", and What changed showed Before 7:00 AM - 3:30 PM and
  After 8:00 AM - 4:30 PM. Closing it cleared the banner.
- Unit tests: `ScheduleChangesNotice.test.tsx` (Before and After, no Was,
  hidden details), the Home card model, and the phone's shift detail.
- Mobile was type-checked and unit-tested, not run on a device or simulator.
