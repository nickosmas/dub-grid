# Home's switch: the thumb is glass while it slides

**Type:** Fix
**Status:** complete

## The problem

My schedule | Team sits on a Liquid Glass track, but its solid thumb slid
across it as a flat pill. The owner chose, from an iPhone Duo prototype shown
beside the solid thumb, a thumb that turns to glass while it moves, in light
and dark (owner, 2026-12-22).

## What changed

- On a Liquid Glass track `SegmentedControl` lifts a clear glass lens under the
  labels while the thumb slides, or for as long as the chosen segment is held.
  It stands a little proud of the track, then settles back to the solid thumb.
- The labels stay above the lens. Drawn over them, as in Apple's own control,
  the glass blurred "My schedule" and ghosted it at the edges.
- Dark clears the thumb's fill entirely; light keeps most of the white, since
  the dark chosen label could not be read on clear glass over the blue.
- Android, older iPhones and Reduce Motion keep the solid thumb throughout.

## Checks

`SegmentedControl.lens.test.tsx` covers rest, slide, hold, a touch on the other
segment, Reduce Motion and a plain track. The slide was recorded in the iPhone
Duo's iOS 27.3 simulator on a holiday, a calm evening and a light work day, and
the owner tried it there in the app.
