# Publish brackets say who and when, and only warn about real work

**Type:** Fix
**Status:** complete

## The problem

The publish brackets shipped on 2026-12-13 (`change-marks-need-a-published-day`)
said too little in one place and too much in another (owner, 2026-12-14):

- **Not published yet** covered unpublished days with nothing on them, which is
  plain from the empty grid. Staff saw it too, over weeks with nothing to show.
- **Published** alone told an editor nothing they could act on.

## The fix

- **Not published yet** covers a run of unpublished days only when one of them
  holds a draft (a shift, absence or note change). Brackets still need two
  kinds to draw, so a published period beside an empty one shows none, and
  staff, who never see drafts, never see a bracket.
- **Published** names when and who, in the organization's time zone, with the
  viewer as "You":
  - **Published Dec 12, 3:40 PM · Maria Lopez** when one publish showed every
    day under it, for the first time.
  - **Republished ...** when every day under it had been published before;
    hover adds "First published ...".
  - **Last published ...** when the days went out at different times, or one
    publish showed some again and some for the first time; hover lists each
    publish with its days.
  - With Highlight changes, **First published ...** gets the time and name too.
- `Hint` takes several short lines, so the tooltip can list publishes without
  reaching for the raw tooltip primitives.

## Build steps

1. [x] `publish-day-states` keeps each day's first and latest publish, groups
       published days into one run and words the label and hover lines; the page
       passes days with drafts (`draftDateKeys`) and the actor names it already
       loads. Done when the unit tests cover each label and the empty-day rule.
2. [x] Docs and the overview rule say the same.

## Verify

On a 2 Weeks view with one week published and a draft in the other, the
brackets read "Republished … · <name>" (or Published) and "Not published yet";
deleting the draft removes both.

## Outcome

Unit tests cover each label, the hover lines, the empty-day rule and
`draftDateKeys`.
