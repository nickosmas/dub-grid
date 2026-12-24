# Feature: Lessons, and How Auto-build works

**From build-plan:** feature 68d
**Status:** complete

## Design reference

"Web product tour" canvas: https://claude.ai/artifact/RZtCBn4LekTWY9Yxox61ho

## Decisions

- A lesson runs in a new test sandbox every time. The sandbox is introduced the
  first time only; starting a lesson from inside one asks before starting over.
- A step to do ends when the page shows it is done, however it was done. Show me
  presses the control for the person and rests until the page answers, since a
  second press could undo the first.
- Back returns to a read-only step, or closes what the last step opened. It is
  not offered where something was saved.
- A step that isn't on the page says so and lets the person move on.
- Auto-build isn't offered on a phone, which has no Schedule Builder.
