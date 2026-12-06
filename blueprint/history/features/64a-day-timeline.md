# Feature: Day timeline

**From build-plan:** feature 64a
**Status:** complete (2026-12-06)

## Goal

The web Schedule gets a Day view: one day as a timeline of who works it
across every focus area, so anyone who can see the Schedule, and managers in
particular, can read the whole facility's day at a glance. Managers reach it
from Home.

## Design reference

"Working today on web Home" canvas, board B3 (Schedule page, Day view):
https://claude.ai/artifact/GtQuqLbvm1FQ1UDcXEAJGf#artboard-ScheduleDay.
The rows, bars, labels, fold, now line and No set hours group follow it.
Its Add open shifts action is 64b, not this spec.

## In scope

- **Day in the view picker.** Day, 1 Week, 2 Weeks, Month on desktop and
  tablet. Not at phone width, where the schedule is already a day view.
  Leaving Day returns to the span chosen before.
- **Stepping.** The arrows move one day, Today returns to today, and the
  toolbar label reads the day ("Sunday, December 6"). The underlying data is
  the week holding the day, so loading, publish state and drafts work as
  they do for 1 Week.
- **The timeline.** It shows what the grid shows: drafts for editors, the
  published schedule for staff.
  - **Rows.** One row per person working the day, grouped by focus area in
    the organization's order, each area folding from its header, which
    shows its headcount and, on today, how many are on duty.
  - **Names.** Each row shows the person (You for the viewer) and their
    certification abbreviation.
  - **Axis and now line.** The axis runs from midnight to the latest end,
    at least to the next midnight, with an hour row that stays put while
    scrolling. Today has a now line.
  - **Bar labels.** A bar is its shift's name, then the job unless it's the
    default job, then times only when they differ from the shift's regular
    hours.
  - **Absences.** An absence beside a shift is its own striped bar labeled
    with the time it covers.
  - **The night before.** A shift from the night before that runs past
    midnight shows from midnight as "Night · from Sat 11:00 PM".
  - **Open shifts.** Open shifts on the day (call-offs and coverage gaps
    the viewer may see) are dashed rows in their area.
  - **No set hours.** Work with no set hours sits in a "No set hours" group
    after the areas, naming job, hours and area.
  - **Fading.** On today, work already over fades.
  - **Filters.** The focus-area tabs and Search staff narrow the rows.
  - **Empty day.** A day with nobody working says so.
- **Read only.** No bar opens or edits anything. Tools that act on the
  visible grid (bulk delete, import previous, fill from recurring, export)
  and the coverage panel are not offered in Day.
- **Home link.** A "See who's working today" link for managers on the web
  Home, under Team coverage in the floating card (and at the right of the
  period bar on the team-only Home of a manager with no shifts), opening
  Schedule in Day on today (`/schedule?view=day`).

## Out of scope

- Adding open shifts (64b).
- Editing from Day, including opening the cell panel.
- Highlight changes, request marks and note dots on bars.
- Mobile apps (the phone's Schedule already does this job).

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Prototype** - the Design canvas board B3, approved by the
      owner (2026-12-06). _Done when:_ the owner signs off on the board.
- [x] **Step 2 - Timeline model** - `_lib/day-timeline.ts`, a pure function
      from the day's cells, the night before's cells, open shifts, people, focus
      areas, shifts, jobs, certifications and absence types to areas, rows,
      bars, the No set hours group, counts and the axis. _Done when:_ unit tests
      cover regular and custom times, the default job, an overnight shift on
      both days, an absence beside a shift on either side, shiftless work, an
      open shift, the now counts and an empty day.
- [x] **Step 3 - Timeline component** - `_components/DayTimeline.tsx`
      draws the model: the sticky hour row, folding area headers, rows, bars
      with hover titles, the now line, the empty state. _Done when:_ it type-checks
      and renders the model in the page (step 4).
- [x] **Step 4 - Day in the page and toolbar** - the Day option (not at
      phone width), day stepping, the day label, the grid swapped for the
      timeline, grid tools hidden, `?view=day` opening Day on today. _Done when:_
      in the running app Day shows the timeline, the arrows step days, Today
      comes back, 1 Week, 2 Weeks and Month still work, and the toolbar test
      covers the Day option.
- [x] **Step 5 - Home link** - "See who's working today" for managers in
      the floating card. _Done when:_ a manager's Home shows it and it opens
      Schedule in Day on today; staff don't see it.

## Files / areas

- `apps/web/src/app/(app)/schedule/_lib/day-timeline.ts` (new) and its test
- `apps/web/src/app/(app)/schedule/_components/DayTimeline.tsx` (new)
- `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx`
- `apps/web/src/components/Toolbar.tsx` and `__tests__/Toolbar.test.tsx`
- `apps/web/src/components/dashboard/home/HomeSideCard.tsx`

## Data / contracts

- No schema change and no new endpoint: Day reads the page's loaded
  `ShiftMap` (`effective` per viewer) and `gridOpenShifts`.
- `DayTimelineModel` (in `day-timeline.ts`) is load-bearing for 64b, which
  adds draft open shifts as rows in the same areas.
- `?view=day` on `/schedule` opens Day on today.

## Testing

- Vitest for `day-timeline.ts` (step 2) and the Toolbar Day option (step 4).
- Browser evidence for steps 3 to 5: Day on today with the now line, a day
  stepped to, the fold, Search staff, and the Home link as a manager and as
  staff.
- `npm run type-check`, `npm run lint`, `npm run test:web`.

## Notes for the AI

- Times are org-timezone: today is `todayKey`, now comes from
  `currentTimeTick` in `orgTimeZone`. Show times 12-hour; a time on the
  next day names it ("Mon 7:00 AM").
- Custom times are `|`-delimited per segment; an absence beside a shift has
  already cut its shift's custom time, so compare the shift's times with
  the absence removed (`withoutAbsenceBesideShifts`) before showing them.
- Hide the default job with `shouldShowJobOnGrid`.
- Never hardcode the focus-area term; the No set hours group names areas
  by their own names.
- Day is a view state on the page, not a new span: `spanWeeks` stays 1
  while it's on, so every reader of the span keeps working.

## What shipped

- Day in the view picker on desktop and tablet; arrows step a day, Today
  returns, the label names the day, and leaving Day restores the span chosen
  before. Grid tools, export and the coverage panel are not offered in Day.
- `buildDayTimeline` (14 unit tests) and `DayTimeline`: areas that fold with
  headcount and on-duty count, the night before from midnight, custom hours
  only when they differ, the job unless default, absences beside shifts,
  open shifts as dashed rows, No set hours, the now line and fading on today,
  hover detail through the app's tooltip, light and dark themes.
- "See who's working today" on the managers' Home: in the floating card under
  Team coverage, and on the team-only Home of a manager with no shifts.
- Verified in the running app (Calm Haven, local): Home link to Day on today,
  the empty day, Kenneth Crawford's "Evening Shift · Supervisor" and "Day
  Shift · Supervisor · 8:00 AM - 4:30 PM", Margaret Sullivan's "Office · 8h ·
  Skilled Nursing", switching to 2 Weeks and back, dark mode.
