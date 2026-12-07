# Fix: Needs your response leads mobile Home

**Type:** Fix

**Status:** complete

**Design:** "Request cards" canvas, board `A-Home` (owner, 2026-12-06):
https://claude.ai/artifact/MA6hNwA4MCuB2BYRc6oyHn

### The problem

- On mobile Home, a swap or cover someone asked of you sat below your shift
  card, so the one thing waiting on you came second.
- Moved above the shift card, the card right after "Needs your response"
  reads as one more thing to answer.

### The fix

- "Needs your response" comes first on the staff Home and on My schedule on
  the admin Home, above the shift card.
- While a request waits above it, the shift card gets its own heading: **On
  now** while the shift runs, **Up next** for the next shift, and **Your
  schedule** for a later shift or an absence. With nothing to answer, the
  card leads Home alone with no heading, as before (owner, 2026-12-06).
- `getMeHeroHeading` in `schedule/lib/hero-status.ts` picks the heading;
  `MeHeroCard` takes it as `heading`.
- The dashboard and mobile navigation docs give the new order.

### Done when

- [x] A waiting request sits above the shift card on both Homes.
- [x] The shift card carries On now or Up next only while a request waits.
- [x] Unit tests cover the heading and the order; type-check, lint and
      `docs:check` pass.
