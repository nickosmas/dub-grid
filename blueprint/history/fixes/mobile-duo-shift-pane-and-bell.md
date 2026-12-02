# Fix: The iPhone Duo's shift pane, Schedule's day and the bell

**Type:** Fix
**Status:** complete

On the open iPhone Duo, a shift opened beside the list drew its own back link
and title over the card, the side column kept the week arrows and Today while
the shift was open, Schedule's day listed the day's requests, and the alerts
bell stood on Schedule as well as Home (owner, 2026-12-01).

### Done when

- [x] A shift opened beside Home's week or Schedule's day opens in that pane
      with no title or back link over it: its card starts level with the
      list's title, and the day stays mounted, hidden, under it.
- [x] While a shift is open there, the side column swaps the arrows and Today
      for a system **Back** button that returns to the day.
- [x] Tapping the chosen day on Schedule returns to its overview.
- [x] Schedule's day no longer lists the day's requests; `buildDayRequests`
      and its tests are gone.
- [x] Only Home shows the alerts bell.
- [x] `docs/features/mobile-navigation.mdx` says so.
