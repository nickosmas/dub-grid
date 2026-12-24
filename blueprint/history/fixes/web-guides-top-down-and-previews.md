# Fix: Tours cover whole pages from the top, and their previews show whole

**Type:** Fix
**Status:** complete
**Follows:** feature 68, "Tours and lessons"

## Problem

- Tours picked a few things on each page and jumped between them; Settings
  covered 7 of its 15 sections.
- Steps were short and clever rather than clear, and some were wrong: the day
  off step misdescribed Schedule Rules, and a day with an absence was called a
  shift.
- The previews in Learn DubGrid appeared late, were cut at the sides, showed
  Home's narrow layout, and several lessons shared one picture.

## Fix

- Every page's tour opens with what the page is for, then goes down everything
  on it in order. Settings covers each section the viewer can open, in the
  sidebar's order, with a test against the sidebar itself.
  People goes on to Requests and Recurring Shifts, Reports covers every filter,
  and the profile tour covers name and work details for everyone.
- Every step names the thing it points at, says what it is and how it works.
- Previews load when someone reaches for the account menu, so they are there
  when the dialog opens.
- Each preview shows a whole part of a screen, centered with equal margins.
  Home shows its week beside the shift, and each lesson has its own picture.
