# Fix: a request's card lists only its own shift, and its chevron settles

**Type:** Fix
**Status:** verified

## Problem

On the phone, a request opened from a long list counted and listed everyone
working that whole day, every shift, though only the request's own shift
changes. After the list was folded back down, the chevron beside "others
working" stayed turned a few degrees: the sheet measured the gap and the home
indicator under the header at rest as "pulled up a little".

## Change

- `buildWorkingShifts` keeps only the request's own shifts, or the whole day
  when the request's shift can't be told. The line reads "30 others on this
  shift" ("on these shifts" for a swap of two).
- `RevealSheet` on iOS measures how far it is pulled up from the height it
  rests at, the least it has been since it opened, so rest reads 0.
- The product rule and the requests docs page say the same.

## Checked

Unit tests, types and lint. On the iPhone Duo simulator: a call-off listing
only its Morning, opened and folded by tapping the line and by dragging, the
chevron level at rest before and after.
