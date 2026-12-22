# Home's switch: a Liquid Glass track and a thumb in the sky's own hue

**Type:** Fix
**Status:** complete

## The problem

My schedule | Team was a flat see-through fill beside glass buttons. In the
dark theme its chosen segment was one blue (#5468AE) on every sky, which
clashed with the holidays' colors and the calm pictures, and on the dark
daytime sky barely stood out from the track. The owner chose the glass track
and the adaptive thumb from simulator prototypes (owner, 2026-12-22).

## What changed

- `SegmentedControl` draws its `tint` and `pale` tracks as Liquid Glass where
  the OS has it, never clipped and with no hairline of its own. The thumb
  stays solid. Android and older iPhones keep the frosted track.
- Clear glass came out as light as the thumb over a pale sky and the dark
  calm pictures, so the glass there wears a faint dark tint. Android's frosted
  track had the same fault over the dark pictures and takes the same tint, as
  does the open iPhone Duo's switch, which sits at a holiday color's bright top.
- In the dark theme `skyThumb` gives the thumb the hue of the wash or picture
  behind it, at the lightest its white label still reads on. Light keeps its
  white thumb.
- `day-page.ts`'s OKLab helpers moved to `oklab.ts` to be shared.

## Checks

`sky-thumb.test.ts` walks every holiday look and every calm picture: the label
clears AA, the hue is the sky's, and the thumb clears 1.4:1 on what it sits
on. The app's own header and calm page were captured in the iOS 27.3
simulator in both themes, and on an Android 13 emulator without the drawings.
The open iPhone Duo was captured in its iOS 27.3 simulator.
