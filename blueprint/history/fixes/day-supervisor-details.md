# Fix: Day shows what a supervisor can't miss

**Type:** Fix
**Status:** complete
**Follows:** feature 64a, "Day timeline"

## Problem

Day on the Schedule drew who works, but left out what the grid tells a
supervisor: mentored shifts, schedule notes, requests waiting for an answer,
unpublished changes, and who is off all day. The owner (2026-12-06) asked for
them, approved board B4 on the "Working today on web Home" canvas, chose an
Absent group, and chose notes spelled out rather than dots.

## What shipped

- A mentored shift reads "Day · Supervisor (Mentored)": in its label, not a
  tag, to keep tags few (owner, 2026-12-06). Each shift bar carries tags
  after its label: each schedule
  note with its color dot and name; for schedule editors, a waiting request
  ("Call-off waiting") with the grid's own `RequestCornerFold`, amber while a
  manager must answer and gray while a teammate must; and an unpublished
  change: New, Changed from what staff still see, or Removed (struck
  through, outlined, and not counted as working or on duty).
- An **Absent** group after No set hours lists who is off all day, each as a bar across the whole day: a
  whole-day absence by name, or Away with its absence and return date. The
  organization's day off absence is left out.
- The line above the table adds the absent count, requests waiting (amber)
  and changes not published (blue).
- `buildDayTimeline` takes `notesFor`, `requestsFor` and `absenceFor`, and
  cells carry `draft`; bars carry `tags`, `fold` and `draft`.
- Avatars use the shared `getInitials` on the person's real name, so the
  viewer's row is no longer "YO" and a quoted nickname no longer shows a
  quote mark.
- `/schedule?view=day&date=YYYY-MM-DD` opens Day on that date.
- Day is offered on a phone too (owner, 2026-12-06): the phone now shows the
  grid rather than a day list, so Day scrolls sideways there with names,
  area headings and the hour row's corner pinned, in a 172px name column.
- The Drafts in other periods banner, the unpublished changes banner and
  Publish History now leave Day when they jump to another period; they used
  to move the loaded week under Day without moving its day.

## Verification

- `day-timeline.test.ts` (18) covers mentored and notes, a waiting request
  counted once, changed and removed drafts, and the Absent group.
- Browser, local data in light and dark: mentored on Dec 5 and Oct 27,
  removed drafts on Oct 27, Absent with Away and Personal, the day off left
  out. Local data has no schedule notes or waiting requests in Calm Haven, so
  those two rest on the unit tests.
