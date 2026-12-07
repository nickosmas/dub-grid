# Fix: Day reads more clearly, and the grid's names match it

**Type:** Fix
**Status:** complete
**Follows:** feature 64a, "Day timeline"

## Problem

The owner (2026-12-06) asked for refinements to Day on the Schedule after
64a shipped:

1. Area names should stand out more than the people under them.
2. The "18 working · 1 open shift" line belongs above the table, not inside it.
3. The last row should have no divider under it.
4. The now label sat lower than the hour labels and ran into the hour
   beside it ("4 PM" against "4:40 PM").
5. Avatars were gray initials instead of each person's own color.
6. The now line should meet its red label.
7. For consistency, the Week and 2 Weeks grid should show the same avatars,
   with certifications as plain text instead of colored pills.

## What shipped

- Area headers are 16px semibold with a larger fold chevron and a taller
  row. Person names drop to medium weight, so areas lead.
- The summary line sits above the table card.
- The last row of the table, or the last header when its area is folded,
  draws no divider.
- The now label shares the hour labels' line, and any hour label within 75
  minutes of now gives way on both sides alike.
- Avatars use the person's stored avatar color through `getAvatarTone`, as
  `PersonAvatar` does. Rows in the model now carry `personId` for this.
- A short stretch of line runs from the now label through the hour row's
  border, so the label and the line read as one.
- The grid's name cell starts with the person's avatar (`PersonAvatar`, 24px)
  and names the certification in muted text after the name, still opening
  the certification and roles hover card. The colored certification pill is
  gone from the grid; Print keeps its own.

## Verification

- `day-timeline.test.ts` (14) and `typography-contract.test.ts` pass;
  `apps/web` type-checks.
- Checked in the browser against local data in light and dark, open and
  with the last area folded; the now label and line measure as one
  continuous run.
- The web suite's three local failures (`request-mark-text` and two
  migration integration tests) were the worktree resolving shared packages
  from the main checkout and the shared local database; all three pass once
  the worktree's own packages are linked.
