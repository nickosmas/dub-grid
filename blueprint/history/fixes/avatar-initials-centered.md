# Fix: initials sit centered in every face of an avatar stack

**Type:** Fix
**Status:** complete

## Problem

The avatar stack (`AvatarStack`, web and mobile) shifted a covered face's
initials left into the part the next face left in view. The owner wants them
centered in every face, even where the next face hides part of them
(owner, 2026-12-20).

## Fix

- Web: a face no longer pads its right side; its initials center on the whole
  face and the next face, drawn above it with its ring, covers what it covers.
- Mobile: the same, and on glass, where the gap to the next face is cut out of
  the circle, the initials are clipped where the cut begins so no letter shows
  in the gap.
- The design-tokens test that held every initial in view goes, since that is
  no longer the rule.

## Build steps

- [x] 1. Center the initials on web and mobile and clip them at the glass cut.
      Done when type-check, the avatar tests and lint pass and the phone shows
      centered initials cut at the gap.

## Outcome

- Web and mobile type-check, `PresenceAvatars.test.tsx` (9) and
  `avatar-stack.test.ts` (7) pass; the two components lint clean.
- iPhone 17 simulator: the calm pill's Who's working shows HW, JD and QM
  centered, the covered letters cut cleanly at the glass gap, then "+24".
- Web: the editors-online chip and Home's Who's working row render, light and
  dark; local data has one other editor, so no covered face showed there.
