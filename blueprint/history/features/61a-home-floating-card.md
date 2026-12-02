# Feature: The floating card on the staff Home

**From build-plan:** feature 61a (parent 61, Web Home like the phone's)
**Status:** verified
**Branch:** `feature/61a-home-floating-card`

## Goal

Staff open the web Home and see the phone's Home header as a floating blue
card on the left: today's date, a greeting, the week controls, the week's hours
and their week day by day, with every day state the canvas shows. It replaces
the sticky period toolbar and the "Your week" card on the staff Home. The shift
card, lists and the manager screen follow in 61b to 61d.

## Design reference

- Canvas "Web Home harmonized with mobile":
  https://claude.ai/artifact/QoUayYaypaLRwjU8o7wPEy (private to the owner).
  - Boards **C · Side panel** (light and dark): the floating card, User screen.
  - Board **C week rows · every day state** (light and dark): the seven
    example weeks this spec must reproduce.
- Before Step 3, export the two boards as PNGs into
  `blueprint/reference/61a-floating-card-light.png`,
  `61a-floating-card-dark.png` and `61a-week-rows.png` (the canvas renders
  locally with Playwright, per the "Canvas local render" memory) and link them
  here.
- Phone reference: `apps/mobile/src/features/dashboard/components/HomeGlassHeader.tsx`.

## In scope

- **The card** (desktop, at least 1024px): 336px wide, inset 20-24px from the
  page edges, 20px radius, the hero wash (`getHeroBackgroundCss` from
  `@dubgrid/design-tokens`) and a shadow. It spans the full height at the window's
  left edge, and its rows share the card's height (owner, 2026-12-01). The
  staff Home always shows 2 weeks, with no Week menu (owner, 2026-12-01).
- **Inside the card, top to bottom:**
  - the date line ("Tuesday, December 1", in the organization's timezone)
  - the greeting on two lines ("Good afternoon," then the first name), from the
    phone's `getHomeGreeting`
  - week arrows (34px square, 6px radius, a white 28% border on the wash)
  - **This week**, shown only when the period is not the current one
  - a **Week** menu on the right offering Week or 2 Weeks
  - the period label ("This week", "Next week", "Last week", or the dates), the
    hours figure (72px, the "h" faint) and the caption "4 shifts · Nov 29 - Dec 5"
  - the period's rows
- **A row for each day**, in every state from the canvas:
  - past days dimmed, and today on a lighter wash
  - one shift, or two shifts in one row
  - an overnight shift named with both days ("Thu 11:00 PM - Fri 7:00 AM")
  - a partial absence beside a shift (left early or arrived late) as a pill
    with its time
  - a whole-day absence
  - a run of whole-day absences as one row ("WED 2 - FRI 4 · Vacation ×3",
    via `buildAbsenceRuns`)
  - the day off absence reading "Day off"
  - an empty day reading "No shift"
  - Away as one row ("Until Mon, Dec 14")
  - days before a first day as one quiet row, then a "First day" tag
  - a schedule note dot
- **Tags under the shift**, never beside it, so long times never truncate.
  Each is a white pill with a colored dot:
  - green: New, Picked up
  - amber: Changed, Swap waiting, Pickup waiting, Swapped
  - red: Called off and Given away, with the shift struck through
  - slate: Swap asked (waiting on a teammate)
  - white: Corrected, First day
- **Pickup waiting** draws a dashed amber outline around the claimer's row.
- **2 Weeks** shows 14 rows. The card scrolls inside itself past the viewport
  height and never grows the page.
- **The staff layout:**
  - the sticky period toolbar goes on the staff Home
  - the card sits left and the existing shift card and lists sit right,
    unchanged until 61b and 61c
  - the "Your week" card is removed
  - below 1024px the card stacks above the page at full width (61e gives it
    its final narrow form)
- **Loading state:** a skeleton of the card that matches its shape.
- Light and dark themes.

## Out of scope

- The shift card's new content and states (61b).
- Restyling Open shifts for you and Your requests (61c).
- The manager screen, Team coverage beside the hours, and Needs you (61d).
  Managers keep today's Admin Home in 61a.
- The final tablet and phone form (61e).
- Any API or migration change. The rows read data the Home already loads,
  except possibly corrections (see Step 2d).

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Share the header wording** - move `getHomeGreeting`,
      `formatHomeDateLine`, `splitHoursFigure`, `formatHomeWeekCaption` and
      `formatHomeCoverageCaption` from
      `apps/mobile/src/features/dashboard/lib/home-glass-header.ts` into
      `packages/domain/src/home-header.ts` (exported from the package index), with
      their tests. Mobile imports them from `@dubgrid/domain`;
      `countScheduledShifts` stays in mobile because it reads `MobileScheduleEntry`.
      Bring along or inline the `formatHoursValue` they use, without changing
      output.
      _Done when:_ `npm run build:packages`, `npm run type-check` and
      `npm run test:mobile` pass; the old mobile file is gone or only re-exports;
      the moved tests pass in `packages/domain`.

- [x] **Step 2a - The row model: shifts, absences, today** - a pure builder,
      `apps/web/src/components/dashboard/home/homeWeekRows.ts`, from the Home's
      schedule items, the period dates and today's key to `HomeWeekRow[]`. It
      covers:
  - past and today, empty days, one or two shifts
  - overnight times naming both days, 12-hour times
  - partial absences in time order, whole-day absences, the day off
  - change tags (Changed, New, and a removed shift struck through), via the
    item's existing `changeBadge`
  - the note dot, via `noteMarks`

  _Done when:_ `homeWeekRows.test.ts` covers each of these with exact labels
  and passes under `npm run test:web`.

- [x] **Step 2b - Runs and spans** - the same builder merges whole-day absence
      runs into one row with a "WED 2 - FRI 4" head and a "Name ×N" label, using
      `buildAbsenceRuns` and `formatAbsenceRunLabel` from
      `@dubgrid/schedule-core`. It shows an Away person's days as one "Away" row
      ("Until Mon, Dec 14"; "Away" alone with no return date), and the days before
      a future `first_day` as one quiet row followed by a "First day" tag. A run
      breaks at a different absence, a worked day, and the end of the week, as in
      the grid.
      _Done when:_ tests cover a run inside a week, a run cut at Saturday, Away
      with and without a return date, and a first day mid-week; all pass.

- [x] **Step 2c - Request marks** - move `buildRequestMarks` and its tests from
      `app/(app)/schedule/_lib/request-marks.ts` to `apps/web/src/lib/` (the
      schedule page imports the new path unchanged). The row builder turns the
      viewer's own requests into tags:
  - Picked up, Called off, Swap waiting, Pickup waiting (claim outline),
    Given away, Swapped
  - Swap asked, while a teammate must answer

  The colors follow item 57: amber when a manager must answer, slate when a
  teammate must, green for a gained shift, red for a lost one.
  _Done when:_ the schedule page's tests still pass, and new row tests cover
  each tag from fixture `ShiftRequest`s.

- [x] **Step 2d - Corrected days** - find where the Home can read the
      viewer's own corrections (item 53 records; `apps/web/src/lib/shift-records.ts`
      already maps `state === "corrected"`). If the Home already loads them, tag
      the day "Corrected". If it needs a fetch, add one scoped to the viewer's
      employee id and the period through the existing records route, with no new
      endpoint. Stop and ask if neither exists.
      _Done when:_ a corrected past day shows the tag in a test, and any new query
      is scoped to the authenticated viewer and the effective organization id.
      _Finding (2026-12-01):_ the Home has no corrections, and the only source
      (`fetchCorrections`, a schedule-manage action) is limited to people who edit
      shifts. Owner decision (2026-12-01): staff see their own corrections. A new
      `fetchMyCorrectedDates` action returns only the dates of the caller's own
      corrected days, the employee resolved from the session and the effective
      organization; no reason, corrector or other person's days.

- [x] **Step 3 - The card component** - `HomeSideCard.tsx` renders the props
      from Steps 1 and 2: the date, greeting, controls, figure, caption and rows,
      with the wash, the white-on-wash controls, the tag pills with their dot, the
      dashed claim outline, dimmed past days and today's lighter wash.
  - Buttons use the `dg-btn` geometry with on-wash colors.
  - The Week menu is the existing menu component, never a native select.
  - Times use `dg-tabular-nums`.
  - Labels read the organization's terminology.

  _Done when:_ a temporary dev-only harness route renders the seven canvas
  weeks in light and dark. Screenshots match the reference PNGs in layout,
  spacing, colors and wording, and the route is removed before the step's
  diff is shown.

- [x] **Step 4 - Put it on the staff Home** -
  - `DashboardView` stops rendering `DashboardHeader` and the sticky bar in
    staff mode and passes the period handlers to `UserDashboard`.
  - `UserDashboard` lays out the card on the left and the existing hero, cover
    requests, available shifts and action rail on the right, and drops
    `MyWeekSection`.
  - The staff loading skeleton gains the card's shape.
  - Below 1024px the card stacks above, full width.
  - Update the tests and Playwright selectors that read `user-dashboard-my-week`.

  _Done when:_ signed in as a staff QA account against local Supabase, the
  Home shows the card in light and dark, 2 Weeks, and next and last week. The
  arrows, This week and the Week menu change the period. Screenshots are
  captured; no console errors; `npm run type-check`, `npm run lint` and
  `npm run test:web` pass.

- [x] **Step 5 - Docs** - update `docs/features/dashboard.mdx`, which still
      describes "Your week", and refresh its fingerprint.
      _Done when:_ `npm run docs:verify` passes.

## Files / areas

- `packages/domain/src/home-header.ts` and its test (new), plus
  `packages/domain/src/index.ts`
- `apps/mobile/src/features/dashboard/lib/home-glass-header.ts`, its test, and
  the files that import it
- `apps/web/src/components/dashboard/home/homeWeekRows.ts` and its test (new)
- `apps/web/src/components/dashboard/home/HomeSideCard.tsx` (new)
- `apps/web/src/lib/request-marks.ts` (moved) and
  `app/(app)/schedule/SchedulePageClient.tsx` (its import)
- `apps/web/src/components/dashboard/DashboardView.tsx`, `UserDashboard.tsx`,
  `DashboardLoading.tsx`
- Playwright specs that read the staff Home
- `docs/features/dashboard.mdx` and the accuracy manifest

## Data / contracts

- **`HomeWeekRow`** (load-bearing: 61d's manager card and 61e reuse it):

  ```ts
  type HomeWeekRowTag = {
    label: string;
    tone: "green" | "amber" | "red" | "slate" | "white";
  };
  type HomeWeekRowLine =
    | { kind: "shift"; title: string; time: string; struck: boolean }
    | { kind: "absence"; title: string; time: string | null }
    | { kind: "empty"; title: string }; // "No shift", "Day off", "Before your first day"
  interface HomeWeekRow {
    key: string;
    head: string; // "TUE 1" or "WED 2 - FRI 4"
    dateKeys: string[]; // every day the row covers
    isPast: boolean;
    isToday: boolean;
    lines: HomeWeekRowLine[];
    tags: HomeWeekRowTag[];
    hasNote: boolean;
    claimOutline: boolean; // Pickup waiting
  }
  ```

- **`HomeSideCardProps`:**
  - the date line, greeting and name
  - the period label, hours, shift count and dates caption
  - `rows: HomeWeekRow[]`
  - `isCurrentPeriod`, `viewMode`
  - `onPrev`, `onNext`, `onThisWeek`, `onViewModeChange`
- No schema, migration or route change. 2d may add a client query against an
  existing route only.

## Testing

- **Unit tests (Vitest), required by the gate:**
  - the moved header helpers
  - every `homeWeekRows` case in Steps 2a to 2d
  - the moved `buildRequestMarks`
- **Browser evidence (Playwright or the browser pane) for Steps 3 and 4:**
  screenshots of the card in light and dark, Week and 2 Weeks, a past week,
  next week, and the stacked layout at 768px.
- **Each step:** `npm run type-check`, `npm run lint` and `npm run test:web`.
  Add `npm run test:mobile` for Step 1, and `npm run docs:verify` for Step 5.

## Notes for the AI

- The card lives in a client component; the dashboard is already
  `"use client"`.
- Times are 12-hour. A shift crossing midnight names both days. Never use
  tabular figures in prose.
- Read terminology (focus areas, absences) from the organization's settings,
  never hardcoded English defaults.
- Buttons: Week is a menu trigger, and the arrows and This week are on-wash
  outline buttons. There are no filled brand buttons in the card.
- Staff copy never says "DubGrid".
- Never reimplement coverage or absence-run math. Use `@dubgrid/schedule-core`.
- Several agents share the repo root. Work in this worktree on
  `feature/61a-home-floating-card`, and verify commits from here. The
  worktree's `node_modules` must be symlinks to the root's; check before
  running checks.
- Use QA accounts for sign-in, never the owner's own login.
