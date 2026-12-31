# Fix: a shift change is said once

**Type:** Fix
**Status:** complete
**Follows:** feature 46 (shift changes) and feature 62 (schedule changes are news)

## Problem

- A removed shift read as Before, the shift, then After, "No shift": two sides
  for one fact.
- The schedule change email put each side of a day in a row of its own, so the
  two halves of one change were hard to pair.
- The shift panel said what a shift was in "Changed from", then again as Before
  and After above Save, in Correct this day and in a repeating shift's status
  card. That card also said "Not published yet", which the Schedule's draft
  banner already says.
- The grid's hover card said "Not published yet" too, and on a day with nothing
  left it named the removed shift twice: plainly, then under "Was".

## Fix (owner, 2026-12-30)

- A day with nothing left shows one side headed Removed, wherever the shared card
  is drawn on the web and the phone, and "Removed: ..." where a change is one
  line. A real change keeps Before and After.
- The email has a card for each day: its date, its sides together, its schedule
  notes, and what changed in bold.
- The shift panel keeps only "Changed from". The Changes section, the Before and
  After in Correct this day and the status card are gone.
- The week grid's hover card reads a day with nothing left as it reads one of two
  shifts removed: crossed out once, with its Removed tag. It no longer says
  whether the day is published. Day's hover card tags an unpublished change the
  same way, and the Away bar's card heads them "Draft changes:".

## Verified

- Unit tests for the shared model, the web and phone cards, the panel, the grid,
  Day, the alerts and the email.
