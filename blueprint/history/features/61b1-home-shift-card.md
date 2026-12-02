# Feature: The Home shift card and every day state

**From build-plan:** feature 61b1 (parent 61b, The shift card; item 61, Web Home like the phone's)
**Status:** verified
**Branch:** `feature/61b-home-shift-card`

## Goal

Beside the floating card, the staff Home shows one plain shift card for a
chosen day, holding everything the phone's shift detail shows for that day,
with no Details view. It replaces today's blue `MeHeroCard`. Clicking a row in
the floating card picks the day. Requests, the publisher line and the Drop
shift and Swap actions follow in 61b2.

## Design reference

- Canvas "Web Home harmonized with mobile":
  https://claude.ai/artifact/QoUayYaypaLRwjU8o7wPEy (private to the owner).
  - **C · Side panel** (light and dark): the card's place beside the floating card.
  - **C shift card · today, two shifts, overnight**, **· absences and status**
    and **· called in sick, split days, dropped, corrected** (light and dark):
    the states this spec reproduces. Request, publisher and action parts of
    those boards are 61b2.
- Exported references: `blueprint/reference/61b1-card-today.png`,
  `61b1-card-absence.png`, `61b1-card-edge.png`, each with a `-dark` twin.
- Phone reference: `apps/mobile/src/features/schedule/screens/ShiftDetailScreen.tsx`.
- Owner rules (2026-12-01): no Job / Focus area / Hours strip; one detail line
  under each shift ("Certified Nursing Assistant · East Wing · 8h"); a
  two-shift day is two boxes, "Shift 1 of 2" then the shift's name, each with
  its own time, progress, detail line and Working with. Before opens in a
  popup and the card itself is the after. The card is a plain surface, never
  the blue wash.

## In scope

- **Which day the card shows.**
  - Until a row is clicked: today's shift on duty or later today, else the next
    shift ahead (today's `getFeaturedHeroItem` rule).
  - Clicking a row in the floating card picks its day. A picked row gets the
    lighter wash the canvas shows. Rows become buttons with an accessible
    name ("Thursday, December 3, Evening Shift").
  - Picking a run row (absence, Away, before first day) shows its first day.
  - Moving to another period keeps a picked day only while it is on screen.
- **Card header:** a date tile (weekday, day), a status badge, the title and
  the time.
  - Badge: On duty (green), Later today, Tomorrow, Upcoming, Done (quiet), and
    for no shift Day off, the absence's name, Away, or First day ahead.
  - Countdown beside the time, colored as on the canvas: "Ends in 20 min",
    "Starts in 2h 10m", "Tomorrow at 7:00 AM", "Ended at 3:00 PM".
  - A progress bar while on duty.
- **Each shift** (one box per shift on a two-shift day, "Shift 1 of 2"):
  - name, 12-hour time (an overnight shift names both days), progress while on duty
  - the detail line: job spelled out · focus area · hours (org terminology)
  - a Mentored pill when the assignment is mentored
  - Changed or New beside the name (the item's `changeBadge`), and a removed
    shift struck through as "Shift removed"
  - a partial absence beside it (left early, arrived late) as a pill with the
    time it covers, in time order, inside the box of the shift it meets
  - schedule notes of that shift
  - **Working with:** everyone on the same shift and focus area by name, with
    their job, and their own time when it differs from this shift's.
- **See before:** a button on a changed shift opens a popup with the shift
  change's Before (`ShiftChangeWas`), every field that differs, no After.
  Absent when the item carries no previous change, which is how the server
  leaves change details out when Settings > Display hides them (item 46f).
- **Days with no shift:**
  - whole-day absence: its name, "All day", and its run ("Vacation · Dec 2 - 4")
  - day off: "Day off"
  - Away: "Away until Mon, Dec 14", or "Away" with no return date
  - before a first day: "Your first day is Mon, Dec 7"
  - nothing scheduled: a quiet "Nothing scheduled" with the next shift if one
    exists ("Next: Thu, Dec 3 · Evening Shift")
- **Footer:** "Next: Thu, Dec 3 · Evening Shift" when a later shift exists.
- Light and dark, and the loading skeleton's shift card matching the new card.

## Out of scope

- Published by, Drop shift and Swap, a request already open, called off,
  picked up and swapped states (61b2). The card leaves room for them; it shows
  no action buttons in 61b1.
- Open shifts for you and Your requests (61c), the manager screen (61d),
  narrow widths (61e), Month (61f).
- Any API or migration change: the card reads what the Home already loads.

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - The card model** - a pure builder,
      `apps/web/src/components/dashboard/home/homeShiftCardModel.ts`, from the
      Home's schedule items, the viewer's employee id, the chosen day, today and
      the current minute to a `HomeShiftCard` (contract below). It covers badge
      and countdown for on duty, later, tomorrow, upcoming and done; one or two
      shift boxes; overnight times; the detail line; Mentored; change badge and
      removed; partial absences placed in the box they meet; notes; and
      Working with (same shift and focus area, own time when it differs).
      _Done when:_ `homeShiftCard.test.ts` covers each case with exact labels
      and passes under `npm run test:web`.
- [x] **Step 2 - Days with no shift** - the same builder for whole-day
      absence (with its run), day off, Away (with and without a return date),
      before a first day, and nothing scheduled with and without a next shift;
      and the default day when nothing is picked.
      _Done when:_ tests cover each with exact labels and pass.
- [x] **Step 3 - Render the card** - `home/HomeShiftCard.tsx` renders the
      model on a plain surface per the canvas and replaces `MeHeroCard` and
      `HeroEmptyState` on the staff Home. The old hero code and its constants
      go when nothing else uses them.
      _Done when:_ type-check and lint pass; screenshots at 1280px, light and
      dark, match the exported boards for on duty, two shifts, left early and
      Vacation; no console errors.
- [x] **Step 4 - Pick a day** - rows in `HomeSideCard` become buttons that
      pick their day; the picked row shows the lighter wash; the card follows.
      Keyboard: Tab reaches each row, Enter and Space pick it.
      _Done when:_ clicking a later row in the browser changes the card to that
      day, a run row shows its first day, paging to a period without the
      picked day falls back to the default; `UserDashboard.test.tsx` covers
      the pick.
- [x] **Step 5 - See before** - the button and popup using `ShiftChangeWas`,
      hidden when change details are hidden from staff.
      _Done when:_ a changed shift opens a popup naming every field that
      differs; with details hidden the button is absent; Escape closes it and
      focus returns to the button.
- [x] **Step 6 - Skeleton and docs** - the loading skeleton's card matches;
      `docs/features/dashboard.mdx` describes the card and picking a day, and
      the accuracy fingerprints are recorded.
      _Done when:_ `npm run docs:check` and `npm run docs:verify` pass.

## Files / areas

- New: `apps/web/src/components/dashboard/home/homeShiftCardModel.ts` (+ test),
  `home/HomeShiftCard.tsx`.
- Changed: `UserDashboard.tsx` (picked day state, new card in place of the
  hero, old hero removed), `home/HomeSideCard.tsx` (rows as buttons, picked
  wash), `home/homeWeekRows.ts` (each row carries the date it picks),
  `DashboardLoading.tsx`, `UserDashboard.test.tsx`.
- Docs: `docs/features/dashboard.mdx`, `internal/documentation/accuracy-manifest.json`.

## Data / contracts

- **`HomeShiftCard`** (load-bearing for 61b2, which adds `published`,
  `request` and `actions` to it, and 61f, whose month popup reuses it):
  - `dateKey`, `dateTile { weekday, day }`
  - `badge { label, tone: "green" | "blue" | "amber" | "red" | "quiet" }`
  - `kind: "shifts" | "absence" | "dayOff" | "away" | "beforeFirstDay" | "empty"`
  - `shifts: Array<{ key, name, time, countdown?, countdownTone?, progress?,
detail, mentored, change?: { label, tone }, removed, previous?: ShiftChange,
absences: Array<{ name, time }>, notes, workingWith: Array<{ name, job,
time? }> }>`
  - `summary?: { title, line }` for the no-shift kinds
  - `next?: string`
- Rows pick their first date (`HomeWeekRow.dateKeys[0]`); no new field was needed.
- No API, database or migration change.

## Testing

- Logic: `homeShiftCardModel.ts` (Steps 1-2) and picking a row ship with Vitest
  tests under `npm run test:web`. Times use `vi.useFakeTimers()` where the
  countdown depends on the minute.
- UI: browser screenshots in light and dark at 1280px for on duty, two shifts,
  left early, Vacation, Away and nothing scheduled, plus the pick and See
  before interactions, signed in locally as `qa-regular@dubgrid.test` with a
  local fixture of shifts.
- Gates: `npm run type-check`, `npm run lint`, `npm run test:web`,
  `npm run docs:check`.

## Notes for the AI

- Read the existing `MeHeroCard`, `getFeaturedHeroItem`, `getHeroTiming`,
  `getHeroShiftmates`, `getHeroFollowUpItems` and `MentoredPill` in
  `UserDashboard.tsx` first; the model should reuse their rules, moved into
  the pure builder, not reinvent them.
- Job and focus-area words come from the organization's terminology, never
  hardcoded English.
- Times are 12-hour; numbers on web use `dg-tabular-nums`.
- Buttons: See before is a neutral outline (`dg-btn-secondary`), no icon.
- Popups are dialogs at least 480px wide with a symmetric footer.
- Don't touch the Admin Home; managers keep it until 61d.
