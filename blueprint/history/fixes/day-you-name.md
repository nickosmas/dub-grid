# Fix: Day names you first, then (You)

**Type:** Fix
**Status:** complete
**Follows:** feature 64a, "Day timeline"

## Problem

Day wrote "You" in place of the viewer's name, and built the avatar's
initials from that word, so it showed "Y". The owner (2026-12-06) wants the
name spelled out first.

## What shipped

- The viewer's row reads their name, then "(You)" in parentheses rather than a
  pill, the way Mentored is shown. The name truncates if it must; "(You)"
  never does. The same holds in No set hours and Absent.
- Hover text names them the same way: "Nic Kosmas (You) · Day · ...".
- The avatar's initials come from their real name (already true since #960).

## Verification

- `day-timeline.test.ts`: the viewer's row keeps their name, flags `isYou`,
  and its bar's hover text says "Maria Santos (You)".
- Browser, local data: "QA SuperAdmin (You)" with the avatar "QS".
