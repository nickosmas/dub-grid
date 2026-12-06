# Fix: the Home tab badge hides at zero

**Type:** Fix
**Status:** complete
**Follows:** feature 63d

## Problem

The phone's Home tab showed a red "0" when no work was waiting. The layouts
passed the count as the badge's value with `hidden={needsYou === 0}`, but
expo-router's native tabs show a Badge's value whatever `hidden` says;
`hidden` only hides the valueless dot. The tests' fake Badge let `hidden`
win, so they passed.

## Fix

- The iOS and Android tab layouts render the Home Badge only when the count
  is above zero. The web layout already passed no badge at zero.
- Both tests' fake Badge now follows expo-router (a value shows even when
  hidden), and the Android test checks the count and zero too. The iOS test
  fails on the old layout and passes on the fix.
