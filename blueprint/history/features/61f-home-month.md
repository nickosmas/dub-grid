# Feature: Month on the Home

**From build-plan:** feature 61f (item 61, Web Home like the phone's)
**Status:** verified
**Branch:** `feature/61f-home-month`

## Goal

A 2 Weeks | Month switch on the Home card, as the open iPhone Duo has (owner,
2026-12-02, design M2 on the canvas). Month keeps the floating card and fills
the page with the month: each day's shifts as cards in their own color, a run
of whole-day absence days as one bar per week, days outside the month shaded.
Clicking a day opens its shift card in a popup.

## Design reference

- Canvas "Web Home harmonized with mobile"
  (https://claude.ai/artifact/QoUayYaypaLRwjU8o7wPEy): **Month · three ways**
  (M2), **Month M2 · User and Admin** light and dark, `MScreen`, `MGrid`.
- Phone: `apps/mobile/src/features/schedule/components/HomeMonthGrid.tsx`.

## In scope

- **Switch:** a segmented 2 Weeks | Month on the card (and the narrow band),
  white chosen segment on the wash. Month's period is the calendar month; the
  arrows step a month, Current period returns to this month. Every role.
- **Card in Month:** the month's hours (and Team coverage for managers), then
  "In December": one row per shift type with its count and hours, and per
  absence with its days; then the next shift. The day rows give way to it.
- **Main area in Month:** the month grid (Sun to Sat weeks covering the
  month): "Dec 1" on the first, today as a filled pill, weekends muted,
  outside days shaded and empty. Each day's cards: shift name, time ("7 AM -
  3 PM"), focus area, in the shift's colors; Changed and New as dots; a run of
  the same whole-day absence across days in a week is one bar ("Vacation ×4",
  "All day"). Clicking a day (or a bar) opens a popup holding that day's shift
  card (61b). Managers' team sections stay in 2 Weeks (owner, 2026-12-02).
- Light and dark; narrow widths keep the band and show the grid below it.

## Out of scope

- Days outside the month carry no data (the month is the loaded period).
- Mobile app.

## Build steps

- [x] **Step 1 - Month model** - `home/homeMonthModel.ts`: the grid's weeks
      with each day's cards and the week's absence bars, and the card's
      legend. _Done when:_ tests cover weeks of a month starting mid-week,
      today and the first, two shifts in a day, a run across a week break, a
      removed shift left out, and the legend counts and hours.
- [x] **Step 2 - Month period** - `ViewMode` gains `month`; the period is
      the calendar month; arrows and Current period step months; the switch
      on the card and band changes the view. _Done when:_ tests cover the
      month's start and length and stepping across a year; type-check passes.
- [x] **Step 3 - Grid, legend and popup** - `home/HomeMonthGrid.tsx` in the
      main area, the legend on the card, the day popup with the shift card.
      _Done when:_ dashboard tests pass with a month render and a day click;
      browser screenshots light and dark.
- [x] **Step 4 - Docs** - the dashboard page; fingerprints.

## Testing

- Vitest for the model (`homeMonthModel.test.ts`), the period math
  (`dashboardPeriod.test.ts`, `describeHomePeriod`), and the Home's switch,
  grid, legend and day popup (`UserDashboard.test.tsx`).
- Browser at 1440px on a temporary harness (no local account has shifts):
  the card with the switch and legend beside the December grid, matching M2.
