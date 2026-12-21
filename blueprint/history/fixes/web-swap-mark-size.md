# Fix: the swap mark between two shifts is big enough to read

**Type:** Fix
**Status:** verified

## Problem

In an opened swap on the web, the two arrows between the shifts were drawn at
18px in the box made for a symbol inside a circle. The arrows fill about half of
that box, so they showed at roughly 9px.

## Change

`SwapMark` draws at 28px in the bare viewBox, so the arrows show at about 20px,
with a lighter stroke to match.

## Checked

An expired swap in Shift Requests, History, in light and dark.
