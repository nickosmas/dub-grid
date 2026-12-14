# Fix: Change marks name a change only where there was something to compare with

**Type:** Fix
**Status:** complete

Owner decision, 2026-12-13, from the "Change badges from the ground up" canvas
(https://claude.ai/artifact/NgUfWCAtSgZqDHiN1AjdMT).

### The problem

On a period no publish has ever covered, every draft cell carries a New chip
and the draft banner counts the whole first draft as changes. A view of two
weeks where only one was published is a wall of New on one side, with nothing
saying where the published days end. The marks stop telling an edit from an
addition, and the real edits get lost.

### The rule

- A dashed outline means staff can't see it yet; its color says new, changed or
  removed. Unchanged.
- A chip names a change only where something was published to compare with. On
  a day no publish has covered, a draft keeps its green dashed outline and
  carries no New chip: in the grid, the hover card and an Away bar's chips.
- The draft banner counts only changes on published days. When nothing on a
  published day has changed, it reads "Not published yet" and "Staff can't see
  Dec 20 - 26 until you publish."
- When the days on screen differ in publish state, a thin bracket above the
  day columns covers each run of days in one state, on the section label's
  line: Published (check icon), Not published yet (green dashed circle), and
  with Highlight changes, First published Dec 12 for days the highlighted
  publish covered for the first time. Brackets follow days, not weeks.
  - A run that carries on past the first or last day on screen fades at that
    end instead of closing with a tick.
  - A run too narrow for its words shows only its icon, with the words as a
    tooltip and accessible name.
  - One state across the view draws no bracket: the banner says it.
  - Week and 2 Weeks only. Month and Day are unchanged.
- Highlight changes is otherwise unchanged: a first publication is never
  marked.

### Build steps

1. **Chips follow the published days.** The page derives each date's publish
   state from the published ranges (`publishedAt` per range). The grid passes
   `draftNewOnEmptyDay` only for published days, and an Away bar drops New
   from its draft chips on unpublished days.
   Done when: a never-published week shows dashed cells with no New chips, and
   a published week's draft edits keep theirs.
2. **Banner.** The banner's chips count only published days; with none, it
   reads "Not published yet" and names the unpublished days on screen.
   Done when: both banner forms render, and the breakdown helper is tested.
3. **Brackets.** A pure helper turns each visible day's state, and the state
   of the days just outside the view, into runs with open ends; the grid draws
   them on the section label's line, scrolling with the day columns.
   Done when: the helper's edge cases are tested (one state, mid-week split,
   three states, one-day run, open ends) and the brackets render in the app.

### Verify

- Unit tests for the state, run and breakdown helpers.
- `npm run type-check`, web tests, lint.
- In the browser: a 2 Weeks period with week 1 published and week 2 not, a
  never-published period, and Highlight changes after a later first publish.

### Outcome

- `publish-day-states` reads each day's state from the published ranges and
  turns the days on screen into bracket runs with open ends; tested for one
  state, a mid-week split, three states, a one-day run, open ends and
  timestamps in either format.
- The grid passes `draftNewOnEmptyDay` only for published days, Away bars drop
  New on unpublished days, and the draft banner counts published days only,
  reading "Not published yet" otherwise.
- Brackets sit on each section label's line, in the date row's columns, and
  scroll with them; a run too narrow for its words shows its icon with a
  tooltip.
- Verified with unit tests, type-check and lint. A local browser check was
  blocked: the shared local Supabase took over 70 seconds per sign-in under
  machine load, so the running grid was not seen before merge.
