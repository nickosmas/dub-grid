# Home's switch is the iPhone's own

**Type:** Fix
**Status:** complete

## Why

The owner asked why the switch's glass thumb didn't bend what lay under it as iOS's own segmented control does. Its labels sat above the glass, so there was nothing to bend, and glass laid over them blurred and doubled the words. UIKit's lens belongs to its own control; the public glass effects have no setting for it.

## What changed

- `modules/glass-switch`: `UISegmentedControl` as a React Native view, in the app's font and colors. The thumb's color, the chosen and idle labels and the color scheme are props.
- `SegmentedControl` uses it for Home's switch (the `tint`, `pale` and `plain` tracks, stretched) where the module and Liquid Glass are both present. Android, older iPhones and every other segmented control keep the drawn one, dragging included.
- The glass and lens the app drew itself are gone; nothing shows them any more.
- The hairline the drawn track had sits under the control, so the lens bends it too.
- While the thumb is glass its label keeps the light ink of the track's own labels, and takes the thumb's ink as the thumb turns solid, timed apart for a tap and a drag so the label never blinks out. In light, dark blue on a deep green sky was lost.
- The track is iOS's own gray. The dark theme's thumb nearly disappeared on a glass track. In Month, on the plain dark page, the thumb is a lighter gray than the drawn control's, which was lost on iOS's track (1.13:1).

## Checks

- UIKit's control over Home's blue, a dark red and a pale sky: the lens bends the labels with the app's own thumb color, and a drag reports one change, on letting go.
- `SegmentedControl.glass.test.tsx`: the option chosen is reported once, a thumb that settles back says nothing, and controls away from Home stay drawn.
- On the open iPhone Duo, on Home's holiday top: a drag to Team changes the page on letting go, and the switch keeps its place and width. In dark, checked closed, partly folded, held tall and in Month.
- On the owner's iPhone.
