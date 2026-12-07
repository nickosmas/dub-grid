# Fix: Day's hover is the grid's shift card

**Type:** Fix
**Status:** complete
**Follows:** feature 64a, "Day timeline"

## Problem

Hovering a bar in Day showed a plain tooltip: one line joined with dots, then
notes, requests and drafts run together underneath. The owner (2026-12-07)
wants it organized in rows, the way the Week and 2 Weeks grid's hover card
reads.

## What shipped

- The grid's shift hover card moved to its own module
  (`components/schedule-grid/ShiftDetailHoverCard.tsx`); the grid uses it
  unchanged.
- Each Day bar opens that card: the person (with You for the viewer) and the
  shift's date, then the shift, the job spelled out, the area, and the times
  with hours, each on its own row; Custom time and Mentored shift as the grid
  says them; a waiting request with its status, body and when it was asked;
  Schedule notes; and an unpublished change as a sentence.
- Last night's shift carries last night's date; an absence beside a shift
  reads "7:00 AM - 11:00 AM, not worked"; an open shift is headed Open shift
  and says how many are needed or who called off.
- With shift hover cards turned off in Settings > Display, Day keeps the plain
  hint, as the grid shows none.

## Verification

- `day-timeline.test.ts`: each bar's card rows (shift, job, area, time with
  hours, custom time, mentored, notes, request, draft), and the default job
  and last night's date.
- Browser, local data: hovering a Day bar shows the grid's card (name, date, shift, job, area, time with hours, one per row).
