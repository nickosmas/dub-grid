# Fix: A swap's two names are joined by the swap symbol

**Type:** Fix
**Status:** complete
**Follows:** the 2026-12-24 rule that a request row never repeats its heading

## Problem

- A swap's row joined its two names with a typed "↔", one line with a head at
  each end, which reads as a single arrow (owner, 2026-12-26).
- Inter has no two-arrow character, so typing "⇄" would draw a different one on
  each device.

## Fix

- The app's own swap symbol, two arrows, stands between the names in the gray of
  the row's second line, on web and mobile (owner, 2026-12-26, option B). A
  pickup offered to one person keeps "→", since the shift goes one way.
- Screen readers hear "Chloe Park swaps with You".
- In the phone app the symbol grows with the text. iOS stands a view in text a
  little lower than Android does, so `inline-view-offset.ts` evens them out.
- The pictures in Learn DubGrid and on the landing page's phones are retaken.
- Found on the way: on the web, a manager with no staff record read "→ You" on
  requests that ask nobody by name, and got Accept and Decline on open shifts.
  A viewer with no staff record is now never taken for the person asked.
