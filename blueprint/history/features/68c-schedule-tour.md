# Feature: Tour of the Schedule and Learn DubGrid

**From build-plan:** feature 68c
**Status:** complete

## Design reference

"Web product tour" canvas: https://claude.ai/artifact/RZtCBn4LekTWY9Yxox61ho (look 4, "Moving preview").

## Decisions

- A step whose target isn't on the page is left out, so nothing points at
  something that isn't there. Back and Escape end a tour.
- Learn DubGrid is in the web account menu and at the end of the welcome. What
  each person has finished is kept in their membership's
  `tooltip_tours_completed`.
- Its previews are the app's own screens, refreshed with
  `npm run guides:pictures` (`apps/web/src/features/guides/pictures/README.md`).
- The tour's words and every preview follow the organization's choice of shift
  codes or full names: codes are explained, names never mention a code (owner,
  2026-12-23).
- Someone new who saves their first draft is told once that staff can't see it
  until they publish.
