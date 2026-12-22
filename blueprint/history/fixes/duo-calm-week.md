# Fix: A week with nothing of yours is calm on the open iPhone Duo too

**Type:** Fix
**Status:** complete
**Follows:** items 59 and 66

## Problem

On a phone, a week with none of your shifts is one calm page: a sentence over
a picture, with the next shift a tap away. The open iPhone Duo showed an empty
state there instead. The owner (2026-12-21) wants the calm page on it as well.

## Fix

- Open or partly folded, Home on such a week is one calm page across both
  halves, for staff and managers: the sentence takes the greeting's place, the
  week's name, dates and the next shift's pill keep the left half, and the
  picture stands in the right half with its land running on to the left.
- Pictures can be drawn three times as wide (`WIDE_VIEW`). Hills, trees and
  rooftops carry on past each edge, and hills lie level where they meet;
  landmarks such as a cabin, a pond or a bridge are drawn once, and the sun
  shines on the water only under itself. The phone's own pictures are
  unchanged but one: the city park's path runs on to the foot of the picture
  instead of stopping in a flat edge.
- Team on such a week keeps the sentence and the picture, veiled under its
  cards. The switch, the Week menu's place and the sentence hold still between
  My schedule and Team.
- The pill goes to the week holding the next shift, beside its day.
- A week with any shift of yours, and Month, are as they were.
- The pill at a calm page's foot keeps its veil on Liquid Glass, as the
  glass's tint. Only phones without Liquid Glass drew it before, so white
  words over a pale deck fell to 2.8:1 in the dark theme.
- A manager's pill keeps its glass after stepping between weeks: it no longer
  fades in from nothing, which iOS never draws as glass.

## Verified

- Type check, lint and all 3,132 mobile tests pass.
- 28,020 phone pictures drawn before and after: only the city park's differ.
- Every place drawn wide in winter and spring, by day and by night.
- On the iPhone Duo simulator, signed in as a manager: My schedule and Team,
  light and dark; the switch between them; the pill and Today; Week and Month;
  open, partly folded, held tall and closed. The pill's words measured 6.4:1
  over the marina's water in the dark theme.
- Staff's Home is covered by tests, not looked at. Not checked on Android or on
  a physical phone.
