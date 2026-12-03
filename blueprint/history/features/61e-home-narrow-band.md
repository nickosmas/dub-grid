# Feature: The Home card as a band on narrow widths

**From build-plan:** feature 61e (item 61, Web Home like the phone's)
**Status:** verified
**Branch:** `feature/61e-home-narrow-band`

## Goal

Below 1024px (tablet and phone browsers) the floating card stops being a tall
column stacked above the page, which pushed the shift card a full screen down.
It becomes a band across the top, like the phone's blue header: the date and
greeting, the period arrows, the hours (and Team coverage for managers), and
the period's days as one row of day tiles that scrolls sideways and still
picks the day the shift card shows.

## Design reference

- Canvas "Web Home harmonized with mobile"
  (https://claude.ai/artifact/QoUayYaypaLRwjU8o7wPEy): **A · Blue band**
  (the band across the page) and the phone's `HomeGlassHeader`.

## In scope

- `HomeSideCard` with `stacked` draws the band:
  - first line: the date line; then the greeting on one line ("Good
    afternoon, Aisha!" stays two parts: greeting and name);
  - the arrows and Current period on the right of the greeting row;
  - the period label and the figure(s) at 44px, Team coverage beside Your
    hours for managers;
  - the days as a horizontal strip of tiles, 64px wide: the day ("TUE 1"),
    the first line's title on one line, and a dot for each tag tone and a note
    dot; today and the picked day marked as on the card; a run row is one
    wider tile ("WED 2 - FRI 4"); the strip scrolls sideways and starts with
    today in view.
  - each tile is a button that picks its day, with the same accessible name
    as the card's rows.
- Radius 16 and the page gutter on the band; no fixed height.
- Light and dark; the loading skeleton's card matches the band below 1024px.

## Out of scope

- Month (61f). The desktop card is unchanged.

## Build steps

- [x] **Step 1 - Band layout** - `HomeSideCard` draws the band when
      `stacked`; a tested helper gives each tile its label, title and dots
      from a `HomeWeekRow`. _Done when:_ tests cover tiles for a shift, two
      shifts, a run, Away and a tagged day; screenshots at 390px and 800px,
      light and dark, show the band and the shift card in the first screen.
- [x] **Step 2 - Today in view and picking** - the strip scrolls today into
      view on load; tapping a tile picks the day. _Done when:_ a test covers
      the pick; browser at 390px shows today's tile in view.
- [x] **Step 3 - Skeleton and docs** - the narrow skeleton; the dashboard
      page says how the card reads on a phone or tablet browser.
      _Done when:_ docs gates pass.

## Testing

- Vitest for the tile helper (`toHomeDayTile`) and the pick
  (`UserDashboard.test.tsx`).
- Browser at 375px on a temporary harness (no local account has shifts, so
  the real Home shows no card): the band with and without Team coverage, the
  strip with today in view and the picked day outlined.
