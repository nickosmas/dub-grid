# Fix: an avatar stack's "+N" sits in a last face of its own

**Type:** Fix
**Status:** complete

## Problem

The avatar stack (`AvatarStack`, web and mobile) set the rest of a group as
bold "+N" text after the faces. The owner wants the count inside the last
face instead (owner, 2026-12-20).

## Fix

- The count is a face of its own, the same size as the others, tucked over
  the last person's face and drawn above it.
- Its fill is the count's ink at a light tint over the ground, so it reads on
  every surface the stack sits on: the page, a chip, the blue hero card and
  the calm pill's glass. On glass the face under it is cut at the gap like
  every other covered face.
- The count's size comes from `getAvatarStackCountFontSize` in
  `@dubgrid/design-tokens`: as large as initials up to two digits, smaller
  past that so "+137" stays inside.

## Build steps

- [x] 1. Draw the count as a last face on web and mobile. Done when
      type-check, the avatar tests and lint pass and both platforms show the
      count inside its face.

## Outcome

- Web and mobile type-check against the branch's tokens,
  `avatar-stack.test.ts` (8) passes, and both components lint clean.
- iPhone 17 simulator: the calm pill's Who's working shows three faces then
  "+24" in its own face, the face before it cut at the glass gap. Local data
  had one person working, so the pill was padded with two people and a total
  of 27 for the capture only.
- Web, light and dark: the editors-online chip and a plain stack show "+2",
  "+24" and "+137" each inside a last face.
