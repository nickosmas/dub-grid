# 68j. The rest of a scheduler's work

Five lessons in the test sandbox for people who edit the schedule.

## Shipped

- **How publishing works**: drafts, saving, discarding, publishing, then
  Highlight Changes and Publish History. On a phone, which has neither, it ends
  once published. The publish step covers work limits and coverage gaps, since
  that is where they are listed.
- **How to correct a past day**: opening it, correcting it, saving, and the mark
  it leaves.
- **How to fit more into a day**: an absence beside a shift with its time, and
  schedule notes when the organization has them and the person can add them.
- **How to copy and move shifts**: right-click, the shortcuts and dragging. Not
  offered on a phone.
- **How to fill a week**: importing the week before, with recurring schedules
  named beside it.

## Decisions

- Importing is practiced and recurring schedules are only described, since the
  sandbox copies no recurring schedules.
- Pasting asks before it replaces a shift and dragging doesn't, so the copying
  lesson says both.

## Engine

- `pressAs` lets Show me right-click, and `show` lets it take several presses.
- `weeksAhead` in `guides.ts` opens a lesson on the week that has what it needs.
- The sample schedule starts a week earlier on a Sunday, so there is always a
  past day to correct.
- On a phone the card moves to the top when what it points at is held at the
  foot of the screen, and keeps its room while it isn't drawn.
