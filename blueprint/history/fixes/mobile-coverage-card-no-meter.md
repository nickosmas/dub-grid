# Fix: Team's Coverage card leaves the figure to Home's header

**Type:** Fix
**Status:** complete

On Home's Team view, the Coverage card opened with the period's coverage
percent and its meter, which Home's header shows in large type just above
it (owner, 2026-12-01).

### Done when

- [x] A configured, published period's Coverage card opens on its schedule
      areas, or on its open gaps and pending approvals when it has none, with
      no hairline under the title.
- [x] A partly published period's card says "Counts the published dates
      only.", since the header's figure doesn't.
- [x] Not published yet and Set staffing needs stay as they were.
- [x] `DashboardHeroCard.test.tsx` expects no figure or meter in the card.
