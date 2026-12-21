# Each shift in an opened request sits on its own card

**Type:** Fix
**Status:** verified

## The problem

Opening a request on web, in Requests or History, drew its shifts straight on
the page with no edge around them, so a swap's two shifts ran together. #1031
had replaced the gray panels with bare date tiles. The fix was built on
2026-12-14 with a date range and sort fix, but the branch was never pushed,
so the owner still saw bare shifts in production on 2026-12-20.

The same branch fixes History's date range: a background re-render wiped the
days being picked, and Clear stayed off until a range was applied.

## The fix

- Each shift is a bordered card, at most 420px wide, a swap's two stacked with
  the arrows between them.
- The date range keeps the days picked across re-renders, Clear empties them,
  and two months side by side show no spill-over days.
- History sorts by newest or oldest decision first, ordered and paged by the
  server.

## Verify

Open History on web and open an expired swap: two bordered cards with the
arrows between them, in light and dark. Pick a date range, wait, and apply it.
Switch the sort to Oldest decision first.
