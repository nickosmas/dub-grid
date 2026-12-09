# Fix: The publish confirmation counts only what it publishes

**Type:** Fix
**Status:** complete (2026-12-08)
**Fixes:** F-269

## The problem

Since F-253, publishing a period that started before today discards the
drafts on its past days and publishes from today on. The confirmation still
counted, checked and named the whole period, so "Publish 2 changes" could
publish 1 and discard 1, and the scheduler learned that only from the toast.

## The fix

- `publishableDateRange` (`lib/draft-utils.ts`) is the window from today on,
  the same split the publish route makes.
- The confirmation's title, editor cards, coverage line and work limits use
  it, and the title names the days it publishes.
- A first summary point names the past changes it discards and points to
  Correct this day.
- The draft banner keeps counting the whole window, since its chips are the
  key for every draft highlighted on screen and Discard clears them all. When
  every draft is on a past day, Publish is disabled with a hint.

## Verify

- `draft-utils.test.ts` and `PublishChangeSummary.test.tsx` cover the range
  split and the discard line.
- In the browser, a week with one draft yesterday and one tomorrow showed "2
  removed" in the banner and "Publish 1 change for Dec 8, 2026 to Dec 12,
  2026?" with the discard line; with only the past draft, Publish was
  disabled.
