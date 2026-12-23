# Home's switch: its thumb can be dragged, and it stays put on the iPhone Duo

**Type:** Fix
**Status:** complete

## The problem

The thumb of My schedule | Team turned to glass while it slid but could only be
tapped across, never dragged. Trying it on the open iPhone Duo, the owner also
found that the switch jumped right in Team, where the Week | Month menu to its
right went away (owner, 2026-12-22).

## What changed

- `SegmentedControl` takes a drag that starts on the thumb. The thumb stays
  under the finger, ticks as it passes the middle, and settles on the nearer
  segment or the way it was flicked. The choice is made on letting go, so the
  page never redraws mid-drag. A tap and a vertical swipe work as before.
- The gesture is kept across renders: turning to glass renders mid-drag, and a
  gesture rebuilt there stopped following the finger.
- The thumb is measured from where the finger came down and released from where
  it lifted, since a quick flick can end before any move is reported.
- On the open Duo, Week | Month stands left of the switch, and Team keeps the
  menu's place empty. The switch has one place and one width in every view.

The Requests filter is each phone's own control, so none of this reaches it.

## Checks

`segment-drag.test.ts` covers where the thumb goes, and
`SegmentedControl.drag.test.tsx` the choice, a flick with no reported move, a
cancelled touch, a disabled control and one gesture across renders. Dragging,
flicking, tapping and vertical swipes were tried in the iPhone Duo simulator,
open in dark and held tall in light, where the page scrolls from the switch.
The switch's place was checked there open, partly folded and in Month.
