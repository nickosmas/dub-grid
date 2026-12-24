# 68i. People guides

Tours and lessons for the People page (owner, 2026-12-23: inviting, changing
status, and everything managers need to be trained on).

## Shipped

- **Learn DubGrid by page.** Guides sit under Schedule and People tabs, opening
  on the page you're on. Each guide opens the page it is about.
- **Tour of People**, for managers and for anyone who only reads the list.
- **Tour of a person's page**: status, invitation, tabs, details, access and the
  arrows. It opens the first active person who isn't the viewer.
- **How to invite someone**, a tour on the real page that opens the Add window
  and stops before anything is sent. It isn't offered inside the sandbox.
- **How to add someone** and **How to change someone's status**, lessons in the
  test sandbox. Show me can now type as well as press.

## Decisions

- Changing access is taught in the person tour, not as a lesson: people in the
  sandbox have no accounts, so there is no access there to change.
- These guides follow the approved pattern of the earlier ones; their screens
  were not drawn on the canvas first.

## Engine

`PageTour` and `PageLesson` run the guides a page has and leave another page's
waiting. `pathOf` in `guides.ts` says where each starts.

## Changed after review (owner, 2026-12-23)

- No step states what is apparent by looking. Every tour and lesson was
  reworded to lead with a meaning, a consequence, a limit or a shortcut.
- The People list tour is only for people who manage staff: for anyone else it
  only described the list.
- The Schedule tour dropped its period step and picture, and gained Schedule
  Builder and More tools.
- Someone with a planned status change is never the lesson's example, since
  only one other status is offered to them.
- Leaving the sandbox from a sandbox person's page opens People.
