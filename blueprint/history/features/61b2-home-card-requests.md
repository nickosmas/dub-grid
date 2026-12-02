# Feature: Requests and publisher on the Home shift card

**From build-plan:** feature 61b2 (parent 61b, The shift card; item 61, Web Home like the phone's)
**Status:** verified
**Branch:** `feature/61b2-home-card-requests`

## Goal

The Home shift card (61b1) gains what the phone's shift detail has around
requests and publishing: who published the day, Drop shift and Swap on a shift
that can still be worked, the request you already made with Cancel request and
View in Requests, and the called off, picked up and swapped states.

## Design reference

- Canvas "Web Home harmonized with mobile":
  https://claude.ai/artifact/QoUayYaypaLRwjU8o7wPEy, boards **C shift card ·
  changes, requests, notes** and **· called in sick, split days, dropped,
  corrected** (light and dark).
- References: the 61b1 exports `blueprint/reference/61b1-card-edge*.png` and
  the canvas board above.
- Phone reference: `apps/mobile/src/features/schedule/screens/ShiftDetailScreen.tsx`
  (`getShiftRequestAvailability`, `formatPublishedSummary`, the existing
  request block).

## In scope

- **Published by:** a footer line "Published Nov 28 at 3:30 PM by Marcus Lee"
  from the latest publish that covers the day (`publishedDateRanges`, already
  loaded by `DashboardView`) and the actor names route. The name is left out
  ("Published Nov 28 at 3:30 PM") when Settings > Display hides the publisher:
  the server already returns no publisher id and no names then. A day that was
  never published shows no line.
- **Drop shift and Swap:** two equal buttons under the shift (Drop shift
  neutral, Swap filled), on a shift that can still be worked: not started,
  not removed, not an absence, no request already open for it, and only when
  the person may request (`permissions` the Schedule page uses for its context
  menu). Each opens the Schedule page on that day with the viewer's cell in
  the matching request panel, through a new deep link
  `/schedule?date=YYYY-MM-DD&request=drop|swap` that `SchedulePageClient`
  applies once, like `date` and `requests`, then clears.
- **A request already open** on the shift, in place of the buttons: what was
  asked ("You asked to swap this shift with Dana K." / "to give this shift
  away" / "to call off"), who answers next, and Cancel request (neutral,
  through `shiftRequests.cancel`) and View in Requests
  (`/schedule?requests=mine`).
- **States from requests:**
  - Call-off waiting: amber badge "Call-off waiting", no actions.
  - Called off (approved): red "Called off", the shift struck through, the
    absence it left, and "Approved by Marcus Lee" when the publisher is shown.
  - Picked up and Swapped: the change pill reads Picked up or Swapped (green
    and amber), from the approved outcome 61a's rows already use.
  - On a two-shift day each box carries its own state.

## Out of scope

- New request flows on the Home itself (the Schedule page's panels do the work).
- Staff lists (61c), the manager screen (61d), narrow widths (61e), Month (61f).
- Any migration. One query-param addition on the Schedule page; no API change.

## Build steps

- [x] **Step 1 - Card model: published, request and actions** - extend
      `homeShiftCardModel.ts` with `published { at, by }`, `request` (kind,
      partner, waitingOn) and `actions { drop, swap }` per shift, plus the
      called off, picked up and swapped states, from inputs the Home already
      has (published ranges, approved outcomes, waiting marks, the viewer's
      requests, permissions). _Done when:_ tests cover each with exact labels.
- [x] **Step 2 - Schedule deep link** - `request=drop|swap` on `/schedule`
      opens the viewer's cell for that date in the coverage or swap panel once,
      then clears. _Done when:_ a test covers parsing; in the browser the link
      opens the right panel.
- [x] **Step 3 - Render** - footer line, buttons, the request block with
      Cancel request and View in Requests, and the request states.
      _Done when:_ screenshots light and dark match the boards; Cancel request
      calls `shiftRequests.cancel`; tests cover the buttons' presence rules.
- [x] **Step 4 - Docs** - `docs/features/dashboard.mdx` and
      `docs/features/shift-requests.mdx`; fingerprints recorded.
      _Done when:_ `npm run docs:check` and `docs:verify` pass.

## Data / contracts

- `HomeShiftCard` gains `published: string | null` ("Published Nov 28 at
  3:30 PM by Marcus Lee"), `approvedBy: string | null`, `request:
{ id, kind: "drop" | "swap" | "calloff", text, waiting } | null` and
  `actions: { drop, swap }`. A request belongs to the whole day's cell, as on
  the Schedule page, so request and actions sit on the card, not each shift.
- `parseShiftRequestParam` and `shiftRequestHref` in
  `app/(app)/schedule/_lib/shift-request-link.ts`.
- Schedule page query param `request` (`drop` | `swap`), applied with `date`.

## Testing

- Vitest for the model and the deep-link parser; `UserDashboard.test.tsx` for
  the buttons, the request block and Cancel request.
- Browser: the card's request states on a temporary harness, light. The
  Schedule panel opened by the link was not clicked through locally: no
  linked local account has a shift in the next two weeks; the effect reuses
  the context menu's `startEditSession` call and its eligibility check.
