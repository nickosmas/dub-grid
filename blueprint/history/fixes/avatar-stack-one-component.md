# One avatar stack on web and mobile

**Type:** Fix
**Status:** complete

## The problem

Avatar stacks were drawn three ways. The phone shared `FaceStack`, reached
through a `WorkingFaces` wrapper, with the first face on top and the rest as
an outlined "+2" bubble. The web drew its own stacks inside `HomeWhoIsWorking`
and `PresenceAvatars`, and its ui kit carried an unused `AvatarGroup` with a
third look. A new surface had no single component to reach for.

The owner redesigned the stack after a reference image and asked for every
stack to be one reusable component (owner, 2026-12-20). Design: "Avatar stacks
redesign" canvas (https://claude.ai/artifact/S4gcGCezwaV33Nme2MwYPj).

## The fix

- Each face tucks over the one before it, so the row reads left to right and
  ends on the count. A ring of the ground parts each face from the next (2px,
  3px from 40px); on glass the gap is cut out instead.
- Faces overlap by a quarter of their width. A covered face's initials sit in
  the part still in view.
- Three faces, then "+N" as bold text at half a face's height; no bubble.
- Standing alone, the stack sits in its own chip led by an icon (a green dot
  for editors online). In a card, strip or pill it sits bare.
- A count beside the stack ("6 people") goes where "+N" now says it; the
  control's accessible label keeps the full count.
- Geometry lives in `@dubgrid/design-tokens` (`getAvatarStackGeometry`,
  `splitAvatarStack`), read by `AvatarStack` on web
  (`components/ui/avatar-stack.tsx`) and on mobile
  (`shared/components/AvatarStack.tsx`). `FaceStack`, `WorkingFaces` and the
  unused `AvatarGroup` go. A lint rule, `design/no-hand-rolled-avatar-stack`,
  fails a stack drawn anywhere else.

Must not break: the editors-online roster (hover, focus, Escape, profiles on
open), the Who's working links, the calm pill, and the shift card's Working
with strip in both of its card styles.

## Build steps

- [x] 1. Shared geometry and split in `@dubgrid/design-tokens`, with tests.
      Done when the tests pass and both apps can import it.
- [x] 2. Web `AvatarStack`; Home's Who's working row and the Schedule's editors
      online use it; `AvatarGroup` removed. Done when the web tests pass and the
      two surfaces render the new stack in light and dark.
- [x] 3. Mobile `AvatarStack` replaces `FaceStack` and `WorkingFaces` on the
      Who's working rows, the shift card and the calm pill. Done when mobile
      tests and type-check pass.
- [x] 4. Lint rule `design/no-hand-rolled-avatar-stack` with its tests, wired
      for web and mobile. Done when `npm run lint:rules` and `npm run lint` pass.

## Verify

- `npm run type-check`, `npm run lint`, `npm run lint:rules`, `npm run test`.
- Web: Home under an empty day shows "Who's working today" with three faces and
  "+N"; the Schedule toolbar shows the online chip, and hovering it opens
  Editors online.

## Outcome

- `npm run type-check`, `npm run lint`, `npm run lint:rules` (89 pass) and the
  mobile tests (3004 pass) are green; the design-tokens tests pass (8).
- Web, light and dark: the Schedule chip reads "1 online" with a green dot and
  the other editor's face, and hovering it opens Editors online; Home's Who's
  working row draws the faces and keeps the count in its label.
- iPhone 17 simulator: a free day's Who's working pill draws three faces with
  glass cut between them and "+24"; its label reads "Who's working, 27
  people".
- The lint rule flags each stack this fix replaced when run on `dev`'s copies.
